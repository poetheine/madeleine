// 책의 파일과 DB가 갈라졌을 때 (이슈 #247, docs/plan/plan-book-drift.md 3 ~ 6절 · docs/security/security-book-drift.md BD1 ~ BD16). 책은 지어낸 것이고 파일은 임시 폴더, DB는 메모리의 내장 DB다
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PGlite } from '../../../packages/db/node_modules/@electric-sql/pglite/dist/index.js'
import { getTableName, sql } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import type { BookPlaces } from '../../../packages/db/src/book-places'
import { MANIFEST_MAX } from '../../../packages/db/src/book-check'
import { addRoles, dbOf } from '../../../packages/db/src/embedded'
import { exportCandidate, exportManifest, importBook, importedFrom, roundtripOf } from '../../../packages/db/src/manifest'
import { hashOf } from '../../../packages/db/src/writing'
import { Hono } from '../../../packages/gate/node_modules/hono/dist/index.js'
import { mountBooks } from '../api/books'
import { makeDoors, mountMake } from '../api/make/mount'
import { previewOf } from '../api/make/write-back'
import { BookNotices, type Book } from '../src/entities/book'
import { editRows } from '../src/widgets/writer-home'

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'book-drift-')))
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/db/migrations')
const SECRET = 'canary-q7z'
let pg: PGlite
const db = () => dbOf(pg)
beforeAll(async () => {
  pg = await PGlite.create()
  await addRoles(pg)
  const { entries } = JSON.parse(readFileSync(join(MIGRATIONS, 'meta/_journal.json'), 'utf8')) as { entries: { idx: number; tag: string }[] }
  for (const { tag } of entries.sort((a, b) => a.idx - b.idx)) await pg.exec(readFileSync(join(MIGRATIONS, `${tag}.sql`), 'utf8').replaceAll('--> statement-breakpoint', ''))
}, 60_000)
afterAll(async () => {
  await pg?.close()
  rmSync(TMP, { recursive: true, force: true })
})
beforeEach(async () => void (await db().execute(sql`truncate writer.books cascade`)))

const START = {
  title: '등대지기의 노트',
  groups: [
    { title: '하나', slug: 'one', include: false, posts: [{ key: 'lamp', title: '등을 켜는 법', description: null, checks: { facts: null, metaphor: null } }, { key: 'fog', title: '안개 신호', description: '앞의 메모' }] },
    { title: '둘', slug: 'two', posts: [{ key: 'sea', title: '바다의 소리' }] },
  ],
}
const put = (file: string, v: unknown) => (mkdirSync(dirname(file), { recursive: true }), writeFileSync(file, typeof v === 'string' ? v : `${JSON.stringify(v, null, 2)}\n`))
let n = 0
async function world(ids = ['b']) {
  const top = join(TMP, `w${n++}`)
  const [mine, given] = [join(top, 'home/.gliam'), join(top, 'writing')]
  mkdirSync(mine, { recursive: true })
  const places: BookPlaces = { shelf: join(mine, 'writing'), given, from: 'beside' }
  const line = (id: string) => ({ id, title: `책 ${id}`, manifest: 'm.json' })
  const fileOf = (id: string) => join(given, 'books', id, 'm.json')
  put(join(given, 'books/books.json'), ids.map(line))
  for (const id of ids) put(fileOf(id), START)
  const app = new Hono().basePath('/api')
  app.onError((e: Error & { status?: number }, c: any) => c.json({ detail: e.status ? e.message : '서버 오류' }, e.status ?? 500))
  mountBooks(app as never, db(), places)
  mountMake(app as never, db(), makeDoors({ id: 'author', pressed: () => null }), places, { dir: mine, own: false })
  const ask = async (method: string, path: string, body: unknown = {}) => {
    const r = await app.request(`http://x/api/books${path}`, { method, ...(method !== 'GET' && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
    const text = await r.text()
    return { status: r.status, text, json: JSON.parse(text) as any }
  }
  for (const id of ids) expect((await ask('POST', `/${id}/import`)).status).toBe(200)
  const memo = async (key: string, ...values: (string | null)[]) => { for (const description of values) expect((await ask('PATCH', `/b/posts/${key}`, { description })).json.changed).toBe(1) }
  const facts = async (key: string, ...values: (string | null)[]) => { for (const v of values) expect((await ask('PATCH', `/b/posts/${key}`, { checks: { facts: v } })).json.changed).toBe(1) }
  // 파일을 다른 데서 고친 것
  const hand = (change: (m: any) => void) => { const m = JSON.parse(readFileSync(fileOf('b'), 'utf8')); change(m); put(fileOf('b'), m) }
  const book = async (id = 'b') => (await ask('GET', '')).json.books.find((b: any) => b.id === id)
  return { top, places, ask, memo, facts, hand, book, file: fileOf('b'), fileOf, line }
}
type W = Awaited<ReturnType<typeof world>>
const log = async () => ((await db().execute(sql`select outcome from writer.edits order by id`)) as any).rows.map((r: any) => r.outcome)

const draw = (book: Book, main = true) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <BookNotices book={book} {...(main && { buttons: { write: (label: string) => <button>{label}</button>, bring: <button>파일에서 다시 들이기</button> } })} />
    </MemoryRouter>,
  )
const [lamp, fog] = [(m: any) => m.groups[0].posts[0], (m: any) => m.groups[0].posts[1]]
const retitle = (m: any) => (fog(m).title = '안개 속의 신호')

describe('기획안 3절의 상태마다 안내 하나, 안내의 수 = 멈춤 글의 수 = 홈 카드의 줄 수', () => {
  const WRITE = '고친 것을 파일에 적기'
  const BRING = '파일에서 다시 들이기'
  const FIX = '글 목록 파일을 먼저 고친다'
  // [상태, 만드는 법, 다른 칸, 안내의 첫 줄(없으면 null), 들이기의 답]
  const STATES: [string, (w: W) => unknown, number | null, string | null, 200 | 'edits' | 'file' | 'clash'][] = [
    ['0 둘이 같음', () => 0, 0, null, 200],
    ['1 화면만 고침', (w) => w.memo('lamp', '첫 문단을 줄인다'), 1, WRITE, 'edits'],
    ['2 파일만 바뀜', (w) => w.hand(retitle), 0, BRING, 200],
    ['3 둘 다, 다른 글', async (w) => (await w.memo('lamp', '메모'), w.hand(retitle)), 1, WRITE, 'edits'],
    ['3 둘 다, 같은 글의 제목', async (w) => (await w.memo('lamp', '메모'), w.hand((m) => (lamp(m).title = '새 제목'))), 1, WRITE, 'edits'],
    ['3 둘 다, 글이 늘어남', async (w) => (await w.memo('lamp', '메모'), w.hand((m) => m.groups[1].posts.push({ key: 'new' }))), 1, WRITE, 'edits'],
    ['3 둘 다, 다른 묶음으로', async (w) => (await w.memo('lamp', '메모'), w.hand((m) => m.groups[1].posts.push(m.groups[0].posts.shift()))), 1, WRITE, 'edits'],
    ['3-1 파일은 줄 모양만', async (w) => (await w.memo('lamp', '메모'), put(w.file, JSON.stringify(START))), 1, WRITE, 'edits'],
    ['4 같은 칸을 다르게', async (w) => (await w.memo('fog', '화면의 값'), w.hand((m) => (fog(m).description = '파일의 값'))), 1, WRITE, 'edits'],
    ['4-1 같은 칸을 같은 값으로', async (w) => (await w.memo('fog', '같은 값'), w.hand((m) => (fog(m).description = '같은 값'))), 0, BRING, 200],
    ['5 고친 글이 사라짐', async (w) => (await w.memo('fog', '메모'), w.hand((m) => m.groups[0].posts.pop())), 1, WRITE, 'edits'],
    ['5 key가 바뀜', async (w) => (await w.memo('fog', '메모'), w.hand((m) => (fog(m).key = 'fog-2'))), 1, WRITE, 'edits'],
    ['5-1 사라졌고 마지막 값도 빈 값', async (w) => (await w.memo('fog', null), w.hand((m) => m.groups[0].posts.pop())), 0, BRING, 200],
    ['6 되돌아옴, 파일 그대로', (w) => w.facts('lamp', 'agree', null), 0, null, 200],
    ['6-1 되돌아옴 + 파일의 다른 곳', async (w) => (await w.facts('lamp', 'agree', null), w.hand(retitle)), 0, BRING, 200],
    ['6-2 되돌아옴 + 파일의 그 칸', async (w) => (await w.memo('fog', '잠깐', '앞의 메모'), w.hand((m) => (fog(m).description = '파일의 값'))), 0, BRING, 200],
    ['7 파일이 깨짐, 고침 있음', async (w) => (await w.memo('lamp', '메모'), put(w.file, '{ 틀림')), null, FIX, 'file'],
    ['7 파일이 없음, 고침 있음', async (w) => (await w.memo('lamp', '메모'), rmSync(w.file)), null, FIX, 'file'],
    ['7 파일이 깨짐, 고침 없음', (w) => put(w.file, '{ 틀림'), 0, BRING, 'file'],
    ['8 같은 id의 책이 둘', async (w) => (await w.memo('lamp', '메모'), put(join(w.places.shelf, 'books/books.json'), [w.line('b')]), put(join(w.places.shelf, 'books/b/m.json'), START)), null, '같은 id의 책이 가려졌다', 'clash'],
    ['3과 6이 섞임: 켰다 끈 것 22 + 메모 1', async (w) => { for (let i = 0; i < 11; i++) await w.facts('lamp', 'agree', null); await w.memo('lamp', '메모'); w.hand(retitle) }, 1, WRITE, 'edits'],
    ['여러 칸', async (w) => (await w.memo('lamp', '하나', '둘'), await w.facts('lamp', 'hold'), await w.ask('PATCH', '/b/groups/two', { include: true })), 3, WRITE, 'edits'],
  ]
  it.each(STATES)('%s', async (_, make, count, first, answer) => {
    const w = await world()
    await make(w)
    const book = await w.book()
    expect(book.differs).toBe(count)
    const html = draw(book)
    expect(html.split('stale-note').length - 1).toBe(first ? 1 : 0)
    if (first) expect(html.includes('book-notice') ? /<p class="book-notice__next">(.*?)<\/p>/.exec(html)![1] : html).toContain(first)
    if (count) expect(html).toContain(`화면에서 고친 ${count}칸`)
    for (const on of [html, draw(book, false)]) expect(on).not.toMatch(/db:|manifest:apply|<code/)
    // 글 목록 두 화면에는 버튼이 없다
    expect(draw(book, false)).not.toContain('<button')
    if (first && ![FIX, '같은 id의 책이 가려졌다'].includes(first)) expect(draw(book, false)).toContain('책 화면에서 보기</a>')
    const edits = (await w.ask('GET', '/b/edits')).json
    if (count !== null) expect(editRows([{ book, edits }]).length).toBe(count)
    const seen = await w.ask('POST', '/b/import')
    expect(seen.status === 200 ? 200 : seen.json.why).toBe(answer)
    if (answer === 'edits') {
      expect(seen.json.detail).toMatch(new RegExp(`^들이지 않았다\\. 바뀐 것은 없다\\. 화면에서 고친 ${count}칸\\(.+\\)이 파일에 없어, 들이면 사라진다\\. 다음: “${first}”$`)) // 안내에 있는 버튼과 같은 이름
      expect((await w.ask('GET', '/b/write')).json.cells.filter((c: any) => ['write', 'clash', 'gone'].includes(c.state)).length).toBe(count)
    }
    if (answer === 200) expect(draw(await w.book())).toBe('')
  })
  it('칸의 이름은 화면의 말로, 고친 차례대로', async () => {
    const w = await world()
    await w.memo('lamp', '메모')
    await w.facts('sea', 'agree')
    await w.memo('fog', '또')
    expect((await w.ask('POST', '/b/import')).json.detail).toContain('고친 3칸(메모 · 사실 점검)이')
  })
})

describe('BD1 · BD2 칸을 가르는 답', () => {
  const states = async (w: W) => { const p = (await w.ask('GET', '/b/write')).json; return { cells: p.cells.map((c: any) => c.state), stop: p.stop as string | undefined, seal: p.seal as string | undefined } }
  it('파일에 우리 중간 값이 있으면 되돌아온 칸도 적을 것이다: 들이기는 멈추고, 적으면 파일이 A로', async () => {
    const w = await world()
    await w.memo('fog', 'B', '앞의 메모')
    w.hand((m) => (fog(m).description = 'B')) // 적었는데 들이기가 끊긴 뒤 화면에서 되돌림
    expect([(await w.book()).differs, (await w.ask('POST', '/b/import')).status, (await states(w)).cells]).toEqual([1, 409, ['write']])
    const { seal } = await states(w)
    expect((await w.ask('POST', '/b/write', { seal })).status).toBe(200)
    expect([fog(JSON.parse(readFileSync(w.file, 'utf8'))).description, (await w.book()).differs, await log()]).toEqual(['앞의 메모', 0, ['filed', 'filed']])
  })
  it('A → B → A이고 파일이 C: 들이면 C가 되고 고침은 dropped', async () => {
    const w = await world()
    await w.memo('fog', 'B', '앞의 메모')
    w.hand((m) => (fog(m).description = 'C'))
    expect((await states(w)).cells).toEqual(['file'])
    expect((await w.ask('POST', '/b/import')).status).toBe(200)
    expect([fog((await w.ask('GET', '/b/manifest')).json).description, await log()]).toEqual(['C', ['dropped', 'dropped']])
  })
  it('되돌아왔고 글이 사라짐: 통과 · 점검을 켰다 끄고 파일은 켠 값: 멈춤', async () => {
    const w = await world()
    await w.memo('fog', 'B', '앞의 메모')
    w.hand((m) => m.groups[0].posts.pop())
    expect([(await states(w)).cells, (await w.ask('POST', '/b/import')).status, await log()]).toEqual([['file'], 200, ['dropped', 'dropped']])
    await w.facts('lamp', 'agree', null)
    w.hand((m) => (lamp(m).checks.facts = 'agree'))
    expect([(await states(w)).cells, (await w.ask('POST', '/b/import')).status]).toEqual([['write'], 409])
  })
})

describe('BD3 책 목록에서 파일을 푸는 것', () => {
  const deep = `${'['.repeat(1_000_000)}${']'.repeat(1_000_000)}`
  it.each([
    ['깨진 JSON', `{"groups": [], "${SECRET}" }`],
    ['묶음이 null', `{"groups":[null],"x":"${SECRET}"}`],
    ['백만 단 배열', deep],
    ['칸의 값이 백만 단', `{"groups":[{"posts":[{"key":"lamp","description":${deep}}]}]}`],
    ['groups가 없음', '{}'],
    ['null', 'null'],
    ['4MB 넘음', `${JSON.stringify(START)}${' '.repeat(MANIFEST_MAX)}`],
    ['없는 파일', null],
  ])('%s: 200이고 그 책만 null, 다른 둘은 그대로', async (_, text) => {
    const w = await world(['a', 'b', 'c'])
    await w.memo('lamp', SECRET)
    await w.ask('PATCH', '/c/posts/lamp', { description: '메모' })
    if (text === null) rmSync(w.file)
    else put(w.file, text)
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k))
    const r = await w.ask('GET', '')
    expect([r.status, r.json.books.map((b: any) => [b.id, b.differs, b.fresh])]).toEqual([200, [['a', 0, true], ['b', null, false], ['c', 1, true]]])
    expect([r.text.includes(SECRET), said.flatMap((s) => s.mock.calls)]).toEqual([false, []])
    said.forEach((s) => s.mockRestore())
    // 모르면 숨기지 않는다: 칸마다 마지막 것
    expect((await w.ask('GET', '/b/edits')).json.map((e: any) => e.differs)).toEqual([true])
  })
  it('고침이 없는 책은 풀지 않는다 · 수만 싣는다 · 줄에 심은 differs는 닿지 않는다 · 자리의 표시도 없다', async () => {
    const w = await world(['a', 'b'])
    put(join(w.places.given, 'books/books.json'), [{ ...w.line('a'), differs: 9 }, w.line('b')])
    put(w.fileOf('a'), '{ 틀림')
    await w.memo('lamp', SECRET)
    const r = await w.ask('GET', '')
    expect(r.json.books.map((b: any) => b.differs)).toEqual([0, 1])
    expect([r.text.includes(SECRET), r.text.includes('waiting'), r.text.includes('madeleine:from'), r.text.includes(hashOf(w.file))]).toEqual([false, false, false, false])
  })
  it('안 들어간 고침이 200줄을 넘어도 홈 카드의 줄 수가 안내와 같다', async () => {
    const w = await world()
    await w.memo('fog', '맨 처음 것')
    await db().execute(sql`insert into writer.edits (book_id, target, field, before, after) select 'b', 'post:lamp', 'checks.facts', (case when i % 2 = 1 then 'null' else '"agree"' end)::json, (case when i % 2 = 1 then '"agree"' else 'null' end)::json from generate_series(1, 210) i`)
    const book = await w.book()
    const edits = (await w.ask('GET', '/b/edits')).json
    expect([book.pendingEdits, book.differs, editRows([{ book, edits }]).map((r) => r.field)]).toEqual([211, 1, ['메모']])
  })
})

it('BD4 아는 동작: 적고 들인 뒤 다른 프로그램이 옛 글로 덮으면, 들이기가 메모를 옛 값으로 돌린다', async () => {
  const w = await world()
  const old = readFileSync(w.file, 'utf8')
  await w.memo('fog', '새 메모')
  const { seal } = (await w.ask('GET', '/b/write')).json
  expect((await w.ask('POST', '/b/write', { seal })).status).toBe(200)
  put(w.file, old)
  const html = draw(await w.book())
  expect([html.includes('누르면 이 화면이 파일의 지금 값으로 바뀐다'), html.includes('사라지지 않는다')]).toEqual([true, false])
  expect([(await w.ask('POST', '/b/import')).status, fog((await w.ask('GET', '/b/manifest')).json).description]).toEqual([200, '앞의 메모'])
})

describe('BD5 들인 자리의 표시', () => {
  const row = async () => ((await db().execute(sql`select keys, extra from writer.manifests where book_id = 'b'`)) as any).rows[0]
  it('실제 경로를 줄인 것이고, 파일로 나가지 않는다', async () => {
    const w = await world()
    expect(importedFrom(await row())).toBe(hashOf(realpathSync.native(w.file)))
    expect(JSON.stringify(await row())).not.toContain(TMP)
    expect(JSON.stringify(await exportManifest(db(), 'b'))).toBe(JSON.stringify(START))
    expect((await roundtripOf(db(), 'b', w.places)).map(([, file, out]) => file === out)).toEqual([true, true])
    await w.memo('lamp', '메모')
    expect((await w.ask('GET', '/b/write')).text).not.toMatch(/madeleine:from/)
    put(w.file, { set: false, 모름: 1, ...START })
    await importBook(db(), 'b', w.places, { force: true })
    expect([(await w.book()).noSet, importedFrom(await row())]).toEqual([true, hashOf(w.file)])
  })
  it('파일에 같은 이름의 칸이 있으면 모름이고, 그 칸은 그대로 나간다', async () => {
    const w = await world()
    const planted = { 'madeleine:from': hashOf(w.file), ...START }
    put(w.file, planted)
    await importBook(db(), 'b', w.places)
    expect([importedFrom(await row()), JSON.stringify(await exportManifest(db(), 'b'))]).toEqual([null, JSON.stringify(planted)])
    expect(importedFrom({ keys: ['groups'], extra: null })).toBe(null) // 표시 앞에 들인 사본
  })
})

it('터미널의 멈춤 글: 파일이 그대로면 후보 길도, 파일이 바뀌었으면 책 화면만 가리킨다', async () => {
  const w = await world()
  mkdirSync(join(dirname(w.file), 'desk/collect'), { recursive: true })
  const long = () => importBook(db(), 'b', w.places).then(() => '', (e) => e.long as string)
  const candidate = () => exportCandidate(db(), 'b', w.places).then(() => '', (e) => e.message as string)
  await w.memo('lamp', '메모')
  expect([(await long()).includes('--candidate'), await candidate()]).toEqual([true, ''])
  w.hand(retitle)
  expect([/--candidate|manifest:apply/.test(await long()), (await long()).includes('책 화면을 열어'), (await candidate()).includes('책 화면을 열어'), (await candidate()).includes('db:import')]).toEqual([false, true, true, false])
  w.hand((m) => (lamp(m).description = '메모'))
  expect(await candidate()).toContain('먼저 pnpm db:import b')
})

// ── 걸음 2: 적기 넓히기 ──
const look = async (w: W) => (await w.ask('GET', '/b/write')).json
const press = async (w: W) => w.ask('POST', '/b/write', { seal: (await look(w)).seal ?? '0'.repeat(64) })
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const kept = (w: W) => { try { return readdirSync(join(w.top, 'home/.gliam/writing-backups'), { recursive: true }).filter((f) => String(f).endsWith('.json')).length } catch { return 0 } }
// 표시가 생기기 전에 들인 사본
const unmark = () => db().execute(sql`update writer.manifests set extra = null`)

describe('넓힌 적기: 부딪힌 칸이 없으면 한 번으로 끝난다 (기획안 8절)', () => {
  it.each<[string, (m: any) => void]>([
    ['다른 글의 제목', retitle],
    ['같은 글의 제목', (m) => (lamp(m).title = '새 제목')],
    ['글이 늘어남', (m) => m.groups[1].posts.push({ key: 'new', title: '새 글' })],
    ['다른 묶음으로', (m) => m.groups[1].posts.push(m.groups[0].posts.shift())],
  ])('%s: 적은 뒤 안내 0, 파일에서 달라진 것은 메모 하나, 파일의 바뀐 곳이 화면에', async (_, change) => {
    const w = await world()
    await w.memo('lamp', '첫 문단을 줄인다')
    w.hand(change)
    const want = read(w.file)
    want.groups.flatMap((g: any) => g.posts).find((p: any) => p.key === 'lamp').description = '첫 문단을 줄인다'
    expect((await look(w)).cells.map((c: any) => c.state)).toEqual(['write'])
    expect((await press(w)).status).toBe(200)
    expect([read(w.file), (await w.ask('GET', '/b/manifest')).json, draw(await w.book()), await log()]).toEqual([want, want, '', ['filed']])
  })
})

describe('BD6 들인 자리가 같을 때만 넓힌다', () => {
  // 같은 id · 같은 key · 빈 칸인 책이 있는 다른 폴더
  const elsewhere = (w: W) => {
    const other = join(w.top, 'other')
    put(join(other, 'books/books.json'), [w.line('b')])
    put(join(other, 'books/b/m.json'), { ...START, title: '다른 책' })
    return other
  }
  it('다른 폴더로 바꿈: 멈추고 두 폴더 모두 바이트까지 그대로. 안내도 적기를 권하지 않는다. 앞 폴더로 돌아오면 적힌다', async () => {
    const w = await world()
    await w.memo('lamp', '앞 폴더의 메모')
    const [first, other] = [w.places.given, elsewhere(w)]
    const texts = () => [w.file, join(other, 'books/b/m.json')].map((f) => readFileSync(f, 'utf8'))
    const before = texts()
    w.places.given = other
    const seen = await look(w)
    expect([seen.seal, seen.stop.startsWith('이 화면은 다른 폴더에서 들인 것이다'), (await press(w)).status, texts(), kept(w)]).toEqual([undefined, true, 409, before, 0])
    const book = await w.book()
    expect([book.seat, draw(book).includes('고친 것을 파일에 적기'), draw(book).includes('다른 칸 보기'), draw(book).includes('이 화면은 다른 폴더에서 들인 것이다')]).toEqual(['other', false, true, true])
    expect((await w.ask('POST', '/b/import')).json.detail).toContain('다음: “다른 칸 보기”')
    w.places.given = first
    w.hand(retitle)
    expect([(await w.book()).seat, (await press(w)).status, lamp(read(w.file)).description, texts()[1]]).toEqual(['same', 200, '앞 폴더의 메모', before[1]])
  })
  it('원고 폴더를 빼서 자료 폴더의 같은 id 책이 보임: 멈추고 그대로', async () => {
    const w = await world()
    await w.memo('lamp', '메모')
    const shelf = join(w.places.shelf, 'books/b/m.json')
    put(join(w.places.shelf, 'books/books.json'), [w.line('b')])
    put(shelf, { ...START, title: '샘의 책' })
    const before = readFileSync(shelf, 'utf8')
    w.places.given = null
    expect([(await w.book()).seat, (await look(w)).stop.startsWith('이 화면은 다른 폴더에서'), (await press(w)).status, readFileSync(shelf, 'utf8')]).toEqual(['other', true, 409, before])
  })
  it('표시 없는 사본: 앞의 규칙대로 멈추고, 버리고 한 번 들인 뒤에는 넓힌 적기가 된다', async () => {
    const w = await world()
    await unmark()
    await w.memo('lamp', '메모')
    expect((await look(w)).seal).toBeTruthy() // 파일이 들인 때와 같으면 앞에서도 적혔다
    w.hand(retitle)
    const text = readFileSync(w.file, 'utf8')
    const book = await w.book()
    expect([book.seat, draw(book).includes('다른 칸 보기'), draw(book).includes('살릴 값은 파일에 옮겨 적고')]).toEqual(['unknown', true, true])
    const seen = await look(w)
    expect([seen.stop.startsWith('들여온 뒤에'), (await press(w)).status, readFileSync(w.file, 'utf8')]).toEqual([true, 409, text])
    expect((await w.ask('POST', '/b/drop', { seal: seen.cells[0].seal, ids: seen.cells[0].ids })).status).toBe(200)
    expect((await w.ask('POST', '/b/import')).status).toBe(200)
    await w.memo('lamp', '다시')
    w.hand((m) => (m.title = '또 바뀜'))
    expect([(await press(w)).status, lamp(read(w.file)).description]).toEqual([200, '다시'])
  })
  it('자리의 표시를 고침보다 먼저 읽는다: 사이에 다른 자리에서 들여도 앞 자리의 고침이 넓혀지지 않는다', async () => {
    const w = await world()
    const order: string[] = []
    const seen = new Proxy(db(), { get: (t: any, k) => (k !== 'select' ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : (...a: any[]) => { const s = t.select(...a); return new Proxy(s, { get: (q: any, m) => (m === 'from' ? (table: any) => (order.push(`${getTableName(table)}${a.length ? '*' : ''}`), q.from(table)) : q[m]) }) }) })
    await previewOf(seen, w.places, { dir: join(w.top, 'home/.gliam'), own: false }, 'b', () => undefined)
    expect([order.includes('manifests*'), order.indexOf('manifests*') < order.indexOf('edits')]).toEqual([true, true])
  })
})

it('BD7 파일을 따르는 칸은 적지 않는다: 파일에서 달라진 것은 메모뿐이고, 그 칸의 DB 값은 파일의 값이 된다', async () => {
  const w = await world()
  await w.facts('lamp', 'agree', null)
  await w.memo('fog', '잠깐', '앞의 메모')
  await w.memo('sea', '적을 메모')
  w.hand((m) => ((lamp(m).checks.facts = 'hold'), (fog(m).description = '파일의 값')))
  const want = read(w.file)
  want.groups[1].posts[0].description = '적을 메모'
  const seen = await look(w)
  expect([seen.cells.map((c: any) => c.state), seen.stop]).toEqual([['file', 'file', 'write'], undefined])
  expect((await press(w)).status).toBe(200)
  const now = (await w.ask('GET', '/b/manifest')).json
  expect([read(w.file), lamp(now).checks.facts, fog(now).description, await log()]).toEqual([want, 'hold', '파일의 값', ['dropped', 'dropped', 'dropped', 'dropped', 'filed']])
})

it('부딪힌 칸이나 사라진 글이 하나라도 있으면 나머지도 적지 않는다: 지문이 없고 파일은 그대로 (BD11)', async () => {
  for (const change of [(m: any) => (lamp(m).description = '파일의 메모'), (m: any) => m.groups[0].posts.shift()]) {
    const w = await world()
    await w.memo('lamp', '화면의 메모')
    await w.memo('sea', '적을 수 있는 메모')
    w.hand(change)
    const text = readFileSync(w.file, 'utf8')
    const seen = await look(w)
    expect([seen.cells.map((c: any) => c.state === 'write'), seen.seal, (await press(w)).status, readFileSync(w.file, 'utf8'), kept(w)]).toEqual([[false, true], undefined, 409, text, 0])
    // 버튼만으로 끝난다: 부딪힌 것을 버리면 나머지가 적힌다
    expect((await w.ask('POST', '/b/drop', { seal: seen.cells[0].seal, ids: seen.cells[0].ids })).json.preview.seal).toBeTruthy()
    expect([(await press(w)).status, draw(await w.book())]).toEqual([200, ''])
    await db().execute(sql`truncate writer.books cascade`)
  }
})

it('BD14 고친 차례는 시각이 아니라 번호다: 시계가 뒤로 가 나중 고침의 때가 앞서도 마지막 값을 잃지 않는다', async () => {
  for (const change of [() => undefined, retitle]) {
    const w = await world()
    await w.memo('fog', '나', '다')
    await db().execute(sql`update writer.edits set at = at - interval '1 minute' where id = (select max(id) from writer.edits)`)
    w.hand(change)
    const [seen, book, edits] = [await look(w), await w.book(), (await w.ask('GET', '/b/edits')).json]
    expect([book.differs, draw(book).includes('화면에서 고친 1칸'), seen.cells.map((c: any) => [c.state, c.now, c.next])]).toEqual([1, true, [['write', '앞의 메모', '다']]])
    expect([edits.map((e: any) => e.after), editRows([{ book, edits }]).map((r) => r.id)]).toEqual([['다', '나'], [edits[0].id]])
    const r = await w.ask('POST', '/b/import')
    expect([r.status, r.json.why, fog((await w.ask('GET', '/b/manifest')).json).description]).toEqual([409, 'edits', '다'])
    expect([(await press(w)).status, fog(read(w.file)).description, fog((await w.ask('GET', '/b/manifest')).json).description, await log()]).toEqual([200, '다', '다', ['filed', 'filed']])
    await db().execute(sql`truncate writer.books cascade`)
  }
})

describe('BD8 비교 둘을 나눈다', () => {
  it('고친 칸의 DB 값만 몰래 바뀌고 파일의 다른 곳도 바뀜: 멈추고 파일 그대로', async () => {
    const w = await world()
    await w.memo('lamp', '적을 메모')
    await db().execute(sql`update writer.posts set description = '몰래' where key = 'lamp'`)
    w.hand(retitle)
    const text = readFileSync(w.file, 'utf8')
    const seen = await look(w)
    expect([seen.seal, seen.stop.startsWith('화면의 값이 고친 기록과 달라'), (await press(w)).status, readFileSync(w.file, 'utf8')]).toEqual([undefined, true, 409, text])
  })
  it('파일을 따르는 칸의 DB 값만 다르면 막지 않는다: 버릴 버튼이 없는 칸이고, 들이면 파일의 값이 된다', async () => {
    const w = await world()
    await w.memo('fog', '잠깐', '앞의 메모')
    await w.memo('lamp', '적을 메모')
    await db().execute(sql`update writer.posts set description = '몰래' where key = 'fog'`)
    w.hand((m) => (fog(m).description = '파일의 값'))
    expect([(await press(w)).status, fog((await w.ask('GET', '/b/manifest')).json).description, draw(await w.book())]).toEqual([200, '파일의 값', ''])
  })
  it('파일이 들인 때와 같은데 DB의 다른 칸이 다르면 자리가 같아도 멈춘다', async () => {
    const w = await world()
    await w.memo('lamp', '적을 메모')
    await db().execute(sql`update writer.posts set title = '몰래' where key = 'fog'`)
    const seen = await look(w)
    expect([(await w.book()).seat, seen.seal, seen.stop.startsWith('고친 칸 말고도')]).toEqual(['same', undefined, true])
  })
})

it('BD9 같은 key의 글이 달라졌으면 그 칸에 보인다: 제목 · 원고 파일 · 글 번호, 묶음은 제목. 멈추지 않는다', async () => {
  const w = await world()
  await w.memo('lamp', '메모')
  await w.facts('sea', 'agree')
  await w.ask('PATCH', '/b/groups/two', { include: true })
  const changed = async () => { const p = await look(w); expect(p.seal).toBeTruthy(); return p.cells.map((c: any) => c.changed) }
  expect(await changed()).toEqual([undefined, undefined, undefined])
  w.hand((m) => { const [a, b] = [lamp(m), m.groups[1].posts[0]]; [a.key, b.key] = [b.key, a.key] })
  expect(await changed()).toEqual([[{ what: 'title', was: '등을 켜는 법', now: '바다의 소리' }], [{ what: 'title', was: '바다의 소리', now: '등을 켜는 법' }], undefined])
  put(w.file, START)
  w.hand((m) => ((lamp(m).file = '원고/2장.md'), (m.groups[1].posts[0].brunch = { no: 7 }), (m.groups[1].title = '셋')))
  expect(await changed()).toEqual([[{ what: 'file', was: null, now: '원고/2장.md' }], [{ what: 'no', was: null, now: '7' }], [{ what: 'title', was: '둘', now: '셋' }]])
})

it('BD10 파일의 다른 곳은 글의 수로만 싣는다. 빈칸만 바뀌면 모두 0, 파일이 그대로면 싣지 않는다', async () => {
  const w = await world()
  await w.memo('lamp', '메모')
  expect((await look(w)).others).toBeUndefined()
  put(w.file, JSON.stringify(START))
  expect((await look(w)).others).toEqual({ changed: false, before: 3, after: 3, added: 0, gone: 0, retitled: 0 })
  w.hand((m) => (retitle(m), (m.groups[1].posts = [{ key: 'n1', title: SECRET }, { key: 'n2' }])))
  const r = await w.ask('GET', '/b/write')
  expect([r.json.others, r.text.includes(SECRET)]).toEqual([{ changed: true, before: 3, after: 4, added: 2, gone: 1, retitled: 1 }, false])
})

it('BD11 미리 본 뒤 무엇이든 바뀌면 409와 새 미리 보기이고 파일은 그대로다', async () => {
  const ways: [string, (w: W) => unknown][] = [
    ['파일의 다른 곳', (w) => w.hand((m) => (m.title = '또 바뀜'))],
    ['DB의 옛 제목', () => db().execute(sql`update writer.posts set title = '다른 옛 제목' where key = 'lamp'`)],
    ['DB의 다른 글이 사라짐', () => db().execute(sql`delete from writer.posts where key = 'sea'`)],
    ['자리의 표시', () => unmark()],
    ['고침', (w) => w.facts('sea', 'agree')],
  ]
  for (const [what, change] of ways) {
    const w = await world()
    await w.memo('lamp', '메모')
    // 파일이 들인 때 그대로면 자리를 몰라도 적힌다. 표시가 사라진 것은 지문만이 안다
    if (what !== '자리의 표시') w.hand((m) => ((lamp(m).title = '새 제목'), retitle(m)))
    const { seal } = await look(w)
    await change(w)
    const text = readFileSync(w.file, 'utf8')
    const r = await w.ask('POST', '/b/write', { seal })
    expect([what, !!seal, r.status, r.json.detail.startsWith('본 것과 지금이'), !!r.json.preview.seal && r.json.preview.seal !== seal, readFileSync(w.file, 'utf8') === text, kept(w)]).toEqual([what, true, 409, true, true, true, 0])
    await db().execute(sql`truncate writer.books cascade`)
  }
})

describe('BD12 적은 뒤 들이기가 멈추면 까닭을 함께 말한다', () => {
  // 바꾼 직후, 들이기가 책 목록을 읽을 때 파일을 다시 건드린다
  const after = (w: W, change: () => void) => {
    const given = w.places.given
    let done = false
    Object.defineProperty(w.places, 'given', { get: () => { if (!done && readFileSync(w.file, 'utf8').includes('적을 메모')) (done = true), change(); return given } })
  }
  it.each<[string, (w: W) => void, string]>([
    ['파일을 깨뜨림', (w) => put(w.file, '{ 틀림'), 'JSON으로 읽지 못했다'],
    ['우리 값을 지운 옛 글로 덮음', (w) => put(w.file, START), '화면에서 고친 1칸(메모)이 파일에 없어'],
    ['책 목록을 깨뜨림', (w) => put(join(dirname(w.file), '../books.json'), '{ 틀림'), '원고 폴더의 책 목록을 읽지 못했다'],
  ])('%s: 409에 적은 자리 · 직전 파일 · 까닭이 있고 DB와 고침은 그대로', async (_, change, why) => {
    const w = await world()
    await w.memo('lamp', '적을 메모')
    w.hand(retitle)
    const before = JSON.stringify((await w.ask('GET', '/b/manifest')).json)
    const { seal } = await look(w)
    after(w, () => change(w))
    const r = await w.ask('POST', '/b/write', { seal })
    expect([r.status, r.json.wrote.file.endsWith('m.json'), !!r.json.wrote.backup, r.json.detail.includes(`멈춘 까닭: `), r.json.detail.includes(why), r.text.includes('적을 메모')]).toEqual([409, true, true, true, true, false])
    // BD15: 파일에는 적었으니 바뀐 것이 없다고 하지 않는다
    expect(r.json.detail).not.toMatch(/바뀐 것은 없다|아무것도 바꾸지|들이지 않았다/)
    if (why.includes('책 목록')) put(join(dirname(w.file), '../books.json'), [w.line('b')])
    expect([JSON.stringify((await w.ask('GET', '/b/manifest')).json), await log()]).toEqual([before, [null]])
  })
  it('우리가 지은 글이 아닌 오류는 글을 싣지 않는다', async () => {
    const w = await world()
    await w.memo('lamp', '적을 메모')
    const { seal } = await look(w)
    const bad = new Proxy(db(), { get: (t: any, k) => (k === 'transaction' ? async () => { throw new Error(SECRET) } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) })
    const app = new Hono().basePath('/api')
    mountMake(app as never, bad, makeDoors({ id: 'author', pressed: () => null }), w.places, { dir: join(w.top, 'home/.gliam'), own: false })
    const r = await app.request('http://x/api/books/b/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seal }) })
    const text = await r.text()
    expect([r.status, text.includes(SECRET), text.includes('“파일에서 다시 들이기”를 누르면 이어진다')]).toEqual([409, false, true])
  })
})

it.each<[string, (w: W) => Promise<unknown>]>([
  ['6-1 되돌아옴 + 파일의 다른 곳', async (w) => (await w.facts('lamp', 'agree', null), w.hand(retitle))],
  ['6-2 되돌아옴 + 파일의 그 칸', async (w) => (await w.memo('fog', '잠깐', '앞의 메모'), w.hand((m) => (fog(m).description = '파일의 값')))],
  ['파일에는 적혔고 들이기만 남음', async (w) => (await w.memo('lamp', '메모'), w.hand((m) => (lamp(m).description = '메모')))],
])('BD13 적을 것이 없을 때 — %s: 적기로도 들이기로도 버튼 한 번에 안내 0이고, 파일도 직전 파일도 쓰지 않는다', async (_, make) => {
  for (const path of ['/b/write', '/b/import']) {
    const w = await world()
    await make(w)
    const was = [readFileSync(w.file, 'utf8'), statSync(w.file).mtimeMs, statSync(w.file).ino]
    const r = path === '/b/write' ? await press(w) : await w.ask('POST', path)
    expect([path, r.status, path === '/b/write' ? r.json.file : null, draw(await w.book()), (await w.book()).pendingEdits]).toEqual([path, 200, null, '', 0])
    expect([[readFileSync(w.file, 'utf8'), statSync(w.file).mtimeMs, statSync(w.file).ino], kept(w)]).toEqual([was, 0])
    await db().execute(sql`truncate writer.books cascade`)
  }
})
