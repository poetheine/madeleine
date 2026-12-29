// 화면에서 고치기 (2단계, docs/spec/spec-gliam-forms.md 5 ~ 7절)
// 고칠 수 있는 칸은 여기서만 정한다. 화면이 막는 것만으로는 막지 않는다
import { and, asc, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import type { Db, Exec } from './client.ts'
import { ImportStop, parseJson } from './book-check.ts'
import { EditError, OvertakenError } from './edit-error.ts'
import { edits, groups, posts } from './schema.ts'
import { SHELF_NAME, type PlaceName } from './book-places.ts'
import type { Json, JsonObject } from './writing.ts'

export const CHECK_VALUES = [null, 'agree', 'disagree', 'hold'] as const
export type CheckValue = (typeof CHECK_VALUES)[number]
export const DESCRIPTION_MAX = 2000

type Change = { target: string; field: string; before: unknown; after: unknown }

function onlyKeys(body: unknown, allowed: string[]): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new EditError(400, '본문은 JSON 객체여야 한다')
  const extra = Object.keys(body).filter((k) => !allowed.includes(k))
  if (extra.length) throw new EditError(400, `고칠 수 없는 칸: ${extra.join(', ')} (고칠 수 있는 칸: ${allowed.join(', ')})`)
  return body as Record<string, unknown>
}

const withKey = (keys: string[], key: string) => (keys.includes(key) ? keys : [...keys, key])

// 글: description · checks.facts · checks.metaphor
// was = 부른 쪽이 읽었던 메모 (고를 수 있는 칸, #177). 주면 지금 값과 견줘 다를 때 아무것도 바꾸지 않고 409. 없음(null)과 빈 글('')은 다른 값이다.
// 주지 않으면 견주지 않는다 (글 화면). 지금 값이 이미 보낸 값과 같으면 덮을 것이 없으니 멈추지 않는다 (답을 못 받고 다시 누른 때)
export async function updatePost(db: Db, bookId: string, key: string, body: unknown) {
  const patch = onlyKeys(body, ['description', 'checks', 'was'])
  const was = 'was' in patch ? onlyKeys(patch.was, ['description']).description : undefined
  if ('was' in patch) {
    if (was !== null && typeof was !== 'string') throw new EditError(400, 'was.description은 글자 또는 null')
    if (!('description' in patch)) throw new EditError(400, 'was는 description과 함께 보낸다')
  }
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(posts).where(and(eq(posts.bookId, bookId), eq(posts.key, key))).for('update') // 견주기와 쓰기 사이에 다른 고침이 끼지 않게
    if (!row) throw new EditError(404, `없는 글: ${bookId}/${key}`)
    const changes: Change[] = []
    const set: Partial<typeof posts.$inferInsert> = {}
    let keys = row.keys

    if ('description' in patch) {
      const v = patch.description
      if (v !== null && typeof v !== 'string') throw new EditError(400, 'description은 글자 또는 null')
      const next = typeof v === 'string' && v.trim() === '' ? null : (v as string | null)
      if (next && next.length > DESCRIPTION_MAX) throw new EditError(400, `description은 ${DESCRIPTION_MAX}자까지`)
      if (was !== undefined && was !== row.description && next !== row.description) throw new OvertakenError({ description: row.description })
      if (next !== row.description) {
        changes.push({ target: `post:${key}`, field: 'description', before: row.description, after: next })
        set.description = next
        keys = withKey(keys, 'description')
      }
    }
    if ('checks' in patch) {
      const c = onlyKeys(patch.checks, ['facts', 'metaphor'])
      const current = (row.checks && typeof row.checks === 'object' ? row.checks : { facts: null, metaphor: null }) as Record<string, unknown>
      const next = { ...current }
      for (const [k, v] of Object.entries(c)) {
        if (!CHECK_VALUES.includes(v as CheckValue)) throw new EditError(400, `checks.${k} 값은 ${CHECK_VALUES.map(String).join(' · ')} 중 하나`)
        if ((current[k] ?? null) !== v) {
          changes.push({ target: `post:${key}`, field: `checks.${k}`, before: current[k] ?? null, after: v })
          next[k] = v
        }
      }
      if (changes.some((ch) => ch.field.startsWith('checks.'))) {
        set.checks = next
        keys = withKey(keys, 'checks')
      }
    }
    if (!changes.length) return { changed: 0 }
    await tx.update(posts).set({ ...set, keys }).where(and(eq(posts.bookId, bookId), eq(posts.key, key)))
    await tx.insert(edits).values(changes.map((ch) => ({ ...ch, bookId })))
    return { changed: changes.length }
  })
}

// 묶음: include
export async function updateGroup(db: Db, bookId: string, slug: string, body: unknown) {
  const patch = onlyKeys(body, ['include'])
  if (typeof patch.include !== 'boolean') throw new EditError(400, 'include는 true 또는 false')
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(groups).where(and(eq(groups.bookId, bookId), eq(groups.slug, slug)))
    if (!row) throw new EditError(404, `없는 묶음: ${bookId}/${slug}`)
    if (row.include === patch.include) return { changed: 0 }
    await tx.update(groups).set({ include: patch.include as boolean, keys: withKey(row.keys, 'include') }).where(eq(groups.id, row.id))
    await tx.insert(edits).values({ bookId, target: `group:${slug}`, field: 'include', before: row.include, after: patch.include })
    return { changed: 1 }
  })
}

export type Edit = typeof edits.$inferSelect

// 고친 차례는 번호(id)로만 정한다. 시각(at)은 시계가 뒤로 가면 뒤집히고, 그러면 마지막 값을 잘못 골라 말없이 잃는다 (docs/security/security-book-drift.md BD14)
const IN_ORDER = asc(edits.id)
// 파일로 아직 안 들어간 고침 (책마다, 고친 차례로)
export async function openByBook(db: Db): Promise<Map<string, Edit[]>> {
  const books = new Map<string, Edit[]>()
  for (const e of await db.select().from(edits).where(isNull(edits.settledAt)).orderBy(IN_ORDER)) {
    const mine = books.get(e.bookId)
    if (mine) mine.push(e)
    else books.set(e.bookId, [e])
  }
  return books
}

// 고친 기록, 최근 것부터: 안 들어간 것은 모두, 이어서 닫힌 것을 200줄까지
export async function listEdits(db: Db, bookId: string): Promise<Edit[]> {
  const open = (await openEdits(db, bookId)).reverse()
  const left = 200 - open.length
  return left <= 0 ? open : [...open, ...(await db.select().from(edits).where(and(eq(edits.bookId, bookId), isNotNull(edits.settledAt))).orderBy(desc(edits.at)).limit(left))]
}

// 파일(매니페스트 JSON)에서 고친 칸의 값을 읽는다
export function fileValue(manifest: JsonObject, target: string, field: string): Json | undefined {
  const [kind, id] = [target.slice(0, target.indexOf(':')), target.slice(target.indexOf(':') + 1)]
  const groupList = (Array.isArray(manifest.groups) ? manifest.groups : []) as JsonObject[]
  if (kind === 'group') {
    const g = groupList.find((x) => x.slug === id)
    return g ? (g[field] ?? null) : undefined
  }
  for (const g of groupList) {
    const p = ((Array.isArray(g.posts) ? g.posts : []) as JsonObject[]).find((x) => x.key === id)
    if (!p) continue
    if (field.startsWith('checks.')) return ((p.checks ?? {}) as JsonObject)[field.slice(7)] ?? null
    return p[field] ?? null
  }
  return undefined
}

// 안 들어간 고침, 고친 차례로
export const openEdits = (tx: Exec, bookId: string) => tx.select().from(edits).where(and(eq(edits.bookId, bookId), isNull(edits.settledAt))).orderBy(IN_ORDER)

// ── 고친 칸 하나를 가른다 (docs/security/security-book-drift.md BD1 · BD2) ──
// 안내의 수 · 들이기의 멈춤 · 적기의 미리 보기 · 작가 홈의 카드가 모두 이것을 쓴다. 따로 셈하면 수가 어긋난다
// same = 파일에 이미 그 값이 있다 · file = 잃을 고침이 없어 파일을 따른다 · write = 파일에 적을 것 · clash = 파일에서도 바뀌었거나 그 글이 사라졌다
export type OpenCell = {
  target: string
  field: string
  edits: Edit[] // 이 칸의 안 들어간 고침, 고친 차례로
  answer: 'same' | 'file' | 'write' | 'clash'
  gone: boolean // 그 글이나 묶음이 파일에 없다
  back: boolean // 여러 번 고쳐 처음 값으로 돌아왔다
}
export function cellsOf(open: Edit[], manifest: JsonObject): OpenCell[] {
  const byCell = new Map<string, Edit[]>()
  for (const e of open) {
    const at = JSON.stringify([e.target, e.field])
    byCell.set(at, [...(byCell.get(at) ?? []), e])
  }
  const text = (v: unknown) => JSON.stringify(v ?? null)
  return [...byCell.values()].map((list) => {
    const { target, field } = list[0]
    const value = fileValue(manifest, target, field)
    const [now, first, last] = [value, list[0].before, list.at(-1)!.after].map(text)
    const ours = list.some((e) => text(e.after) === now) // 파일의 값이 화면이 적었던 값이다
    const gone = value === undefined
    const back = list.length > 1 && first === last
    const answer = gone ? (back || last === 'null' ? 'file' : 'clash') : now === last ? 'same' : ours ? 'write' : back ? 'file' : now === first ? 'write' : 'clash'
    return { target, field, edits: list, answer, gone, back }
  })
}
// 다른 칸 = 들이면 화면의 값이 사라지는 칸
const differs = (c: OpenCell) => c.answer === 'write' || c.answer === 'clash'
const lastOf = (c: OpenCell) => c.edits.at(-1)!

// 지문을 낸 그 글에서 다른 칸마다 마지막 고침의 번호. 풀거나 찾지 못하면 null — 까닭은 넘기지 않는다: 오류 글에 파일의 글 조각이 들 수 있다 (security-book-drift.md BD3)
export function waitingIn(text: string, open: Edit[]): number[] | null {
  try {
    const manifest = parseJson(text) as JsonObject
    return Array.isArray(manifest.groups) ? cellsOf(open, manifest).filter(differs).map((c) => lastOf(c).id) : null
  } catch {
    return null
  }
}

const FIELD_NAMES: Record<string, string> = { description: '메모', 'checks.facts': '사실 점검', 'checks.metaphor': '은유 점검', include: '책에 넣음' }

// 들이기 앞에서: 들이면 사라질 고침이 있으면 멈춘다 (force면 dropped로 닫고 넘어간다). 없으면 파일에 있는 것은 filed, 파일을 따른 것은 dropped로 닫는다
// moved = 마지막으로 들인 뒤에 파일이 바뀌었다 — 그때는 터미널의 후보 길도 막혀 있어 권하지 않는다. writable = 적기가 되는 때다 (파일이 그대로거나 들인 자리가 같다) — 아니면 화면의 버튼 이름도 다르다
export async function settleEdits(tx: Exec, bookId: string, manifest: JsonObject, { force, place, moved, writable }: { force: boolean; place: PlaceName; moved: boolean; writable: boolean }) {
  const open = await openEdits(tx, bookId)
  if (!open.length) return { filed: 0, dropped: 0 }
  const cells = cellsOf(open, manifest)
  const missing = cells.filter(differs)
  if (missing.length && !force) {
    const list = missing.map((c) => `${c.target} ${c.field} = ${JSON.stringify(lastOf(c).after)}`).join('\n  ')
    const fields = [...new Set(missing.map((c) => FIELD_NAMES[c.field] ?? c.field))].join(' · ')
    const next = moved ? '파일도 그사이 바뀌었다. 책 화면을 열어 맨 위 안내의 버튼을 누른다' : `책 화면의 “고친 것을 파일에 적기”를 누른다${place === 'shelf' ? '' : `. 터미널로는 pnpm db:export ${bookId} --candidate 뒤 그 책 폴더에서 pnpm manifest:apply`}`
    const why = `화면에서 고친 ${missing.length}칸(${fields})이 파일에 없어, 들이면 사라진다. 다음: “${writable ? '고친 것을 파일에 적기' : '다른 칸 보기'}”`
    throw new ImportStop('edits', `들이지 않았다. 바뀐 것은 없다. ${why}`, {
      after: why,
      long: `파일에 아직 안 들어간 고침이 있어 들여오기를 멈춘다 (덮으면 사라짐):\n  ${list}\n→ ${next}. 버리려면 --force`,
    })
  }
  const now = new Date()
  let filed = 0
  for (const c of cells) {
    const outcome = c.answer === 'same' ? 'filed' : 'dropped'
    if (outcome === 'filed') filed += c.edits.length
    await tx.update(edits).set({ settledAt: now, outcome }).where(inArray(edits.id, c.edits.map((e) => e.id)))
  }
  return { filed, dropped: open.length - filed }
}

// 고침 하나 버리기 (docs/security/security-first-book.md FB27): 칸 하나의 안 들어간 고침을 모두 dropped로 닫고 값을 to로 되돌린다. 줄은 지우지 않고 파일에는 닿지 않는다.
// ids = 화면이 본 그 칸의 고침 번호 전부. 지금의 것과 하나라도 다르면 아무것도 바꾸지 않는다
// to.value = 파일의 값, 글이 파일에 없으면 고치기 앞의 값 · to.bare = 파일의 꼴: no-key(칸이 없다) · null(checks가 null이다) · no-sub(점검표는 있는데 그 점검이 없다)
export type DropTo = { value: Json; bare: 'no-key' | 'null' | 'no-sub' | null }
export async function dropEdits(db: Db, bookId: string, target: string, field: string, ids: number[], to: DropTo) {
  const id = target.slice(target.indexOf(':') + 1)
  const changed = () => new EditError(409, '그사이 이 칸의 고침이 바뀌었다. 아무것도 버리지 않았다')
  return db.transaction(async (tx) => {
    // 줄을 먼저 잡는다: 함께 온 고치기 · 버리기는 이것이 끝난 뒤에 본다
    const group = target.startsWith('group:')
    const at = group ? and(eq(groups.bookId, bookId), eq(groups.slug, id)) : and(eq(posts.bookId, bookId), eq(posts.key, id))
    const row = group ? (await tx.select().from(groups).where(at).for('update'))[0] : (await tx.select().from(posts).where(at).for('update'))[0]
    const open = await openEdits(tx, bookId)
    const mine = open.filter((e) => e.target === target && e.field === field).map((e) => e.id)
    if (!row || !mine.length || JSON.stringify([...mine].sort((a, b) => a - b)) !== JSON.stringify([...ids].sort((a, b) => a - b))) throw changed()
    const without = (key: string) => (to.bare === 'no-key' ? row.keys.filter((k) => k !== key) : row.keys)
    if (group) await tx.update(groups).set({ include: to.value as boolean | null, keys: without('include') }).where(at)
    else if (field === 'description') await tx.update(posts).set({ description: to.value as string | null, keys: without('description') }).where(at)
    else {
      const now = 'checks' in row && row.checks && typeof row.checks === 'object' ? (row.checks as Record<string, unknown>) : {}
      const others = open.some((e) => e.target === target && e.field.startsWith('checks.') && e.field !== field)
      const { [field.slice(7)]: _, ...left } = now
      // 파일에 점검표가 없고 남은 점검 고침도 없으면 통째로 앞의 꼴로
      await tx.update(posts).set((to.bare === 'no-key' || to.bare === 'null') && !others ? { checks: null, keys: without('checks') } : to.bare === 'no-sub' ? { checks: left } : { checks: { ...now, [field.slice(7)]: to.value } }).where(at)
    }
    await tx.update(edits).set({ settledAt: new Date(), outcome: 'dropped' }).where(inArray(edits.id, mine))
    return { dropped: mine.length }
  })
}

// 같은 id의 책이 두 자리에 있으면 DB의 고침이 누구의 것인지 모른다 → 값이 파일과 같아도 멈춘다 (docs/security/security-first-book.md FB19)
export async function stopOnClash(tx: Exec, bookId: string) {
  const open = await tx.select({ id: edits.id }).from(edits).where(and(eq(edits.bookId, bookId), isNull(edits.settledAt)))
  if (open.length) throw new ImportStop('clash', `같은 id의 책이 원고 폴더와 ${SHELF_NAME}에 둘 있고, 화면에서 고친 것이 ${open.length}개 있어 멈췄다 (id가 겹친다). 어느 책의 고침인지 알 수 없다. ${SHELF_NAME} 목록의 id와 폴더 이름을 바꾸고 다시 들인다`)
}
