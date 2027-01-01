// 상황의 홈에 서는 페르소나의 자료 (이슈 #196 걸음 4-2, docs/spec/spec-situations.md 5-4절, docs/security/security-situations.md SI17 ~ SI19).
// 저장은 실제 길(mountHome · mountPages)을 임시 폴더에 붙여 부르고, 화면은 실제 홈(SchemaPage)이다. 상황 · 책 · 식단은 모두 지어낸 것이다. 사용자의 폴더 · DB에는 닿지 않는다
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountHome } from '../../core-api/src/home/route.ts'
import { REAL_IO } from '../../core-api/src/home/store.ts'
import { mountPages } from '../../core-api/src/pages.ts'
import { DRAW_REASONS, situationDrawsOf } from '../../core-api/src/situation-store.ts'
import { situationStatesOf } from '../../core-api/src/situations.ts'
import type { HomeCard, HomeView } from '../../../schemas/home-cards.ts'
import { CLOSED_TABLES } from '../../../packages/db/src/home-bind.ts'
import { has as carried } from './assembly/parts-out'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>, timeout?: number) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const OPEN = 's-aaaaaa'
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: `http://127.0.0.1:43999/cns/${OPEN}`, pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
G.matchMedia = dom.window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as Any
const { createElement: h } = await import('../node_modules/react/index.js') as Any
const { createMemoryRouter, RouterProvider } = await import('react-router') as Any
const { act, cleanup, fireEvent, render, waitFor } = await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js') as Any
const { SchemaPage } = await import('../src/pages/schema-page') as Any
const { PERSONAS } = await import('../src/app/personas') as Any
const { SituationLens } = await import('../src/app/situation') as Any
const { SituationsProvider } = await import('../src/entities/situation') as Any
const { MockProvider } = await import('@madeleine/foundry/lib') as Any
const { PersonaListProvider, PersonaPrefsProvider } = await import('@madeleine/foundry/persona') as Any
const { adapterNative, LigandAdapterProvider } = await import('@madeleine/ligand') as Any
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture') as Any
const { coverHrefs } = await import('@madeleine/foundry/capture-view') as Any
const { kindChoices, startSource } = await import('../src/widgets/persona-home/model/decl') as Any

const ROOT = new URL('../../..', import.meta.url).pathname
const ORIGIN = 'http://127.0.0.1:43999'
const MARK = '표식이름'
const BOOK = '지어낸 책 하나'
const ITEM = '지어낸 장볼 것'

let root = ''
let dir = ''
let sit = ''
let app: Any
let io: Any
let asked: string[] = []
const cardFile = () => join(dir, `${OPEN}.json`)
const sitFile = () => join(sit, `${OPEN}.json`)
const file = () => JSON.parse(readFileSync(cardFile(), 'utf8'))
const situationNow = () => JSON.parse(readFileSync(sitFile(), 'utf8'))
const write = (...cards: object[]) => writeFileSync(cardFile(), JSON.stringify({ persona: OPEN, cards }))
const situation = (over: object = {}) => writeFileSync(sitFile(), JSON.stringify({ $schema: '../x.json', id: OPEN, kind: 'situation', label: MARK, draws: ['ceo'], note: '사람이 적은 글', ...over }))
const books = (id = 'books-x', source: object = {}) => ({ id, title: '쓰는 책', source: { kind: 'table', of: 'writer', table: 'writer.books', row: { text: 'title', meta: ['status'] }, ...source } })
const shopping = (source: object = {}) => ({ id: 'shop-x', title: '살 것', source: { kind: 'table', of: 'parent', table: 'parent.shopping', row: { text: 'item' }, ...source } })
const post = async (action: string, body: object = {}) => {
  const r = await app.request(`/api/home/${OPEN}/${action}`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: r.status as number, body: (await r.json()) as Any }
}
const save = async (...ops: object[]) => post('save', { seen: (await post('read')).body.seen, ops })
const answer = async (action: string, id: string) => post(action, { seen: (await post('read')).body.seen, id })
const pagesOf = async (id = OPEN) => (await (await app.request(`/api/pages?persona=${id}`)).json()) as { homes: HomeView[]; drawable?: Any[] }
const card = async (id: string): Promise<HomeCard> => (await pagesOf()).homes[0].sections.find((s) => s.id === id)!

const FAKE: Record<string, unknown> = {
  '/api/situations': { situations: [{ id: OPEN, label: MARK, badge: '표', seen: '0'.repeat(64), held: { links: 0, keywords: 0 } }], problems: [] },
  '/api/books': { root: '~/x', source: 'x', books: [{ id: 'made-up', title: BOOK, status: 'writing', version: '1', path: 'x', hasDashboard: false, hasManifest: false, importedAt: null, fresh: null, pendingEdits: 0 }] },
  '/api/data/parent.shopping': [{ id: 1, item: ITEM, qty: '둘', boughtOn: null }],
}
const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'situation-draws-'))
  dir = join(root, 'home')
  sit = join(root, 'sit')
  for (const d of [dir, sit]) mkdirSync(d, { mode: 0o700 })
  situation()
  io = { ...REAL_IO }
  const draws = situationDrawsOf(() => sit, () => true)
  app = new Hono().basePath('/api')
  mountPages(app, () => dir, undefined, undefined, draws)
  mountHome(app, { placeOf: () => ({ dir, own: false }), origins: new Set([ORIGIN]), readLinks: async () => [], situations: situationStatesOf(() => sit), draws, io, log: () => {} })
  asked = []
  G.fetch = async (url: string, init: Any = {}) => {
    const { pathname } = new URL(url, ORIGIN)
    asked.push(decodeURIComponent(pathname))
    if (pathname.startsWith('/api/home/') || pathname === '/api/pages') return app.request(`${ORIGIN}${url}`, { method: init.method, body: init.body, headers: { ...init.headers, 'sec-fetch-site': 'same-origin', origin: ORIGIN } })
    return json(FAKE[decodeURIComponent(pathname)] ?? [])
  }
  G.ResizeObserver = G.window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1052 })
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  Object.assign(Element.prototype, { getAnimations: () => [], scrollIntoView() {}, showPopover() {}, hidePopover() {} })
  G.window.localStorage.clear()
  G.window.sessionStorage.clear()
  G.window.dispatchEvent(new G.window.Event('focus'))
})
afterEach(() => {
  cleanup()
  rmSync(root, { recursive: true, force: true })
})

describe('of가 받는 것 (SI17)', () => {
  const why = async (one: object) => {
    write(one)
    const { sections } = (await pagesOf()).homes[0]
    expect(sections.slice(1).map((s) => [s.id, !!s.problems])).toEqual([['document', false], ['links', false], ['keywords', false]]) // 그 카드만
    return sections[0].problems?.join(' / ') ?? ''
  }
  it('끌어오는 페르소나의 표만. 칸 · 화면은 그 페르소나의 홈과 같은 검사를 지난다', async () => {
    situation({ draws: ['ceo', 'writer', 'parent'] })
    expect(await why(books())).toBe('')
    expect(await why(shopping())).toBe('')
    expect(await why(books('x', { row: { text: 'body' } }))).toContain('writer.books에 없는 칸')
    expect(await why({ ...shopping(), activity: '/links' })).toContain('parent.shopping을 그리는 화면이 아니다')
    expect(await why(books('x', { of: 'parent' }))).toContain('이을 수 있는 자료가 아니다')
    expect(await why(books('x', { of: undefined }))).toContain('이을 수 있는 자료가 아니다')
  })
  it('책장의 표 portal.library는 작가의 자료로 돌아서도 카드가 되지 않는다', async () => {
    situation({ draws: ['ceo', 'writer', 'parent'] })
    for (const of of ['writer', 'parent', 'ceo', undefined]) expect([of, await why({ id: 'x', title: 'X', source: { kind: 'table', of, table: 'portal.library', row: { text: 'title' } } })]).toEqual([of, expect2('이을 수 있는 자료가 아니다')])
    expect((await pagesOf()).drawable!.some((p) => p.source.table === 'portal.library')).toBe(false)
  })
  it('표가 아닌 카드 · 링크 · 키워드 · 닫힌 자료 · 없는 페르소나는 거절. 까닭에 상황의 이름과 id가 없다', async () => {
    situation({ draws: ['ceo', 'writer', 'parent'] })
    for (const of of ['ceo', 'writer', 'parent']) {
      for (const table of ['issue-turns', 'issue-turns-company', 'local-services']) expect([of, table, await why({ id: 'x', title: 'X', empty: '-', source: { kind: 'file', ref: '-', of, table } })]).toEqual([of, table, expect2('표를 읽는 카드')])
      for (const table of ['portal.links', 'portal.keywords']) expect([of, table, await why({ id: 'x', title: 'X', source: { kind: 'table', of, table, show: 'count' } })]).toEqual([of, table, expect2('링크와 키워드에는 쓰지 않는다')])
      for (const table of CLOSED_TABLES) expect([of, table, await why({ id: 'x', title: 'X', source: { kind: 'table', of, table, show: 'count' } })]).toEqual([of, table, expect2('닫힌 자료')])
    }
    for (const source of [{ kind: 'shortcut', to: '/links' }, { kind: 'document', doc: 'made-up' }, { kind: 'heading' }]) expect(await why({ id: 'x', title: 'X', source: { ...source, of: 'writer' } })).toContain('표를 읽는 카드')
    for (const of of ['nobody', OPEN, 'constructor', '', 3]) expect([of, (await why(books('x', { of }))).length > 0]).toEqual([of, true])
    write(books('x', { of: 'trader' }), { id: 'y', title: 'Y', empty: '-', source: { kind: 'file', ref: '-', of: 'ceo', table: 'local-services' } })
    const said = JSON.stringify((await pagesOf()).homes[0].sections.map((s) => s.problems))
    expect([MARK, OPEN].filter((w) => said.includes(w))).toEqual([])
  })
  it('페르소나의 홈에 적힌 of는 틀린 카드다', async () => {
    for (const [persona, one] of [['ceo', books()], ['writer', books()]] as const) {
      writeFileSync(join(dir, `${persona}.json`), JSON.stringify({ persona, cards: [one] }))
      const c = (await pagesOf(persona)).homes[0].sections.find((s) => s.id === 'books-x')!
      expect(c.problems).toEqual([expect2('상황의 홈에서만 쓴다')])
    }
    expect((await pagesOf('writer')).drawable).toBe(undefined)
  })
  it('draws 밖이면 그 카드만 까닭이다', async () => {
    expect(await why(books())).toBe('source.of: 이 상황이 끌어오지 않는 페르소나의 자료다')
  })
})
// 글의 한 토막만 견준다
function expect2(part: string) {
  return (expect as Any).stringContaining(part)
}

describe('화면 밖에서 놓인 것 (SI18)', () => {
  it('두 파일을 함께 고쳐도 기다린다. 자리와 까닭만 그리고, 받아들이면 보이고 되돌리면 지워진다', async () => {
    situation({ draws: ['ceo', 'writer'] })
    write(books())
    const waits = await card('books-x')
    expect([waits.check?.state, waits.source, waits.activity, waits.pending?.source.of]).toEqual(['waiting', { kind: 'file', ref: '내 카드 파일' }, undefined, 'writer'])
    expect(waits.problems).toBe(undefined)
    expect((await save({ op: 'card-save', card: books() })).status).toBe(409) // 고치기로 넘어가지 못한다
    expect((await answer('accept', 'books-x')).status).toBe(200)
    const now = await card('books-x')
    expect([now.check, now.source.table, now.activity]).toEqual([undefined, 'writer.books', '/books'])
    write(books(), books('again'))
    expect([(await card('books-x')).check, (await card('again')).check?.state]).toEqual([undefined, 'waiting']) // 하나씩
    expect((await answer('revert', 'again')).status).toBe(200)
    expect(file().cards.map((c: Any) => c.id)).toEqual(['books-x'])
  })
  it('있던 카드에 of가 생기거나 바뀐 것도 기다린다. 기본 카드의 자리도 같다', async () => {
    situation({ draws: ['ceo', 'writer', 'parent'] })
    await save({ op: 'card-add', card: books() })
    write({ ...shopping(), id: 'books-x' })
    expect([(await card('books-x')).check?.state, (await card('books-x')).source.table]).toEqual(['waiting', 'writer.books'])
    write({ ...books(), id: 'links' })
    expect([(await card('links')).check?.state, (await card('links')).source.table]).toEqual(['waiting', 'portal.links'])
  })
  it('draws 밖의 of는 받아들일 수도 없다', async () => {
    write(books())
    expect((await answer('accept', 'books-x')).status).toBe(409)
    expect(situationNow().draws).toEqual(['ceo'])
  })
})

describe('draws는 놓은 만큼만 는다 (SI19)', () => {
  it('화면에서 놓으면 그 페르소나가 더해지고 바로 보인다. 상황 파일의 다른 칸은 그대로다', async () => {
    const before = situationNow()
    expect((await save({ op: 'card-add', card: books() })).status).toBe(200)
    expect(situationNow()).toEqual({ ...before, draws: ['ceo', 'writer'] })
    expect(statSync(sitFile()).mode & 0o777).toBe(0o600)
    const c = await card('books-x')
    expect([c.check, c.problems, c.activity]).toEqual([undefined, undefined, '/books'])
    const print = readFileSync(sitFile(), 'utf8')
    expect((await save({ op: 'card-save', card: { ...books(), title: '다른 이름' } })).status).toBe(200)
    expect(readFileSync(sitFile(), 'utf8')).toBe(print) // 이미 있으면 쓰지 않는다
  })
  it('배치만 옮긴 저장 · 다른 카드를 고친 저장은 파일에 숨은 of를 받아들이지 않는다', async () => {
    write(books())
    expect((await save({ op: 'layout', boxes: { links: [6, 0, 5, 4] } })).status).toBe(200)
    expect((await save({ op: 'card-add', card: { id: 'y', title: 'Y', source: { kind: 'table', table: 'portal.links', show: 'count' } } })).status).toBe(200)
    expect((await save({ op: 'hide', id: 'books-x' }, { op: 'card-add', card: shopping() })).status).toBe(200)
    expect(situationNow().draws).toEqual(['ceo', 'parent'])
    await save({ op: 'show', id: 'books-x' })
    expect((await card('books-x')).problems).toEqual(['source.of: 이 상황이 끌어오지 않는 페르소나의 자료다'])
  })
  it('같은 페르소나의 숨은 카드가 있어도, 놓은 것만 보이고 숨은 것은 기다린다', async () => {
    write(books('hidden-x'))
    expect((await save({ op: 'card-add', card: books() })).status).toBe(200)
    expect([(await card('books-x')).check, (await card('hidden-x')).check?.state]).toEqual([undefined, 'waiting'])
  })
  it('틀린 카드 · 같은 저장에서 지운 카드는 draws를 늘리지 않는다', async () => {
    expect((await save({ op: 'card-add', card: books('x', { row: { text: 'body' } }) })).status).toBe(400)
    expect((await save({ op: 'card-add', card: { id: 'x', title: 'X', source: { kind: 'table', of: 'parent', table: 'portal.links', show: 'count' } } })).status).toBe(400)
    expect((await save({ op: 'card-add', card: books('x', { of: 'nobody' }) })).status).toBe(400)
    expect((await save({ op: 'card-add', card: books() }, { op: 'card-remove', id: 'books-x' })).status).toBe(200)
    expect(situationNow().draws).toEqual(['ceo'])
  })
  it('상황 파일이 그사이 바뀌면 409이고 두 파일 다 그대로다', async () => {
    write()
    const cards = readFileSync(cardFile(), 'utf8')
    let theirs = ''
    io.beforeSwap = (at: string) => {
      if (at !== sitFile()) return
      situation({ note: '그사이 남이 고친 글' })
      theirs = readFileSync(sitFile(), 'utf8')
    }
    const r = await save({ op: 'card-add', card: books() })
    expect([r.status, r.body.detail]).toEqual([409, DRAW_REASONS.changed])
    expect([readFileSync(sitFile(), 'utf8') === theirs, theirs.length > 0, readFileSync(cardFile(), 'utf8')]).toEqual([true, true, cards])
  })
  it('본문을 읽는 사이에 바뀐 것도 409다', async () => {
    const seen = (await post('read')).body.seen
    const body = new ReadableStream({ start(c) { situation({ draws: ['parent'] }); c.enqueue(new TextEncoder().encode(JSON.stringify({ seen, ops: [{ op: 'card-add', card: books() }] }))); c.close() } }, { highWaterMark: 0 })
    let read = 0
    const real = situationDrawsOf(() => sit, () => true)
    const other = new Hono().basePath('/api')
    mountHome(other as Any, { placeOf: () => ({ dir, own: false }), origins: new Set([ORIGIN]), readLinks: async () => [], situations: situationStatesOf(() => sit), draws: { ...real, read: (id) => (read++ ? real.read(id) : { draws: ['ceo'], seen: 'f'.repeat(64) }) }, log: () => {} })
    const r = await other.request(`/api/home/${OPEN}/save`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: ORIGIN, 'content-type': 'application/json' }, body, duplex: 'half' } as Any)
    expect([r.status, existsSync(cardFile()), situationNow().draws]).toEqual([409, false, ['parent']])
  })
  it('상황 파일을 먼저 쓰고 카드 파일은 그다음이다. 카드에서 끊겨도 보이는 것은 늘지 않는다', async () => {
    write()
    const cards = readFileSync(cardFile(), 'utf8')
    const order: string[] = []
    io.rename = (from: string, to: string) => {
      order.push(to === sitFile() ? '상황' : '카드')
      if (to === cardFile()) throw new Error('끊김')
      renameSync(from, to)
    }
    expect((await save({ op: 'card-add', card: books() })).status).toBe(409)
    expect([order, situationNow().draws, readFileSync(cardFile(), 'utf8')]).toEqual([['상황', '카드'], ['ceo', 'writer'], cards])
  })
  it('쓸 수 없는 자리면 아무것도 쓰지 않는다: 닫힌 사이트 · 남이 고칠 수 있는 폴더 · 링크', async () => {
    const add = (writable = true) => situationDrawsOf(() => sit, () => writable).add(OPEN, situationDrawsOf(() => sit, () => true).read(OPEN)?.seen ?? '', ['writer'])
    expect(add(false)).toBe(DRAW_REASONS.closed)
    chmodSync(sit, 0o777)
    expect(add()).toBe(DRAW_REASONS.dir)
    chmodSync(sit, 0o700)
    renameSync(sitFile(), join(root, 'real.json'))
    symlinkSync(join(root, 'real.json'), sitFile())
    expect(add()).toBe(DRAW_REASONS.changed)
    expect(situationDrawsOf(() => sit, () => true).read('../home/x')).toBe(null)
    expect(JSON.parse(readFileSync(join(root, 'real.json'), 'utf8')).draws).toEqual(['ceo'])
  })
  it('되돌리면 카드만 돌아간다. 목록의 페르소나는 남고, 보이는 것은 늘지 않는다', async () => {
    const seen = (await save({ op: 'card-add', card: books() })).body.seen
    expect((await post('undo', { seen })).status).toBe(200)
    expect([file(), situationNow().draws, (await pagesOf()).homes[0].sections.some((s) => s.source.of)]).toEqual([{ persona: OPEN }, ['ceo', 'writer'], false])
  })
})

const PARENT = () => asked.filter((p) => p.includes('parent.') || p.includes('portal.members') || p.includes('portal.foods'))
const WRITER = () => asked.filter((p) => p.startsWith('/api/books'))
async function open() {
  const router = createMemoryRouter([{ path: '*', element: h(SituationLens, null, h(SchemaPage, { persona: OPEN, route: '', fallback: null })) }], { initialEntries: [`/cns/${OPEN}`] })
  coverHrefs(router)
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(RouterProvider, { router }) })
  const ui = render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree)))))
  const $ = (s: string) => ui.container.querySelector(s) as Any
  const has = (s: string) => waitFor(() => expect([s, !!$(s)]).toEqual([s, true]))
  const click = async (s: string) => { await has(s); await act(async () => void fireEvent.click($(s))) }
  await has('[data-card="links"]')
  return { $, ui, has, click, text: () => ui.container.textContent as string, html: () => ui.container.innerHTML as string }
}

// 작가의 책을 놓아 보는 시험은 그 묶음이 실린 판에서만 (scripts/without.mjs)
describe('화면', () => {
  it.runIf(carried('writer'))('부모의 자료는 고르기 전에 창 · 미리 보기 · 요청 어디에도 없고, 고른 뒤에만 읽는다', async () => {
    const t = await open()
    await t.click('[data-begin]')
    await t.click('[data-add]')
    const groups = [...t.ui.container.querySelectorAll('dialog [role=group][aria-label]')].map((g: Any) => g.getAttribute('aria-label'))
    expect(groups.slice(0, 2)).toEqual(['담을 수 있는 자료', '페르소나의 자료'])
    await t.click('dialog input[value="portal.keywords"]')
    expect([PARENT(), WRITER(), t.text().includes(ITEM), t.text().includes(BOOK)]).toEqual([[], [], false, false])
    await t.click('dialog input[value="writer:writer.books"]')
    await waitFor(() => expect(t.$('dialog [data-preview]').textContent).toContain(BOOK))
    expect([PARENT(), t.$('dialog').textContent.includes('상황에 담는 자료가 아니라 전부 보인다'), !!t.$('dialog input[name$="-see"]')]).toEqual([[], true, false])
    await t.click('dialog input[value="parent:parent.shopping"]')
    await waitFor(() => expect(t.$('dialog [data-preview]').textContent).toContain(ITEM))
    expect(PARENT()).toEqual(['/api/data/parent.shopping'])
  })
  it.runIf(carried('writer'))('책 목록 카드를 놓고 끝내면 홈에 서고, 누르면 작가의 책 화면으로 간다', async () => {
    const t = await open()
    await t.click('[data-begin]')
    await t.click('[data-add]')
    await t.click('dialog input[value="writer:writer.books"]')
    await act(async () => void fireEvent.submit(t.$('dialog form')))
    await t.click('[data-finish]')
    await t.has('[data-begin]')
    const { id, source } = file().cards[0]
    expect([source.of, source.table, source.filter, situationNow().draws]).toEqual(['writer', 'writer.books', undefined, ['ceo', 'writer']])
    await waitFor(() => expect(t.$(`[data-card="${id}"]`).textContent).toContain(BOOK))
    expect([t.$(`[data-card="${id}"] a.home-card__head`).getAttribute('href'), t.$('[data-check-bar]'), PARENT()]).toEqual(['/gliam/writer/books', null, []])
  })
  it.runIf(carried('writer'))('기다리는 카드는 까닭만 보이고 자료를 묻지 않는다. 받아들이면 읽는다', async () => {
    situation({ draws: ['ceo', 'writer'] })
    write(books())
    const t = await open()
    await waitFor(() => expect(t.$('[data-card="books-x"]').textContent).toContain('작가의 자료를 읽는 새 카드다'))
    await t.click('[data-check="books-x"]')
    expect([t.$('dialog[open]').textContent.includes('작가의 자료를 읽는다'), [...t.ui.container.querySelectorAll('dialog[open] [data-answer]')].map((b: Any) => b.textContent)]).toEqual([true, ['받아들이기', '카드 지우기']])
    expect(WRITER()).toEqual([])
    await t.click('[data-answer="accept"]')
    await waitFor(() => expect(t.$('[data-card="books-x"]').textContent).toContain(BOOK))
    expect(WRITER().length > 0).toBe(true)
  })
  it('of로 적은 서비스 · 이슈 카드와 draws 밖의 카드는 요청이 없다', async () => {
    write({ id: 'a', title: 'A', empty: '-', source: { kind: 'file', ref: '-', of: 'ceo', table: 'local-services' } }, { id: 'b', title: 'B', empty: '-', source: { kind: 'file', ref: '-', of: 'ceo', table: 'issue-turns' } }, { id: 'c', title: 'C', empty: '-', source: { kind: 'file', ref: '-', of: 'ceo', table: 'issue-turns-company' } }, books('d'), shopping())
    const t = await open()
    await waitFor(() => expect(asked).toContain('/api/data/portal.links'))
    expect(t.ui.container.querySelectorAll('[data-problems]').length).toBe(5)
    expect(asked.filter((p) => !['/api/pages', '/api/situations', '/api/portal/personas', '/api/data/portal.links', '/api/data/portal.keywords', '/api/data/portal.keyword_links', `/api/documents/${OPEN}`].includes(p))).toEqual([])
  })
  it.runIf(carried('writer'))('갈무리 보기에서 페르소나 자료의 글 · 카드의 이름 · 상황의 이름과 id가 문서에 0번이다 (SI9)', async () => {
    situation({ draws: ['ceo', 'writer', 'parent'] })
    await save({ op: 'card-add', card: { ...books(), title: `${MARK} 책` } }, { op: 'card-add', card: { ...shopping(), title: `${MARK} 살 것` } })
    const real = await open()
    await waitFor(() => expect([BOOK, ITEM, MARK].map((w) => real.text().includes(w))).toEqual([true, true, true]))
    // 켜는 순간에도, 켠 채로 새로 열어도
    G.window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    await act(async () => void G.window.dispatchEvent(new G.window.Event('focus')))
    expect([BOOK, ITEM, MARK, OPEN].filter((w) => real.html().includes(w))).toEqual([])
    cleanup()
    const t = await open()
    await waitFor(() => expect(t.ui.container.querySelectorAll('[data-card="books-x"] li, [data-card="shop-x"] li').length).toBe(2))
    expect([BOOK, ITEM, MARK, OPEN].filter((w) => t.html().includes(w))).toEqual([])
  })
})

describe('창의 목록 (순수 함수)', () => {
  it.runIf(carried('writer'))('페르소나의 홈에서는 전과 같고, 상황에서는 묶음이 하나 는다. 링크 · 키워드 · 책장은 페르소나의 자료에 없다', async () => {
    const { drawable } = await pagesOf()
    const lenders = PERSONAS.map(({ id, label }: Any) => ({ id, label }))
    expect(kindChoices('parent', drawable).map((g: Any) => g.name)).toEqual(['자료', '열기', '나누기'])
    const groups = kindChoices(OPEN, drawable, lenders)
    expect(groups.map((g: Any) => g.name)).toEqual(['담을 수 있는 자료', '페르소나의 자료', '열기', '나누기'])
    const keys = groups[1].items.map((k: Any) => k.key)
    expect(keys.slice(0, 3)).toEqual(['writer:writer.books', 'writer:writer.edits', 'writer:writer.posts'])
    expect(keys.filter((k: string) => /portal\.(links|keywords|library)|settings/.test(k))).toEqual([])
    expect(startSource('writer.books', true, 'writer')).toEqual({ kind: 'table', of: 'writer', table: 'writer.books', row: { text: 'title', meta: ['status'] } })
  })
})

describe('pnpm schema:check', () => {
  const go = (env: object) => {
    const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts')], { env: { PATH: process.env.PATH, HOME: root, USERPROFILE: root, CLAUDECODE: '1', MADELEINE_HOME_DIR: dir, ...env }, encoding: 'utf8' })
    return [r.status, r.stdout + r.stderr] as [number, string]
  }
  it('상황 폴더를 주면 draws와 견주고, 안 주면 견주지 않는다. 기다리는 카드를 말한다', () => {
    write(books())
    const [none, quiet] = go({})
    expect([none, quiet.includes('끌어오지 않는'), quiet.includes('페르소나의 자료를 읽는 새 카드')]).toEqual([0, false, true])
    const [code, out] = go({ MADELEINE_SITUATIONS_DIR: sit })
    expect([code, out.includes('카드 "books-x" › source.of: 이 상황이 끌어오지 않는 페르소나의 자료다'), out.includes(MARK)]).toEqual([1, true, false])
    situation({ draws: ['writer'] })
    expect(go({ MADELEINE_SITUATIONS_DIR: sit })[0]).toBe(0)
  }, 30_000)
})
