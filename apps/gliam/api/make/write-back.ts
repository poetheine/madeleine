// 화면에서 고친 것을 그 책의 매니페스트에 적기 · 고침 하나 버리기 (이슈 #162, docs/security/security-first-book.md 10절 FB1 · FB24 ~ FB28). Spring과 원고 폴더의 책이 같은 길을 쓴다.
// 적는 값은 안 들어간 고침에서만 온다: 지금 파일의 글에 칸마다 마지막 고침을 얹고, 다른 곳이 바로 그 칸들뿐인지 본다. DB에서 짠 매니페스트는 "다른 칸도 다른가"를 보고 멈추는 데만 쓴다.
// 파일이 들인 뒤에 바뀌었어도 들인 자리가 같으면 적는다: 부딪힌 칸이 없을 때 고친 칸만 얹고, 파일의 다른 곳은 그대로 두었다가 함께 들인다 (이슈 #247, docs/security/security-book-drift.md BD6 ~ BD13).
// 미리 보기의 지문을 적을 때 처음부터 다시 셈해, 본 것과 같을 때만 적는다
import { createHash } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { bookFile, cellsOf, dropEdits, exportManifest, fileValue, hashOf, manifestStates, openEdits, readBooksToChange, seatOf, SHELF_NAME, tilde, type BookAt, type BookPlaces, type Db, type DropTo, type Edit, type JsonObject, type Listed, type PlaceName, type Seat } from '@madeleine/db'
import { checkManifest, MANIFEST_MAX, parseJson } from '@madeleine/db/book-check'
import { mergeJson } from '@madeleine/db/json-merge'
import { keepBackup, leftoversIn, manifestSpot, placeIn, readFileAt, swapFile, type Io, type ListFile, type ListKind, type Mine, type Spot } from './files.ts'
import { MakeStop } from './stop.ts'

const KIND: ListKind = { file: '글 목록 파일', key: '', limit: { bytes: MANIFEST_MAX, rows: 0 } }
const POST_FIELDS = ['description', 'checks.facts', 'checks.metaphor']
const SEEN = '본 것과 지금이 달라 아무것도 바꾸지 않았다. 다시 보고 누른다'

type Json = JsonObject[string]
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const sha = (v: string | Buffer) => createHash('sha256').update(v).digest('hex')
const seal = (...parts: unknown[]) => sha(JSON.stringify([2, ...parts])) // 2 = 지문의 꼴

// ── 칸 하나 ── 미리 보기의 한 줄. 같은 칸을 여러 번 고친 것은 하나다
export type Cell = {
  target: string
  field: string
  title: string | null
  now: Json // 지금 파일의 값
  next: Json // 적을 값
  ids: number[]
  seal: string // 버릴 때 돌려주는 지문
  // 가르는 것은 cellsOf 하나다 (docs/security/security-book-drift.md BD1). write = 파일이 바뀐다 · same = 이미 파일과 같다(적으면 고침만 닫힌다) · file = 파일을 따른다(들이면 닫힌다) · clash = 파일에서도 바뀌었다 · gone = 그 글이나 묶음이 파일에 없다
  state: 'write' | 'same' | 'file' | 'clash' | 'gone'
  adds?: string // 점검표가 없던 글이라 함께 null로 생기는 다른 점검의 칸
  back?: true // 여러 번 고쳐 처음 값으로 돌아왔다
  changed?: Changed[] // 같은 key의 글이 파일에서 달라졌다 — 다른 글이 되었을 수 있다 (security-book-drift BD9)
}
export type Changed = { what: 'title' | 'file' | 'no'; was: string | null; now: string | null }
// 들인 뒤에 바뀐 파일의 다른 곳 (security-book-drift BD10): 값은 싣지 않고 글의 수만. changed = 고친 칸 말고 다른 곳이 바뀌었다 (빈칸 · 줄 모양은 아니다)
export type Others = { changed: boolean; before: number; after: number; added: number; gone: number; retitled: number }
// stop이 있으면 적지 못하는 까닭이고, seal이 없다. candidate = manifest:apply를 기다리는 옛 후보가 있다 · leftovers = 쓰다가 끊겨 남은 임시 파일
export type Preview = { place: PlaceName; file: string; cells: Cell[]; others?: Others; seal?: string; stop?: string; candidate?: true; leftovers?: string[] }

const listOf = (v: Json | undefined) => (Array.isArray(v) ? (v as JsonObject[]) : [])
function ownersOf(m: JsonObject, target: string): JsonObject[] {
  const id = target.slice(target.indexOf(':') + 1)
  const groups = listOf(m.groups)
  return target.startsWith('group:') ? groups.filter((g) => g.slug === id) : groups.flatMap((g) => listOf(g.posts)).filter((p) => p.key === id)
}
const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v)

// 값 하나를 얹는다. 없는 칸에 null이면 그대로 둔다. 점검표가 없으면 화면에서 고칠 때와 같은 꼴로 만든다 (edit.ts updatePost)
function put(m: JsonObject, { target, field }: Pick<Edit, 'target' | 'field'>, value: Json) {
  const [owner] = ownersOf(m, target)
  if (same(fileValue(m, target, field), value)) return
  if (!field.startsWith('checks.')) owner[field] = value
  else owner.checks = { ...(isObject(owner.checks) ? owner.checks : { facts: null, metaphor: null }), [field.slice(7)]: value }
}
// 고친 칸을 걷어 낸 나머지 — 두 글이 "그 칸들 말고는 같은가"를 견준다. 걷은 뒤 빈 점검표는 없는 것과 같다
function restOf(m: JsonObject, cells: Pick<Edit, 'target' | 'field'>[]): string {
  const rest = structuredClone(m)
  for (const { target, field } of cells)
    for (const owner of ownersOf(rest, target)) {
      if (!field.startsWith('checks.')) delete owner[field]
      else if (isObject(owner.checks)) delete owner.checks[field.slice(7)]
    }
  for (const { target, field } of cells)
    if (field.startsWith('checks.')) for (const owner of ownersOf(rest, target)) if (!isObject(owner.checks) || Object.values(owner.checks).every((v) => v === null)) delete owner.checks
  return JSON.stringify(rest)
}

// 같은 key의 글이 DB와 파일에서 다른가: 제목 · 원고 파일 · 글 번호. 묶음은 제목만
function changedOf(was: JsonObject | undefined, now: JsonObject | undefined, group: boolean): Changed[] {
  if (!was || !now) return []
  const text = (v: Json | undefined) => (v === null || v === undefined ? null : String(v))
  const no = (p: JsonObject) => text(isObject(p.brunch) ? p.brunch.no : null)
  const all: Changed[] = [{ what: 'title', was: text(was.title), now: text(now.title) }]
  if (!group) all.push({ what: 'file', was: text(was.file), now: text(now.file) }, { what: 'no', was: no(was), now: no(now) })
  return all.filter((c) => c.was !== c.now)
}
function othersOf(stored: JsonObject, file: JsonObject, changed: boolean): Others {
  const titles = (m: JsonObject) => new Map(listOf(m.groups).flatMap((g) => listOf(g.posts)).map((p) => [p.key, p.title ?? null]))
  const [was, now] = [titles(stored), titles(file)]
  const count = (a: typeof was, test: (key: Json) => boolean) => [...a.keys()].filter(test).length
  return { changed, before: was.size, after: now.size, added: count(now, (k) => !was.has(k)), gone: count(was, (k) => !now.has(k)), retitled: count(now, (k) => was.has(k) && was.get(k) !== now.get(k)) }
}

type Plan = { preview: Preview; spot: Spot; was: ListFile; out: Buffer | null; book: BookAt; file: JsonObject }

// 목록의 다른 줄이 이 파일을 제 것으로 가리키거나, 어느 줄의 진척 파일이면 적지 않는다
function shared(all: Listed, book: BookAt, path: string): boolean {
  const { dev, ino } = lstatSync(path)
  return [...all.books, ...all.hidden].some(({ row, dir }) =>
    [row.manifest, row.dashboard].some((value, i) => {
      if (value == null || (i === 0 && row.id === book.row.id && dir === book.dir)) return false
      const found = bookFile(row.id, value, dir)
      if (!found.ok) return false
      const st = lstatSync(found.file)
      return st.dev === dev && st.ino === ino
    }),
  )
}

async function planOf(db: Db, places: BookPlaces, mine: Mine, bookId: string, apart: () => void): Promise<Plan> {
  const all = readBooksToChange(places)
  const book = all.books.find((b) => b.row.id === bookId)
  if (!book) throw new MakeStop(404, '책 목록에 없는 책')
  const stored = (await exportManifest(db, bookId)) as JsonObject | null
  const state = (await manifestStates(db, [book]))[bookId]
  if (!stored || !state) throw new MakeStop(409, '아직 들이지 않은 책이다. 먼저 “파일에서 다시 들이기”를 누른다')
  const open = await openEdits(db, bookId) // 자리의 표시(state)보다 뒤에: 그사이 다른 자리에서 들였으면 이 고침도 닫혀 있다 (security-book-drift BD6)

  // 여기부터는 기다리지 않는다: 이 뒤의 읽기부터 바꾸기까지 다른 요청이 끼어들지 못한다
  apart()
  const found = bookFile(bookId, book.row.manifest, book.dir)
  if (!found.ok && found.why === 'path') throw new MakeStop(409, 'books.json의 manifest 칸이 책 폴더 안의 .json 이름이 아니다')
  const inner = String(book.row.manifest)
  if (book.place === 'shelf') placeIn(mine, ['writing', 'books', bookId, ...inner.split('/').slice(0, -1)], false) // Spring은 자료 폴더의 더 엄한 확인까지
  const spot = manifestSpot(dirname(book.dir), bookId, inner)
  if (shared(all, book, spot.path)) throw new MakeStop(409, '글 목록 파일을 목록의 다른 줄이나 진척 파일도 함께 쓰고 있다. 건드리지 않았다')
  const was = readFileAt(spot, KIND)
  const text = was.bytes?.toString('utf8') ?? ''
  if (!was.bytes || !Buffer.from(text).equals(was.bytes)) throw new MakeStop(409, '글 목록 파일을 UTF-8로 읽지 못했다. 건드리지 않았다')
  const file = checkManifest(text)

  let stop: string | undefined = book.clash ? `같은 id의 책이 원고 폴더와 ${SHELF_NAME}에 둘 있어 누구의 고침인지 모른다. ${SHELF_NAME} 목록의 id와 폴더 이름을 바꾼 뒤 다시 본다` : undefined
  const cells = cellsOf(open, file).map(({ target, field, edits: list, answer, back }): Cell => {
    const { before } = list[0]
    const next = (list.at(-1)!.after ?? null) as Json
    const owners = ownersOf(file, target)
    const now = (owners.length ? (fileValue(file, target, field) ?? null) : null) as Json
    const ids = list.map((e) => e.id).sort((a, b) => a - b)
    if (!(target.startsWith('group:') ? field === 'include' : target.startsWith('post:') && POST_FIELDS.includes(field))) stop ??= '적을 수 없는 칸의 고침이 있다. 파일에는 메모 · 점검 · 책에 넣음만 적는다'
    else if (answer === 'clash' && !owners.length) stop ??= '고친 글이나 묶음이 지금 파일에 없다. 그 고침을 버리거나 파일을 되돌린 뒤 다시 본다'
    else if (owners.length > 1) stop ??= '같은 slug의 묶음이 파일에 둘 있다. slug를 다르게 적은 뒤 그 고침을 버리고 “파일에서 다시 들이기”를 누른다'
    // 파일의 값은 고치기 앞의 것이거나, 앞서 적다 만 우리 값이어야 한다
    else if (answer === 'clash') stop ??= '화면에서 고친 칸이 파일에서도 바뀌었다. 덮지 않는다. 파일의 값을 쓰려면 그 고침을 버리고, 화면의 값을 쓰려면 파일에 손으로 적은 뒤 다시 들인다'
    const [old] = ownersOf(stored, target)
    const title = (owners[0] ?? old)?.title
    const changed = answer === 'write' || answer === 'clash' ? changedOf(old, owners[0], target.startsWith('group:')) : []
    return {
      target,
      field,
      title: typeof title === 'string' ? title : null,
      now: owners.length ? now : ((before ?? null) as Json),
      next,
      ids,
      seal: seal('drop', bookId, book.place, spot.path, target, field, ids, owners.length, now),
      state: answer === 'clash' && !owners.length ? 'gone' : answer,
      ...(back && { back: true as const }),
      ...(changed.length && { changed }),
    }
  })
  for (const c of cells) {
    if (c.state !== 'write' || !c.field.startsWith('checks.') || isObject(ownersOf(file, c.target)[0]?.checks)) continue
    const other = c.field === 'checks.facts' ? 'checks.metaphor' : 'checks.facts'
    if (!cells.some((x) => x.target === c.target && x.field === other && x.state === 'write')) c.adds = other
  }
  if (!cells.length) stop ??= '파일에 적을 고침이 없다'
  // 들인 자리가 같으면 파일이 바뀌었어도 적는다. 다르거나 모르면 앞의 규칙 그대로다 (security-book-drift BD6) — 다른 폴더의 같은 id인 책에 적지 않게
  const seat: Seat = found.ok ? seatOf(state.from, found.file) : 'unknown'
  const fresh = hashOf(text) === state.hash
  const wide = seat === 'same' && !fresh
  const writes = cells.filter((c) => c.state === 'write') // 적는 것은 이것뿐이다. 파일을 따르는 칸에 화면의 옛 값을 얹지 않는다 (security-book-drift BD7)
  const strange = restOf(file, cells) !== restOf(stored, cells)
  // 다른 칸이 하나도 없으면 손으로 적거나 버릴 것도 없다 → 들이기만 하면 된다
  const nothing = cells.every((c) => c.state === 'same' || c.state === 'file') && '파일에 적을 것이 없다. “파일에서 다시 들이기”를 누른다'
  const moved = nothing || (seat === 'other' ? '이 화면은 다른 폴더에서 들인 것이다. 그 폴더의 고침이면 원고 폴더를 되돌린 뒤 적고, 필요 없으면 버린 뒤 다시 들인다' : '들여온 뒤에 글 목록 파일의 다른 곳이 바뀌어 적지 않는다. 화면에서 고친 값을 파일에 손으로 적거나 버린 뒤 “파일에서 다시 들이기”를 누른다')
  const sneaked = '고친 칸 말고도 DB 사본이 파일과 다른 곳이 있어 적지 않는다. 고침을 버리고 “파일에서 다시 들이기”를 누르면 맞는다'
  // 견주는 것 둘 (security-book-drift BD8). 앞의 것만 넓힐 때 푼다: 고친 칸 말고도 파일과 DB가 같은가
  if (!wide && (strange || cells.some((c) => c.state === 'file'))) stop ??= fresh ? nothing || sneaked : moved
  // 뒤의 것은 늘 본다: 적을 값이 지금 화면의 값과 같은가. 넓힐 때 적지 않는 칸은 들이면 파일의 값이 되니 견주지 않는다
  if ((wide ? writes : cells).some((c) => !same(fileValue(stored, c.target, c.field), c.next))) stop ??= nothing || (fresh ? sneaked : '화면의 값이 고친 기록과 달라 적지 않는다. 그 고침을 버리고 “파일에서 다시 들이기”를 누르면 맞는다')

  let out: Buffer | null = null
  if (!stop && !writes.length) out = was.bytes // 적을 것이 없으면 파일도 직전 파일도 쓰지 않고 들이기만 한다 (security-book-drift BD13)
  else if (!stop) {
    const want = structuredClone(file)
    for (const c of writes) put(want, c, c.next)
    const merged = mergeJson(text, want)
    const after = checkManifest(merged)
    out = Buffer.from(merged)
    if (out.length > MANIFEST_MAX || restOf(after, writes) !== restOf(file, writes) || writes.some((c) => !same(fileValue(after, c.target, c.field), c.next)) || JSON.stringify(parseJson(merged)) !== JSON.stringify(want)) stop = '고친 값을 파일에 바르게 끼우지 못했다. 건드리지 않았다'
  }
  const others = wide ? othersOf(stored, file, strange) : undefined
  const at = dirname(spot.path)
  const leftovers = leftoversIn(at)
  const edits = [...open].sort((a, b) => a.id - b.id).map((e) => [e.id, e.target, e.field, e.before ?? null, e.after ?? null])
  const preview: Preview = {
    place: book.place,
    file: tilde(spot.path),
    cells,
    ...(others && { others }),
    ...(stop ? { stop } : { seal: seal('write', bookId, book.place, spot.path, sha(was.bytes), edits, state.hash, sha(out!), seat, cells.map((c) => [c.target, c.field, c.state, c.changed ?? null]), others ?? null) }),
    ...(lstatSync(join(at, 'desk/collect/manifest.candidate.json'), { throwIfNoEntry: false }) && { candidate: true as const }),
    ...(leftovers.length && { leftovers }),
  }
  return { preview, spot, was, out: stop ? null : out, book, file }
}

export class SeenStop extends MakeStop {
  preview: Preview
  constructor(message: string, preview: Preview) {
    super(409, message)
    this.preview = preview
  }
}

// 파일에는 적었고 들이기만 남았다. wrote = 적은 파일과 직전 파일의 자리
export class HalfStop extends MakeStop {
  wrote: Wrote
  // why = 들이기가 멈춘 까닭. 우리가 지은 글만 받는다 — 모르는 오류의 글에는 고친 값이 들 수 있다 (security-book-drift BD12)
  constructor(wrote: Wrote, why?: string) {
    super(409, `고친 값을 파일에는 적었고, DB에 들이기가 남았다. ${why ? `멈춘 까닭: ${why}` : '“파일에서 다시 들이기”를 누르면 이어진다'}`)
    this.wrote = wrote
  }
}
export type Wrote = { file: string | null; backup: string | null; place: PlaceName }

type Who = [db: Db, places: BookPlaces, mine: Mine, bookId: string, apart: () => void]
export const previewOf = async (...who: Who): Promise<Preview> => (await planOf(...who)).preview

// 적는다. file = 바꾼 파일(보이는 글), 바꿀 것이 없었으면 null · backup = 직전 파일
export async function writeBack(who: Who, given: string, io: Io = {}): Promise<Wrote> {
  const { preview, spot, was, out, book } = await planOf(...who)
  const [, , mine, bookId, apart] = who
  if (preview.stop) throw new SeenStop(preview.stop, preview)
  if (preview.seal !== given) throw new SeenStop(SEEN, preview)
  if (out!.equals(was.bytes!)) return { file: null, backup: null, place: book.place }
  const kept = keepBackup(mine, `${book.place}-${bookId}`, was.bytes!, io)
  apart()
  swapFile(spot, was, out!, KIND, io)
  kept.prune()
  return { file: tilde(spot.path), backup: tilde(kept.path), place: book.place }
}

// 칸 하나의 고침을 버린다. 파일에는 쓰지 않는다
export async function dropCell(who: Who, given: { seal: string; ids: number[] }): Promise<{ dropped: number }> {
  const { preview, book, file } = await planOf(...who)
  const [db, , , bookId] = who
  if (book.clash) throw new SeenStop(preview.stop!, preview)
  const cell = preview.cells.find((c) => c.seal === given.seal && same(c.ids, [...given.ids].sort((a, b) => a - b)))
  if (!cell) throw new SeenStop(SEEN, preview)
  if (cell.state === 'same') throw new SeenStop('이미 파일에 있는 값이다. 버리지 않고 “파일에서 다시 들이기”를 누르면 고침이 닫힌다', preview)
  const { target, field } = cell
  const owners = ownersOf(file, target)
  if (owners.length > 1) throw new SeenStop('같은 slug의 묶음이 파일에 둘 있어 어느 값으로 돌릴지 모른다', preview)
  if (!(target.startsWith('group:') ? field === 'include' : POST_FIELDS.includes(field))) throw new SeenStop(preview.stop ?? SEEN, preview)
  const key = field.startsWith('checks.') ? 'checks' : field
  const bare: DropTo['bare'] = !owners.length ? null : !Object.hasOwn(owners[0], key) ? 'no-key' : owners[0][key] === null ? 'null' : key === 'checks' && !Object.hasOwn(owners[0].checks as JsonObject, field.slice(7)) ? 'no-sub' : null
  return dropEdits(db, bookId, target, field, cell.ids, { value: cell.now, bare })
}
