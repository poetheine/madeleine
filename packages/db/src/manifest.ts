// 매니페스트 ⇄ DB (명세 6절). 들여오기는 한 트랜잭션: 그 책의 묶음 · 글을 지우고 다시 넣는다 (1단계에서 DB는 사본)
import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { asc, eq, sql } from 'drizzle-orm'
import { checkManifest, ImportStop, MANIFEST_MAX } from './book-check.ts'
import type { BookPlaces } from './book-places.ts'
import type { Db } from './client.ts'
import { openEdits, settleEdits, stopOnClash, waitingIn, type Edit } from './edit.ts'
import { books, groups, manifests, posts } from './schema.ts'
import { hashOf, manifestPath, readBookFile, readBooksToChange, readSource, toFileText, type BookAt, type BookFileRefusal, type Json, type JsonObject } from './writing.ts'

// JSON 칸 이름 → 표 칸 이름. 여기 없는 칸은 extra로, 자식 칸(groups · posts)은 따로
const BOOK_FIELDS = { id: 'id', title: 'title', status: 'status', version: 'version', path: 'path', manifest: 'manifest' } as const
const MANIFEST_FIELDS = { title: 'title', credit: 'credit', description: 'description', source: 'source' } as const
const GROUP_FIELDS = { title: 'title', kind: 'kind', slug: 'slug', url: 'url', include: 'include', description: 'description' } as const
const POST_FIELDS = {
  key: 'key',
  title: 'title',
  episode: 'episode',
  brunch: 'brunch',
  file: 'file',
  authorship: 'authorship',
  authorshipHint: 'authorshipHint',
  authorParts: 'authorParts',
  aiMarked: 'aiMarked',
  correction: 'correction',
  checks: 'checks',
  description: 'description',
} as const

type Fields = Record<string, string>

// JSON 객체 → 칸 값 + keys(칸 순서) + extra(모르는 칸)
function toRow(obj: JsonObject, fields: Fields, children: string[] = []) {
  const row: Record<string, unknown> = {}
  const extra: Record<string, Json> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (children.includes(k)) continue
    if (Object.hasOwn(fields, k)) row[fields[k]] = v
    else extra[k] = v
  }
  return { ...row, keys: Object.keys(obj), extra: Object.keys(extra).length ? extra : null }
}

// 칸 값 → JSON 객체 (원래 칸 순서대로, 없던 칸은 없는 채로)
function fromRow(row: Record<string, unknown> & { keys: string[]; extra: Record<string, unknown> | null }, fields: Fields, children: Record<string, unknown> = {}) {
  const out: Record<string, unknown> = {}
  for (const k of row.keys) {
    if (Object.hasOwn(children, k)) out[k] = children[k]
    else if (Object.hasOwn(fields, k)) out[k] = row[fields[k]] ?? null
    else out[k] = row.extra?.[k] ?? null
  }
  return out
}

const asObject = (v: Json | undefined): JsonObject => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const asArray = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : [])

export type ImportResult = { book: string; groups: number; posts: number; hash: string; filed: number; dropped: number }

// 들인 자리의 표시 (docs/security/security-book-drift.md BD5): 들인 매니페스트의 실제 경로를 줄인 것 — 경로에는 계정 이름이 들어 있다.
// extra에만 두고 keys에는 더하지 않아 파일로 나가지 않는다. 파일에 같은 이름의 칸이 있으면 그것은 우리 표시가 아니다 → 모름(null)
const FROM = 'madeleine:from'
export function importedFrom({ keys, extra }: { keys: string[]; extra: Record<string, unknown> | null }): string | null {
  const mark = keys.includes(FROM) ? null : extra?.[FROM]
  return typeof mark === 'string' ? mark : null
}

// 들인 자리가 지금의 파일과 같은가 (docs/security/security-book-drift.md BD6). file = 실제 경로. unknown = 표시가 생기기 전에 들였다
export type Seat = 'same' | 'other' | 'unknown'
export function seatOf(mark: string | null, file: string): Seat {
  return mark === null ? 'unknown' : mark === hashOf(file) ? 'same' : 'other'
}

const POSTS_AT_ONCE = 1000 // 한 문장이 받는 값은 65,534개까지다 (글 한 줄에 스무 개쯤)

const FILE_WHY: Record<BookFileRefusal, string> = {
  path: 'books.json의 manifest 칸이 책 폴더 안의 .json 이름이 아니다',
  missing: '글 목록 파일이 없다 (books.json의 manifest)',
  outside: '글 목록 파일이 책 폴더 밖에 있다',
  open: '글 목록 파일을 열지 못했다',
  large: `글 목록 파일이 ${MANIFEST_MAX / 1024 / 1024}MB를 넘는다`,
}

// 한 책의 줄과 매니페스트를 들여온다. 다른 책은 건드리지 않는다 — 목록에 없다고 지우지 않는다 (docs/security/security-first-book.md FB11): 원고 폴더의 자리를 바꾸면 앞 폴더의 책이 모두 "없는 책"이 된다.
// 화면에서 고친 것 중 파일에 아직 안 들어간 것이 있으면 멈춘다 (force면 그 책의 고침만 버리고 넘어간다, edit.ts settleEdits). 파일의 꼴은 DB에 닿기 전에 다 본다 (FB12)
export async function importBook(db: Db, bookId: string, places: BookPlaces, { force = false }: { force?: boolean } = {}): Promise<ImportResult> {
  const { books: list } = readBooksToChange(places)
  const position = list.findIndex((b) => b.row.id === bookId)
  if (position < 0) throw new ImportStop('list', 'books.json에 없는 책이다', { long: `books.json에 없는 책: ${bookId}` })
  const { row: entry, dir, clash, place } = list[position]
  if (entry.manifest == null) throw new ImportStop('file', 'books.json의 이 책에 manifest 칸이 없다', { long: `${bookId}에는 매니페스트 파일이 없다 (books.json의 manifest)` })
  const source = readBookFile(entry.id, entry.manifest, MANIFEST_MAX, dir)
  if (!source.ok) throw new ImportStop('file', FILE_WHY[source.why])
  const manifest = checkManifest(source.text)
  const hash = hashOf(source.text)

  let groupCount = 0
  let postCount = 0
  let settled = { filed: 0, dropped: 0 }
  await db.transaction(async (tx) => {
    if (clash && !force) await stopOnClash(tx, bookId)
    const [was] = await tx.select({ hash: manifests.sourceHash, keys: manifests.keys, extra: manifests.extra }).from(manifests).where(eq(manifests.bookId, bookId))
    const moved = !!was && was.hash !== hash
    settled = await settleEdits(tx, bookId, manifest, { force, place, moved, writable: !moved || seatOf(importedFrom(was), source.file) === 'same' })
    const row = { ...toRow(entry, BOOK_FIELDS), position } as typeof books.$inferInsert
    await tx.insert(books).values(row).onConflictDoUpdate({ target: books.id, set: row })

    // 그 책의 매니페스트: 지우고 다시
    await tx.delete(manifests).where(eq(manifests.bookId, bookId))
    await tx.delete(groups).where(eq(groups.bookId, bookId)) // 글은 cascade
    const top = toRow(manifest, MANIFEST_FIELDS, ['groups'])
    const extra = Object.hasOwn(manifest, FROM) ? top.extra : { ...top.extra, [FROM]: hashOf(source.file) }
    await tx.insert(manifests).values({ ...top, extra, bookId, sourceHash: hash } as typeof manifests.$inferInsert)

    for (const [gi, g] of asArray(manifest.groups).entries()) {
      const group = asObject(g)
      const [inserted] = await tx
        .insert(groups)
        .values({ ...toRow(group, GROUP_FIELDS, ['posts']), bookId, position: gi } as typeof groups.$inferInsert)
        .returning({ id: groups.id })
      groupCount++
      const rows = asArray(group.posts).map((p, pi) => {
        const post = asObject(p)
        const brunch = asObject(post.brunch)
        return {
          ...toRow(post, POST_FIELDS),
          bookId,
          groupId: inserted.id,
          position: pi,
          brunchNo: typeof brunch.no === 'number' ? brunch.no : null,
          published: typeof brunch.published === 'string' ? new Date(brunch.published) : null,
        } as typeof posts.$inferInsert
      })
      for (let i = 0; i < rows.length; i += POSTS_AT_ONCE) await tx.insert(posts).values(rows.slice(i, i + POSTS_AT_ONCE))
      postCount += rows.length
    }
  })
  return { book: bookId, groups: groupCount, posts: postCount, hash, ...settled }
}

// DB → 후보 파일 (매니페스트 옆의 desk/collect/manifest.candidate.json). 원고 폴더에 쓰는 유일한 길 (spec-gliam-forms 6절)이라 터미널에서만 부른다 — API에서 부르지 않는다 (FB1)
// 파일이 들여온 뒤에 바뀌었으면 멈춘다: 후보가 파일의 새 내용을 되돌리게 되니까 (먼저 db:import. 그것도 멈출 때면 책 화면을 가리킨다)
export async function exportCandidate(db: Db, bookId: string, places: BookPlaces) {
  const entry = readBooksToChange(places).books.find((b) => b.row.id === bookId)
  const file = entry ? manifestPath(entry.row, entry.dir) : null
  if (!file) throw new Error(`${bookId}에는 매니페스트 파일이 없다`)
  const [m] = await db.select({ sourceHash: manifests.sourceHash }).from(manifests).where(eq(manifests.bookId, bookId))
  if (!m) throw new Error(`DB에 ${bookId}의 매니페스트가 없다 → pnpm db:import ${bookId}`)
  const { text } = readSource(file)
  if (hashOf(text) !== m.sourceHash) {
    const left = waitingIn(text, await openEdits(db, bookId))
    throw new Error(`${bookId}의 매니페스트 파일이 들여온 뒤에 바뀌었다${left?.length ? '. 화면에서 고친 것도 남아 있다 → 책 화면을 열어 맨 위 안내의 버튼을 누른다' : ` → 먼저 pnpm db:import ${bookId}`}`)
  }
  const dir = path.join(path.dirname(file), 'desk', 'collect')
  if (!existsSync(dir)) throw new Error(`후보 자리가 없다: ${dir}`)
  const out = path.join(dir, 'manifest.candidate.json')
  writeFileSync(out, toFileText(await exportManifest(db, bookId)), 'utf8')
  return out
}

// DB에 사본이 있는 책의 id — 목록에서 뺀 책의 사본도 남아 있다
export const storedBookIds = async (db: Db) => (await db.select({ id: books.id }).from(books)).map((b) => b.id)

// DB → books.json의 한 줄 모양
export async function exportBook(db: Db, bookId: string) {
  const [row] = await db.select().from(books).where(eq(books.id, bookId))
  return row ? fromRow(row, BOOK_FIELDS) : null
}

// 들인 책의 줄과 매니페스트가 파일과 글자 그대로 같은가 (pnpm db:roundtrip). [이름, 파일의 글, DB에서 꺼낸 글]. DB에는 다른 자리의 책도 있으므로 이 책만 본다 (FB23)
export async function roundtripOf(db: Db, bookId: string, places: BookPlaces): Promise<[name: string, file: string, out: string][]> {
  const entry = readBooksToChange(places).books.find((b) => b.row.id === bookId)
  const file = entry && manifestPath(entry.row, entry.dir)
  if (!file) throw new Error(`${bookId}에는 매니페스트 파일이 없다`)
  return [
    ['books.json의 줄', toFileText(entry.row), toFileText(await exportBook(db, bookId))],
    [`${bookId} 매니페스트`, readSource(file).text.replace(/\r\n/g, '\n'), toFileText(await exportManifest(db, bookId))],
  ]
}

// DB → 매니페스트 모양 (없으면 null)
export async function exportManifest(db: Db, bookId: string) {
  const [m] = await db.select().from(manifests).where(eq(manifests.bookId, bookId))
  if (!m) return null
  const groupRows = await db.select().from(groups).where(eq(groups.bookId, bookId)).orderBy(asc(groups.position))
  const postRows = await db.select().from(posts).where(eq(posts.bookId, bookId)).orderBy(asc(posts.groupId), asc(posts.position))
  const byGroup = new Map<number, typeof postRows>()
  for (const p of postRows) byGroup.set(p.groupId, [...(byGroup.get(p.groupId) ?? []), p])
  const outGroups = groupRows.map((g) => fromRow(g, GROUP_FIELDS, { posts: (byGroup.get(g.id) ?? []).map((p) => fromRow(p, POST_FIELDS)) }))
  return fromRow(m, MANIFEST_FIELDS, { groups: outGroups })
}

// 책마다 DB 사본의 상태: 들여온 시각 · 파일과 같은지 · 세트를 쓰지 않는다고 적었는지(맨 위 칸 "set": false — 다른 값은 없는 것과 같다, 이슈 #218)
// open(책마다 안 들어간 고침)을 주면 다른 칸의 번호(waiting)도: 고침이 있는 책만, 지문을 낸 그 글을 푼다. 못 읽었거나 같은 id가 둘이면 null (security-book-drift.md BD3)
export async function manifestStates(db: Db, list: BookAt[], open?: Map<string, Edit[]>) {
  const rows = await db.select({ bookId: manifests.bookId, importedAt: manifests.importedAt, sourceHash: manifests.sourceHash, keys: manifests.keys, extra: manifests.extra, noSet: sql<boolean | null>`(${manifests.extra} -> 'set')::text = 'false'` }).from(manifests)
  const states: Record<string, { importedAt: string; fresh: boolean; hash: string; from: string | null; seat: Seat; noSet?: true; waiting?: number[] | null }> = {}
  for (const r of rows) {
    // 고침이 없으면 풀지 않고 지문만 견준다 — 손으로 고치다 틀린 파일 하나에 책 목록 전체가 서지 않게
    const book = list.find((b) => b.row.id === r.bookId)
    if (!book) continue // 목록에서 뺐거나 지금 읽는 폴더에 없는 책 — 사본은 남아 있다
    const file = readBookFile(r.bookId, book.row.manifest, MANIFEST_MAX, book.dir)
    const mine = open?.get(r.bookId) ?? []
    const waiting = !mine.length ? [] : file.ok && !book.clash ? waitingIn(file.text, mine) : null
    states[r.bookId] = { importedAt: r.importedAt.toISOString(), fresh: file.ok && hashOf(file.text) === r.sourceHash, hash: r.sourceHash, from: importedFrom(r), seat: file.ok ? seatOf(importedFrom(r), file.file) : 'unknown', ...(r.noSet && { noSet: true as const }), ...(open && { waiting }) }
  }
  return states
}
