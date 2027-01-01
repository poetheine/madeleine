// 켜 둔 홈이 새 카드를 스스로 보인다 — 화면 (이슈 #234 걸음 2 ~ 4, docs/spec/spec-home-live.md 5절, docs/security/security-home-live.md HL6 ~ HL8 · HL10 ~ HL13 · HL15).
// 화면은 실제 홈(SchemaPage)이고 답은 실제 길(mountHome · mountPages)을 임시 폴더에 붙여 받는다. 알림만 가짜 EventSource가 보낸다 — 서버 쪽은 home-live.test.ts.
// 상황 · 카드는 모두 지어낸 것이다. 사용자의 폴더 · DB에는 닿지 않는다. 밀리는 크기 · 굴림은 jsdom이 모른다 — 브라우저로 따로 본다
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountHome } from '../../core-api/src/home/route.ts'
import { mountPages } from '../../core-api/src/pages.ts'
import { situationDrawsOf } from '../../core-api/src/situation-store.ts'
import { situationStatesOf } from '../../core-api/src/situations.ts'
import { judge } from '../../../packages/db/src/home-confirm.ts'
import { CONFIRMED_DIR } from '../../../packages/db/src/home-file.ts'
import type { HomeView } from '../../../schemas/home-cards.ts'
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
G.__MADELEINE_SITE__ = 'author' // 문서 카드는 쓰는 사이트에서만 묻는다
G.IS_REACT_ACT_ENVIRONMENT = true
G.CustomEvent = dom.window.CustomEvent // node에도 같은 이름이 있어 위에서 빌리지 않는다
G.matchMedia = dom.window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as Any

// 가짜 흐름. 채널을 없애 탭마다 바로 붙게 한다
G.BroadcastChannel = undefined
let streams: Stream[] = []
class Stream {
  static CLOSED = 2
  readyState = 1
  onerror = null
  on: Record<string, (e: { data?: string }) => void> = {}
  constructor(public url: string) {
    streams.push(this)
  }
  addEventListener(name: string, fn: (e: { data?: string }) => void) {
    this.on[name] = fn
  }
  close() {
    this.readyState = 2
  }
}
G.EventSource = Stream

const { createElement: h } = await import('../node_modules/react/index.js') as Any
const { createMemoryRouter, RouterProvider } = await import('react-router') as Any
const { act, cleanup, fireEvent, render, waitFor } = await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js') as Any
const { SchemaPage } = await import('../src/pages/schema-page') as Any
const { PERSONAS } = await import('../src/app/personas') as Any
const { DocumentCard } = await import('../src/widgets/persona-home/ui/DocumentCard') as Any
const { HomePiecesProvider } = await import('../src/widgets/persona-home') as Any
const { SituationLens } = await import('../src/app/situation') as Any
const { SituationsProvider } = await import('../src/entities/situation') as Any
const { MockProvider } = await import('@madeleine/foundry/lib') as Any
const { PersonaListProvider, PersonaPrefsProvider } = await import('@madeleine/foundry/persona') as Any
const { adapterNative, LigandAdapterProvider } = await import('@madeleine/ligand') as Any
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture') as Any
const { coverHrefs } = await import('@madeleine/foundry/capture-view') as Any

const ORIGIN = 'http://127.0.0.1:43999'
const PIECES = { cards: [{ shape: 'document', Card: DocumentCard }], hops: {}, screens: [] } // 문서를 실제로 묻는 카드
const MARK = '표식이름'
let root = ''
let dir = ''
let sit = ''
let app: Any
let asked: string[] = [] // "GET /api/pages"
let dataAnswer: ((path: string) => Any) | null = null // 표의 답 (없으면 빈 목록)
let links: Any[] = [] // 바로가기가 가리키는 링크
let dbDown = false
let pagesAnswer: ((real: () => Promise<Response>) => Promise<Response>) | null = null // 홈의 답에 끼어드는 자리
const cardFile = () => join(dir, `${OPEN}.json`)
const write = (cards: object[], more: object = {}) => writeFileSync(cardFile(), JSON.stringify({ persona: OPEN, cards, ...more }))
const situation = (over: object = {}) => writeFileSync(join(sit, `${OPEN}.json`), JSON.stringify({ id: OPEN, kind: 'situation', label: '상황 이름', draws: ['parent'], ...over }))
const go = (id: string, title = MARK, over: object = {}) => ({ id, title, source: { kind: 'shortcut', to: '/links' }, ...over })
const words = (id: string, title: string, source: object = {}) => ({ id, title, source: { kind: 'table', table: 'portal.keywords', row: { text: 'term' }, ...source } })
const NARROW = { filter: [{ field: 'note', is: 'empty' }] }
const shopping = { id: 'shop-x', title: '살 것', source: { kind: 'table', of: 'parent', table: 'parent.shopping', row: { text: 'item' } } }
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const post = async (action: string, body: object = {}) => {
  const r = await app.request(`/api/home/${OPEN}/${action}`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: r.status as number, body: (await r.json()) as Any }
}
// 화면에서 놓은 것처럼 (확인 사본까지)
const placed = async (card: object) => expect((await post('save', { seen: (await post('read')).body.seen, ops: [{ op: 'card-add', card }] })).status).toBe(200)
const pages = async (id = OPEN) => (await app.request(`/api/pages?persona=${id}`)).text() as Promise<string>
const view = async () => JSON.parse(await pages()).homes[0] as HomeView
const copies = () => (existsSync(join(dir, CONFIRMED_DIR)) ? readdirSync(join(dir, CONFIRMED_DIR)).sort().map((n) => [n, readFileSync(join(dir, CONFIRMED_DIR, n), 'utf8')]) : [])

const reads = () => asked.filter((a) => a === 'GET /api/pages').length
const writes = () => asked.filter((a) => !a.startsWith('GET ')).length
const live = () => streams.filter((s) => s.readyState === 1)
const nap = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
const say = (name = 'home', data = '{}') => live().forEach((s) => s.on[name]?.({ data }))
const rows = async (...tables: string[]) => { say('rows', JSON.stringify({ tables })); await nap(380) }
const dataReads = (part = '/api/data/') => asked.filter((a) => a.includes(part)).length
const tell = async (n = 1) => { for (let i = 0; i < n; i++) say(); await nap(380) }
let hidden = false
const hide = async (v: boolean) => { hidden = v; await act(async () => void document.dispatchEvent(new dom.window.Event('visibilitychange'))) }
Object.defineProperty(dom.window.document, 'hidden', { configurable: true, get: () => hidden })

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'home-live-screen-'))
  dir = join(root, 'home')
  sit = join(root, 'sit')
  for (const d of [dir, sit]) mkdirSync(d, { mode: 0o700 })
  situation()
  hidden = false
  pagesAnswer = null
  dataAnswer = null
  links = []
  dbDown = false
  streams = []
  const draws = situationDrawsOf(() => sit, () => true)
  app = new Hono().basePath('/api')
  const read = async (list: Any[], ids: number[]) => { if (dbDown) throw new Error('시험'); return list.filter((l) => ids.includes(l.id)) }
  mountPages(app, () => dir, ((ids: number[]) => read(links, ids)) as never, ((ids: number[]) => read([{ id: 12, term: '가마', deletedAt: null, lens: null }], ids)) as never, draws)
  mountHome(app, { placeOf: () => ({ dir, own: false }), origins: new Set([ORIGIN]), readLinks: async () => [], situations: situationStatesOf(() => sit), draws, log: () => {} })
  asked = []
  G.fetch = async (url: string, init: Any = {}) => {
    const { pathname } = new URL(url, ORIGIN)
    asked.push(`${init.method ?? 'GET'} ${decodeURIComponent(pathname)}`)
    const real = () => app.request(`${ORIGIN}${url}`, { method: init.method, body: init.body, headers: { ...init.headers, 'sec-fetch-site': 'same-origin', origin: ORIGIN } })
    if (pathname === '/api/pages') return pagesAnswer ? pagesAnswer(real) : real()
    if (pathname.startsWith('/api/home/')) return real()
    if (pathname === '/api/situations') return json({ situations: [{ id: OPEN, label: '상황 이름', badge: '상', seen: '0'.repeat(64), held: { links: 0, keywords: 0 } }], problems: [] })
    if (pathname.startsWith('/api/documents/')) return json({ state: 'none' })
    if (pathname.startsWith('/api/data/') && dbDown) return json({ detail: '시험' }, 500)
    return (dataAnswer && dataAnswer(url)) ?? json([])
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
  window.localStorage.clear()
  act(() => void window.dispatchEvent(new dom.window.Event('focus'))) // 갈무리 보기를 끈다
  cleanup()
  rmSync(root, { recursive: true, force: true })
})

async function open(card = 'links') {
  const router = createMemoryRouter([{ path: '*', element: h(SituationLens, null, h(SchemaPage, { persona: OPEN, route: '', fallback: null })) }], { initialEntries: [`/cns/${OPEN}`] })
  coverHrefs(router)
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(HomePiecesProvider, { value: PIECES }, h(RouterProvider, { router })) })
  const ui = render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree)))))
  const $ = (s: string) => ui.container.querySelector(s) as Any
  const has = (s: string) => waitFor(() => expect([s, !!$(s)]).toEqual([s, true]))
  const click = async (s: string) => { await has(s); await act(async () => void fireEvent.click($(s))) }
  await has(`[data-card="${card}"]`)
  await waitFor(() => expect(live().length).toBe(1))
  // 문서가 바뀐 수
  const drawn = async (job: () => Promise<unknown>) => {
    const seen = new dom.window.MutationObserver(() => {})
    seen.observe(ui.container, { subtree: true, childList: true, characterData: true, attributes: true })
    await job()
    const n = seen.takeRecords().length
    seen.disconnect()
    return n
  }
  return { $, ui, has, click, drawn, card: (id: string) => $(`[data-card="${id}"]`), told: () => $('.home-say').textContent as string, problems: () => ($('[data-home-problems]')?.textContent ?? '') as string }
}

describe('홈의 답', () => {
  it('파일이 그대로면 몇 번을 물어도 바이트까지 같다 — 견주는 것이 이것에 기댄다', async () => {
    write([go('mark-a'), words('mark-b', '낱말', NARROW), { id: 'bad-c', title: '', source: {} }], { hidden: ['document'], layout: { 'mark-a': [0, 0, 3, 2] } })
    writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [go('mark-a')] }))
    for (const id of [OPEN, 'ceo']) {
      const all = new Set<string>()
      for (let i = 0; i < 6; i++) all.add(await pages(id))
      expect([id, all.size]).toEqual([id, 1])
    }
  })
  it('unread는 못 읽은 때에만: 카드 파일이 틀림 · 한도를 넘음 · 상황 파일이 틀림 (HL8 · HL13)', async () => {
    const unread = async () => (await view()).unread
    expect(await unread()).toBe(undefined) // 파일이 없다
    write([go('mark-a'), { id: 'bad-c' }])
    expect(await unread()).toBe(undefined) // 카드 하나가 틀렸다 · 기다린다
    write(Array.from({ length: 41 }, (_, i) => go(`mark-${i}`)))
    expect(await unread()).toBe(true)
    writeFileSync(cardFile(), '{')
    expect(await unread()).toBe(true)
    rmSync(cardFile())
    expect(await unread()).toBe(undefined)
    writeFileSync(join(sit, `${OPEN}.json`), `{"label":"${MARK}"`)
    expect([await unread(), (await pages()).includes(MARK)]).toEqual([true, false])
    situation({ away: '2026-12-01', deleted: '2026-12-02T00:00:00Z' })
    expect(await unread()).toBe(undefined)
    rmSync(join(sit, `${OPEN}.json`))
    expect(await unread()).toBe(undefined)
  })
})

describe('새 카드', () => {
  it('새로 고치지 않고 선다. 있던 카드는 같은 요소이고 다시 읽지 않는다. 알리는 줄에 이름이 없다', async () => {
    const t = await open()
    await nap(50)
    const [links, data] = [t.card('links'), asked.filter((a) => a.includes('/api/data/')).length]
    write([go('mark-a')])
    await tell()
    expect([!!t.card('mark-a'), t.card('mark-a').dataset.marked, t.card('links') === links]).toEqual([true, 'look', true])
    expect([t.told(), asked.filter((a) => a.includes('/api/data/')).length - data]).toEqual(['홈에 카드 1개가 새로 왔다', 0])
    write([go('mark-a'), go('mark-b'), go('mark-c')])
    await tell(3)
    expect(t.told()).toBe('홈에 카드 2개가 새로 왔다')
    write([go('mark-a', '다른 이름')])
    await tell()
    expect([t.told(), !!t.card('mark-b'), t.ui.container.textContent.includes('다른 이름')]).toEqual(['홈이 바뀌었다', false, true])
  })
  it('답이 같으면 문서가 하나도 바뀌지 않는다', async () => {
    write([go('mark-a')])
    const t = await open('mark-a')
    await nap(50)
    const n = reads()
    expect([await t.drawn(() => tell(5)), reads() - n, t.told()]).toEqual([0, 1, ''])
  })
  it('초점은 그대로. 초점이 있던 카드가 없어지면 알리는 자리로', async () => {
    write([go('mark-a'), go('mark-b')])
    const t = await open('mark-a')
    t.$('[data-open="mark-a"]').focus()
    write([go('mark-a')])
    await tell()
    expect(document.activeElement).toBe(t.$('[data-open="mark-a"]'))
    write([])
    await tell()
    expect(document.activeElement).toBe(t.$('.home-say'))
  })
  it('내가 저장한 것의 메아리: 바뀐 것 0, 알리는 줄 0', async () => {
    write([go('mark-a')])
    const t = await open('mark-a')
    await t.click('[data-begin]')
    await t.has('[data-finish]')
    await act(async () => void (fireEvent.keyDown(t.$('[data-handle="mark-a"]'), { key: 'Enter' }), 0))
    await act(async () => void fireEvent.keyDown(t.$('[data-handle="mark-a"]'), { key: 'Enter' }))
    await t.click('[data-remove]')
    await t.click('[data-finish]')
    await t.has('[data-begin]')
    expect(t.told()).toContain('저장했다')
    const said = t.told()
    expect([await t.drawn(() => tell()), t.told(), !!t.card('mark-a')]).toEqual([0, said, false])
  })
})

// 상황의 홈에 화면 밖에서 놓인 새 카드는 이 상황의 것만 읽을 때 바로 보인다 (HL7). 나머지는 자리와 까닭만
describe('이 상황 밖의 자료를 읽는 새 카드 (HL7)', () => {
  const IN = { field: 'situationIds', is: 'situation' }
  const table = (id: string, source: object, name = 'portal.links') => ({ id, title: MARK, source: { kind: 'table', table: name, row: { text: name === 'portal.links' ? 'label' : 'term' }, ...source } })
  const doc = (id: string, name: string) => ({ id, title: MARK, source: { kind: 'document', doc: name } })
  const COUNT = { label: '링크', table: 'portal.keyword_links', by: 'keywordId' }
  const WAITS: [string, object][] = [
    ['다른 이름의 문서', doc('x-doc', 'writer')],
    ['거름 없는 링크', table('x-all', {})],
    ['레이블 거름만', table('x-label', { filter: [{ field: 'labelIds', is: 'label', value: '가마' }] })],
    ['때 거름만', table('x-week', { filter: [{ field: 'updatedAt', is: 'week' }] })],
    ['거름 없는 세기', table('x-count', { row: undefined, show: 'count' })],
    ['거름 없는 키워드', table('x-words', {}, 'portal.keywords')],
    ['담긴 것이지만 키워드 하나', table('x-word', { filter: [IN, { field: 'id', is: 'keyword', value: 'keyword:12' }] })],
    ['담긴 것이지만 딸린 것을 셈', table('x-with', { filter: [IN], row: { text: 'term', counts: [COUNT] } }, 'portal.keywords')],
    ['거름 없는 표', table('x-table', { show: 'table' })],
    // 이 상황의 것만 읽어도, 혼자 적은 글과 보이는 페르소나는 받아들인 뒤에 (docs/security/security-home-cards.md 12-5절 정할 것 8)
    ['담긴 링크 목록의 메모', table('x-note', { filter: [IN], row: { text: 'label', meta: ['note'] } })],
    ['담긴 링크 목록의 보이는 페르소나', table('x-lens', { filter: [IN], row: { text: 'label', meta: ['lens'] } })],
    ['담긴 링크 표의 메모', table('x-note-t', { filter: [IN], show: 'table', row: { text: 'label', meta: ['createdAt', 'note'] } })],
    ['담긴 키워드 표의 보이는 페르소나', table('x-lens-t', { filter: [IN], show: 'table', row: { text: 'term', label: 'lens' } }, 'portal.keywords')],
    ['담긴 키워드의 첫 글이 메모', table('x-note-1', { filter: [IN], row: { text: 'note' } }, 'portal.keywords')],
    ['페르소나의 자료', shopping],
  ]
  const SHOWS: [string, object][] = [
    ['담긴 링크 표', table('o-table', { filter: [IN], show: 'table', row: { text: 'label', meta: ['labelIds', 'createdAt'] } })],
    ['담긴 키워드 표', table('o-table-w', { filter: [IN], show: 'table', row: { text: 'term', meta: ['labelIds', 'updatedAt'] } }, 'portal.keywords')],
    ['이 상황의 문서', doc('o-doc', OPEN)],
    ['담긴 링크', table('o-links', { filter: [IN] })],
    ['담긴 것 가운데 레이블', table('o-label', { filter: [IN, { field: 'labelIds', is: 'label', value: '가마' }] })],
    ['담긴 것 세기', table('o-count', { filter: [IN], row: undefined, show: 'count' })],
    ['담긴 키워드', table('o-words', { filter: [IN] }, 'portal.keywords')],
    ['바로가기', go('o-go')],
    ['구분 제목', { id: 'o-head', title: MARK, source: { kind: 'heading' } }],
    ['달력', { id: 'o-cal', title: MARK, source: { kind: 'calendar', week: 'monday' } }],
    ['안내 카드', { id: 'o-note', title: MARK, empty: '글', source: { kind: 'external', ref: '-' } }],
  ]
  const idOf = (c: object) => (c as { id: string }).id
  const at = async (id: string, of = OPEN) => (JSON.parse(await pages(of)).homes[0] as HomeView).sections.find((s) => s.id === id)!
  const ask = async (action: string, id: string) => post(action, { seen: (await post('read')).body.seen, id })
  const DOCS = '/api/documents/'

  it('무엇이 기다리고 무엇이 바로 보이나', async () => {
    write([...WAITS, ...SHOWS].map(([, c]) => c))
    for (const [name, c] of WAITS) {
      const got = await at(idOf(c))
      expect([name, got.problems, got.check?.state, got.check?.fresh, got.source]).toEqual([name, undefined, 'waiting', true, { kind: 'file', ref: '내 카드 파일' }])
    }
    for (const [name, c] of SHOWS) {
      const got = await at(idOf(c))
      expect([name, got.problems, got.check?.state, got.source.kind]).toEqual([name, undefined, 'new', (c as Any).source.kind])
    }
    expect((await at('x-all')).empty).toBe('이 상황 밖의 자료를 읽는 새 카드다. 확인하면 자료를 읽는다')
  })
  it('페르소나의 홈에서는 전과 같이 모두 바로 보인다', async () => {
    const mine = WAITS.filter(([name]) => !name.startsWith('담긴') && name !== '페르소나의 자료').map(([, c]) => c)
    writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: mine }))
    for (const c of mine) {
      const got = await at(idOf(c), 'ceo')
      expect([idOf(c), got.problems, got.check?.state, got.source.kind]).toEqual([idOf(c), undefined, 'new', (c as Any).source.kind])
    }
  })
  it('화면에서 놓은 것은 기다리지 않는다', async () => {
    await placed(doc('x-doc', 'writer'))
    await placed(table('x-all', {}))
    for (const id of ['x-doc', 'x-all']) expect([id, (await at(id)).check, (await at(id)).source.kind !== 'file']).toEqual([id, undefined, true])
  })
  it('켜 둔 홈에 와도 자료를 묻지 않고 기다린다. 받아들이면 읽고, 카드 지우기를 누르면 없어진다', async () => {
    const t = await open()
    await nap(50)
    const [docs, data] = [dataReads(DOCS), dataReads()]
    write([doc('x-doc', 'writer'), table('x-all', {}), table('x-label', { filter: [{ field: 'labelIds', is: 'label', value: '가마' }] })])
    await tell()
    for (const id of ['x-doc', 'x-all', 'x-label']) expect([id, t.card(id).dataset.marked, t.card(id).textContent.includes('이 상황 밖의 자료를 읽는 새 카드다')]).toEqual([id, 'wait', true])
    expect([dataReads(DOCS) - docs, dataReads() - data]).toEqual([0, 0])
    await t.click('[data-check="x-doc"]')
    expect([t.$('dialog[open]').textContent.includes('이 상황 밖의 자료를 읽는다. 받아들일 때까지 읽지 않는다'), t.$('dialog[open]').textContent.includes('문서 writer'), [...t.ui.container.querySelectorAll('dialog[open] [data-answer]')].map((b: Any) => b.textContent)]).toEqual([true, true, ['받아들이기', '카드 지우기']])
    expect(dataReads(DOCS) - docs).toBe(0)
    await t.click('[data-answer="accept"]')
    await waitFor(() => expect(dataReads(`${DOCS}writer`)).toBe(1))
    expect([t.card('x-doc').dataset.marked, t.card('x-all').dataset.marked, dataReads() - data]).toEqual([undefined, 'wait', 0]) // 하나씩
    await t.click('[data-check="x-all"]')
    await t.click('[data-answer="revert"]')
    await waitFor(() => expect(t.card('x-all')).toBe(null))
    expect([dataReads() - data, JSON.parse(readFileSync(cardFile(), 'utf8')).cards.map(idOf)]).toEqual([0, ['x-doc', 'x-label']])
    expect((await ask('accept', 'x-label')).status).toBe(200)
    expect([(await at('x-label')).check, (await at('x-label')).source.kind]).toEqual([undefined, 'table'])
  })
  it('메모 · 보이는 페르소나 칸의 새 카드와 거름 없는 표: 켜 둔 홈이 자료를 묻지 않고, 까닭이 맞고, 받아들여야 읽는다', async () => {
    const t = await open()
    await nap(50)
    const n = dataReads()
    const held = ['x-table', 'x-note', 'x-lens', 'x-note-t', 'x-lens-t', 'x-note-1']
    write(WAITS.map(([, c]) => c).filter((c) => held.includes(idOf(c))))
    await tell()
    expect([held.map((id) => t.card(id).dataset.marked), dataReads() - n]).toEqual([held.map(() => 'wait'), 0])
    const why = Object.fromEntries(await Promise.all(held.map(async (id) => [id, (await at(id)).check!.changes])))
    expect(why).toEqual({
      'x-table': ['이 상황 밖의 자료를 읽는 새 카드'],
      'x-note': ['메모 칸을 보이는 새 카드'],
      'x-lens': ['보이는 페르소나 칸을 보이는 새 카드'],
      'x-note-t': ['메모 칸을 보이는 새 카드'],
      'x-lens-t': ['보이는 페르소나 칸을 보이는 새 카드'],
      'x-note-1': ['메모 칸을 보이는 새 카드'],
    })
    await t.click('[data-check="x-note-t"]')
    expect([t.$('dialog[open]').textContent.includes('메모처럼 혼자 보던 칸을 보인다'), t.$('dialog[open]').textContent.includes('이 상황 밖의')]).toEqual([true, false])
    await t.click('[data-answer="accept"]')
    await waitFor(() => expect(dataReads('/api/data/portal.links') > 0).toBe(true))
    expect([t.card('x-note-t').dataset.marked, t.card('x-note').dataset.marked]).toEqual([undefined, 'wait'])
  })
  it('받아들인 메모 카드는 이름 · 차례 · 목록과 표를 바꿔도 다시 기다리지 않는다. 안 보이던 메모가 더해지면 기다린다', async () => {
    const NOTE = { text: 'label', meta: ['note'] }
    await placed(table('c-plain', { filter: [IN], show: 'table' }))
    write([table('c-list', { filter: [IN], row: NOTE }), table('c-table', { filter: [IN], show: 'table', row: NOTE }), table('c-plain', { filter: [IN], show: 'table' })])
    for (const id of ['c-list', 'c-table']) expect([id, (await ask('accept', id)).status, (await at(id)).check]).toEqual([id, 200, undefined])
    write([
      { ...table('c-list', { filter: [IN], show: 'table', order: ['-updatedAt'], row: NOTE }), title: '새 이름' },
      { ...table('c-table', { filter: [IN], order: ['-updatedAt'], row: NOTE }), title: '새 이름' },
      table('c-plain', { filter: [IN], show: 'table', row: NOTE }),
    ])
    for (const id of ['c-list', 'c-table']) expect([id, (await at(id)).check?.state, (await at(id)).title]).toEqual([id, 'changed', '새 이름'])
    const plain = await at('c-plain')
    expect([plain.check?.state, plain.check?.fresh, plain.source.row]).toEqual(['waiting', undefined, { text: 'label' }])
  })
  it('담긴 링크는 켜 둔 홈에 바로 서고 자료를 읽는다', async () => {
    const t = await open()
    await nap(50)
    const n = dataReads('/api/data/portal.links')
    write([table('o-links', { filter: [IN] })])
    await tell()
    expect([t.card('o-links').dataset.marked, dataReads('/api/data/portal.links') - n]).toEqual(['look', 1])
  })
  it('확인해 둔 안내 카드가 자료를 읽게 바뀐 것은 새 카드가 아니다 — 앞 모습으로 돌아간다', async () => {
    await placed({ id: 'o-note', title: '안내', empty: '글', source: { kind: 'file', ref: '-' } })
    const t = await open('o-note')
    write([{ ...table('o-note', {}), title: '안내' }])
    await tell()
    await t.click('[data-check="o-note"]')
    expect([(await at('o-note')).check?.fresh, [...t.ui.container.querySelectorAll('dialog[open] [data-answer]')].map((b: Any) => b.textContent)]).toEqual([undefined, ['받아들이기', '앞 모습으로']])
  })
  it('고친 카드: 키워드 거름이 붙거나 바뀌면 앞 모습으로 기다린다. 앞 모습이 밖이었어도, 기본 카드도', async () => {
    const WORD = (n: number) => ({ field: 'id', is: 'keyword', value: `keyword:${n}` })
    const [held, all, word] = [table('c-in', { filter: [IN] }), table('c-all', {}), table('c-word', { filter: [WORD(12)] })]
    for (const c of [held, all, word]) await placed(c)
    const links = JSON.parse(JSON.stringify((await at('links')))) as Any
    write([table('c-in', { filter: [IN, WORD(12)] }), table('c-all', { filter: [WORD(12)] }), table('c-word', { filter: [WORD(13)] }), { ...links, source: { ...links.source, filter: [IN, WORD(12)] } }])
    for (const [id, filter] of [['c-in', [IN]], ['c-all', undefined], ['c-word', [WORD(12)]], ['links', [IN]]] as const) {
      const got = await at(id)
      expect([id, got.problems, got.check?.state, got.check?.fresh, got.source.filter]).toEqual([id, undefined, 'waiting', undefined, filter])
    }
    expect((await at('c-in')).check!.changes).toEqual(['"키워드 하나("keyword:12")에 붙은 것" 조건이 더해짐'])
    expect((await ask('revert', 'c-in')).status).toBe(200)
    expect([(await at('c-in')).check, (await at('c-in')).source.filter]).toEqual([undefined, [IN]])
    expect((await ask('accept', 'c-all')).status).toBe(200)
    expect([(await at('c-all')).check, (await at('c-all')).source.filter]).toEqual([undefined, [WORD(12)]])
  })
  it('받아들인 밖의 카드는 이름 · 배치 · 차례 · 다른 좁히기에 다시 묻지 않는다', async () => {
    const WORD = { field: 'id', is: 'keyword', value: 'keyword:12' }
    const cards = [table('c-all', {}), table('c-word', { filter: [WORD] }), table('c-with', { row: { text: 'term', counts: [COUNT] } }, 'portal.keywords'), shopping]
    for (const c of cards) await placed(c)
    const LABEL = { field: 'labelIds', is: 'label', value: '가마' }
    write([
      { ...table('c-all', { filter: [LABEL], order: ['-updatedAt'] }), title: '새 이름' },
      { ...table('c-word', { filter: [WORD, IN], order: ['-updatedAt'] }), title: '새 이름' },
      { ...table('c-with', { filter: [IN], row: { text: 'term', counts: [COUNT] } }, 'portal.keywords'), title: '새 이름' },
      { ...shopping, title: '새 이름' },
    ], { layout: { 'c-all': [0, 0, 6, 3] } })
    for (const c of cards) expect([idOf(c), (await at(idOf(c))).check?.state, (await at(idOf(c))).title]).toEqual([idOf(c), 'changed', '새 이름'])
  })
  it('판정이 모르는 거름이 앞으로 생겨도, 안에서 밖으로 바뀐 것은 기다린다', () => {
    const card = (filter: object[]) => ({ ...table('c-in', { filter }), weight: 'normal', empty: '-' }) as Any
    const next = card([IN, { field: 'x', is: 'later' }])
    expect([judge(card([IN]), next, true, false, OPEN)?.state, judge(card([IN]), next, true, false)?.state]).toEqual(['waiting', 'changed'])
  })
  it('페르소나의 홈에서 고친 카드와 화면에서 고친 카드는 전과 같다', async () => {
    const WORD = { field: 'id', is: 'keyword', value: 'keyword:12' }
    const card = (filter?: object[]) => table('c-all', { ...(filter && { filter }) })
    mkdirSync(join(dir, CONFIRMED_DIR), { recursive: true, mode: 0o700 })
    writeFileSync(join(dir, CONFIRMED_DIR, 'ceo.json'), JSON.stringify({ v: 1, persona: 'ceo', hidden: [], cards: { 'c-all': { card: card(), base: null } } }))
    writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [card([WORD])] }))
    expect([(await at('c-all', 'ceo')).check?.state, (await at('c-all', 'ceo')).source.filter]).toEqual(['changed', [WORD]])
    await placed(table('c-in', { filter: [IN] }))
    expect((await post('save', { seen: (await post('read')).body.seen, ops: [{ op: 'card-save', card: table('c-in', { filter: [IN, WORD] }) }] })).status).toBe(200)
    expect([(await at('c-in')).check, (await at('c-in')).source.filter]).toEqual([undefined, [IN, WORD]])
  })
  it('갈무리 보기를 켠 채로 와도 이름 · 문서의 이름 · 까닭이 문서에 없다', async () => {
    window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    const t = await open()
    await act(async () => void window.dispatchEvent(new dom.window.Event('focus')))
    let leaks = 0
    const words = [MARK, 'secret-doc', '이 상황 밖의', '부모의 자료']
    const look = () => void (words.some((w) => t.ui.container.innerHTML.includes(w)) && leaks++)
    const seen = new dom.window.MutationObserver(look)
    seen.observe(t.ui.container, { subtree: true, childList: true, characterData: true, attributes: true })
    write([doc('x-doc', 'secret-doc'), table('x-all', {}), shopping])
    await tell()
    look()
    seen.disconnect()
    expect([t.card('x-doc').dataset.marked, t.card('x-all').dataset.marked, t.card('shop-x').dataset.marked, leaks, t.told(), dataReads(`${DOCS}secret-doc`)]).toEqual(['wait', 'wait', 'wait', 0, '', 0])
  })
})

describe('듣는 때', () => {
  it('붙을 때마다 한 번 읽는다. 떠나면 흐름을 닫고, 늦은 답은 쓰지 않는다', async () => {
    const t = await open()
    await nap(50)
    const n = reads()
    await act(async () => live()[0].on.open({}))
    await nap(380)
    expect(reads() - n).toBe(1)
    say()
    t.ui.unmount()
    await nap(380)
    expect([live().length, reads() - n]).toEqual([0, 1])
  })
  it('가린 동안 읽기 0번, 보이면 1번. 오지 않았으면 보여도 읽지 않는다', async () => {
    const t = await open()
    await nap(50)
    const n = reads()
    await hide(true)
    write([go('mark-a')])
    await tell(4)
    await tell(2)
    expect([reads() - n, !!t.card('mark-a')]).toEqual([0, false])
    await hide(false)
    await nap(380)
    expect([reads() - n, !!t.card('mark-a')]).toEqual([1, true])
    await hide(true)
    await hide(false)
    await nap(380)
    expect(reads() - n).toBe(1)
  })
})

describe('알림은 다시 읽어라일 뿐이다 (HL6)', () => {
  it('알림 100번에 쓰기 요청 0, 확인 사본은 바이트 그대로, 넓힌 카드는 앞 모습 그대로', async () => {
    await placed(words('mark-w', '낱말', NARROW))
    const before = copies()
    expect(before.length).toBe(1)
    const t = await open('mark-w')
    write([words('mark-w', '낱말'), go('mark-a')])
    for (let i = 0; i < 10; i++) await tell(10)
    expect([writes(), t.card('mark-w').dataset.marked, t.card('mark-a').dataset.marked]).toEqual([0, 'wait', 'look'])
    expect((await view()).sections.find((s) => s.id === 'mark-w')!.source.filter).toEqual(NARROW.filter)
    expect(copies()).toEqual(before)
  })
  it('늦게 온 앞의 답은 버린다', async () => {
    const t = await open()
    await nap(50)
    let free = () => {}
    write([go('mark-old')])
    const old = await pages()
    pagesAnswer = () => new Promise((r) => (free = () => r(new Response(old))))
    await tell()
    pagesAnswer = null
    write([go('mark-new')])
    await tell()
    await act(async () => free())
    await nap(20)
    expect([!!t.card('mark-old'), !!t.card('mark-new')]).toEqual([false, true])
  })
  it('500이 이어져도 되풀이하지 않고, 보던 홈이 그대로 있고, 말하지 않는다', async () => {
    const t = await open()
    await nap(50)
    const n = reads()
    pagesAnswer = async () => json({ detail: MARK }, 500)
    const changed = await t.drawn(async () => { for (let i = 0; i < 3; i++) await tell() })
    await nap(500)
    expect([changed, reads() - n, t.told()]).toEqual([0, 3, ''])
  })
})

describe('못 읽은 답 (HL8)', () => {
  it('상황 파일이 깨지면 보던 카드 그대로, 까닭 한 줄. 고치면 사라진다. draws에서 빼면 그 카드만 까닭이다', async () => {
    await placed(shopping)
    const t = await open('shop-x')
    const [was, html] = [t.card('shop-x'), t.$('.home__grid').innerHTML]
    writeFileSync(join(sit, `${OPEN}.json`), `{"label":"${MARK}"`)
    write([shopping, go('mark-a')])
    await tell()
    expect([t.card('shop-x') === was, t.$('.home__grid').innerHTML === html, t.problems(), t.told()]).toEqual([true, true, '상황 파일을 읽지 못해 보던 홈을 그대로 둔다', ''])
    expect(await t.drawn(() => tell())).toBe(0) // 같은 까닭을 다시 그리지 않는다
    situation()
    write([shopping])
    await tell()
    expect([t.problems(), t.card('shop-x') === was]).toEqual(['', true])
    situation({ draws: ['ceo'] })
    const n = asked.filter((a) => a.includes('parent.shopping')).length
    await tell()
    expect([t.card('shop-x').textContent.includes('끌어오지 않는'), asked.filter((a) => a.includes('parent.shopping')).length - n]).toEqual([true, 0])
  })
  it('카드 파일이 깨지면 까닭과 함께 그대로. 파일이 없어지면 기본 카드로. 깨진 채로 열면 지금처럼 기본 카드', async () => {
    write([go('mark-a')])
    const t = await open('mark-a')
    writeFileSync(cardFile(), '{')
    await tell()
    expect([!!t.card('mark-a'), t.problems().startsWith('내 카드 파일을 읽지 못해 보던 홈을 그대로 둔다 — ')]).toEqual([true, true])
    rmSync(cardFile())
    await tell()
    expect([!!t.card('mark-a'), t.problems(), t.told()]).toEqual([false, '', '홈이 바뀌었다'])
    t.ui.unmount()
    writeFileSync(cardFile(), '{')
    const again = await open()
    expect(again.problems()).toContain('기본 홈을 그린다')
    const all = JSON.stringify([{ ...window.localStorage }, { ...window.sessionStorage }])
    expect(all.includes(MARK)).toBe(false)
  })
})

describe('기다린다 (HL11)', () => {
  it('확인 창이 열려 있으면 창의 글과 지문이 그대로다. 받아들이면 새 글로 다시 묻고, 닫으면 한 번 읽는다', async () => {
    write([go('mark-a')])
    const t = await open('mark-a')
    await nap(50)
    await t.click('[data-check="mark-a"]')
    await t.has('dialog[open]')
    const [text, n] = [t.$('dialog[open]').textContent, reads()]
    write([go('mark-a', '바뀐 이름')])
    await tell(3)
    expect([t.$('dialog[open]').textContent === text, reads() - n]).toEqual([true, 0])
    const sent: string[] = []
    const send = G.fetch
    G.fetch = (url: string, init: Any = {}) => (init.method === 'POST' && sent.push(JSON.parse(init.body).seen), send(url, init))
    await t.click('dialog [data-answer]')
    await waitFor(() => expect(t.$('dialog[open]').textContent).toContain('바뀐 이름'))
    expect([sent.length, sent[0] === (await view()).seen]).toEqual([1, false]) // 창을 연 때의 지문으로 물어 거절됐다
    expect((await view()).sections.find((s) => s.id === 'mark-a')!.check?.state).toBe('new')
    await tell() // 거절된 뒤의 다시 읽기가 앞의 알림까지 읽었다 → 새로 온 것
    const m = reads()
    await t.click('dialog [data-first]')
    await nap(380)
    expect(reads() - m).toBe(1)
  })
  it('읽는 사이에 창을 열면 그 답을 쓰지 않는다', async () => {
    write([go('mark-a')])
    const t = await open('mark-a')
    await nap(50)
    let free = () => {}
    pagesAnswer = (real) => new Promise((r) => (free = () => void real().then(r)))
    write([go('mark-a', '바뀐 이름')])
    await tell()
    await t.click('[data-check="mark-a"]')
    await act(async () => free())
    await nap(20)
    expect(t.ui.container.textContent.includes('바뀐 이름')).toBe(false)
    pagesAnswer = null
    await t.click('dialog [data-first]')
    await nap(380)
    expect(t.ui.container.textContent.includes('바뀐 이름')).toBe(true)
  })
  it('누르고 있는 동안에는 바꾸지 않고, 떼면 바꾼다 (HL15)', async () => {
    const t = await open()
    await nap(50)
    const n = [reads(), dataReads()]
    fireEvent.pointerDown(t.card('links'), { button: 0 })
    write([go('mark-a')])
    await tell()
    await rows('portal.links')
    expect([reads() - n[0], dataReads() - n[1], !!t.card('mark-a')]).toEqual([0, 0, false])
    fireEvent.pointerUp(t.card('links'), { button: 0 })
    await nap(380)
    expect([reads() - n[0], dataReads() - n[1] > 0, !!t.card('mark-a')]).toEqual([1, true, true])
  })
})

describe('갈무리 보기 (HL10)', () => {
  it('켠 채로 새 카드 · 넓힌 카드 · 틀린 카드 · 깨진 파일이 와도, 읽는 중에 켜도 표식이 문서에 한 번도 들어오지 않는다', async () => {
    await placed(words('mark-w', MARK, NARROW))
    const t = await open()
    await nap(50)
    let free = () => {}
    pagesAnswer = (real) => new Promise((r) => (free = () => void real().then(r)))
    write([words('mark-w', MARK, NARROW), go('mark-a')])
    await tell() // 읽는 중
    pagesAnswer = null
    await act(async () => {
      window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
      window.dispatchEvent(new dom.window.Event('focus'))
    })
    expect(t.ui.container.innerHTML.includes(MARK)).toBe(false)
    let leaks = 0
    const scan = (s: string | null | undefined) => void (s?.includes(MARK) && leaks++)
    const seen = new dom.window.MutationObserver((list) => {
      for (const r of list) {
        r.addedNodes.forEach((n: Any) => scan(n.outerHTML ?? n.nodeValue))
        scan(r.type === 'attributes' ? (r.target as Element).getAttribute(r.attributeName!) : r.target.nodeValue)
      }
    })
    seen.observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
    await act(async () => free())
    await nap(50)
    expect(!!t.card('mark-a')).toBe(true)
    write([words('mark-w', MARK), go('mark-a'), go('mark-b')])
    await tell()
    expect([t.card('mark-w').dataset.marked, !!t.card('mark-b'), t.told()]).toEqual(['wait', true, ''])
    write([words('mark-w', MARK), { ...go('mark-a'), source: { kind: MARK } }], { [MARK]: 1 })
    await tell()
    expect(!!t.card('mark-b')).toBe(false)
    writeFileSync(cardFile(), JSON.stringify({ persona: MARK }))
    await tell()
    expect([t.problems(), !!t.card('mark-a')]).toEqual(['내 카드 파일에 고칠 것이 있다', true])
    seen.disconnect()
    expect([leaks, t.ui.container.innerHTML.includes(MARK), t.told()]).toEqual([0, false, ''])
  })
})

describe('줄 (HL12)', () => {
  const link = (id: number, label: string, over: object = {}) => ({ id, label, url: `https://site${id}.example/x`, origin: 'manual', note: '', lens: [], labelIds: [], deletedAt: null, ...over })
  const DATA = (list: object[]) => (url: string) => (url.includes('/portal.links/count') ? json({ count: list.length }) : url.includes('/portal.links') ? json(list) : null)

  it('다른 탭에서 저장한 링크가 이미 있는 카드에 서고, 세는 카드의 수도 바뀐다. 카드마다 읽기 1번, 홈은 다시 읽지 않고 말하지 않는다', async () => {
    const count = { id: 'many-a', title: '몇 개', source: { kind: 'table', table: 'portal.links', show: 'count' } }
    await placed(count)
    dataAnswer = DATA([link(1, '첫 링크')])
    const t = await open('many-a')
    await waitFor(() => expect(t.card('links').textContent).toContain('첫 링크'))
    const [card, n, d, c] = [t.card('links'), reads(), dataReads('/api/data/portal.links'), dataReads('/portal.links/count')]
    dataAnswer = DATA([link(1, '첫 링크'), link(2, '둘째 링크')])
    say('rows', '{"tables":["portal.links"]}')
    await rows('portal.links', 'portal.keywords', 'portal.labels') // 한 묶음
    expect([t.card('links') === card, t.card('links').textContent.includes('둘째 링크'), t.card('many-a').textContent.includes('2')]).toEqual([true, true, true])
    expect([dataReads('/portal.links/count') - c, dataReads('/api/data/portal.links') - d, reads() - n, t.told(), writes()]).toEqual([1, 3, 0, '', 0]) // 링크 카드 하나 · 세는 카드 하나 · 키워드 카드가 곁들여 세는 것 하나
  })
  it('모르는 이름 · 긴 글 · JSON 아님 · 꼴이 다른 것에는 요청 0. 기다리는 카드의 표가 와도 그 카드의 요청 0', async () => {
    write([shopping])
    const t = await open('shop-x')
    await nap(50)
    expect(t.card('shop-x').dataset.marked).toBe('wait')
    const n = asked.length
    for (const data of ['', '{', '[]', 'null', '{"tables":3}', '{"tables":["portal.memos","portal.received",1,null]}', JSON.stringify({ tables: ['x'.repeat(200_000)] })]) say('rows', data)
    await nap(400)
    expect(asked.length - n).toBe(0)
    await rows('parent.shopping')
    expect([dataReads('parent.shopping'), writes()]).toEqual([0, 0])
  })
  it('거르는 레이블과 키워드, 곁들여 세는 표도 듣는다. 그 밖의 표는 듣지 않는다', async () => {
    await placed(words('by-label', '레이블로', { filter: [{ field: 'labelIds', is: 'label', value: '봄' }] }))
    await placed({ id: 'by-word', title: '키워드로', source: { kind: 'table', table: 'portal.links', row: { text: 'label' }, filter: [{ field: 'id', is: 'keyword', value: 'keyword:12' }] } })
    const list = (await view()).sections
    expect(list.filter((s) => s.id.startsWith('by-') && s.problems)).toEqual([])
    await open('by-word')
    await nap(50)
    const ask = async (table: string) => {
      const n = dataReads()
      await rows(table)
      return dataReads() - n
    }
    // 기본 카드 둘(links · keywords)에 하나씩 더
    expect([await ask('portal.labels'), await ask('parent.meals')]).toEqual([1, 0])
    const n = asked.filter((a) => a === 'GET /api/data/portal.links').length
    await rows('portal.keywords')
    expect(asked.filter((a) => a === 'GET /api/data/portal.links').length - n).toBeGreaterThanOrEqual(1)
  })
  it('다시 읽다 못 읽으면 보던 줄 그대로, 서버가 거절하면 까닭. 끊겼다 붙으면 줄도 다시 읽는다', async () => {
    dataAnswer = DATA([link(1, '첫 링크')])
    const t = await open()
    await waitFor(() => expect(t.card('links').textContent).toContain('첫 링크'))
    await act(async () => live()[0].on.open({}))
    await nap(380)
    const html = t.$('.home__grid').innerHTML
    dbDown = true
    await rows('portal.links', 'portal.keywords')
    expect([t.$('.home__grid').innerHTML === html, t.ui.container.querySelectorAll('.home-card__error').length]).toEqual([true, 0])
    dbDown = false
    dataAnswer = DATA([link(2, '끊긴 사이의 링크')])
    const n = dataReads('/api/data/portal.links')
    await act(async () => live()[0].on.open({}))
    await nap(380)
    expect([dataReads('/api/data/portal.links') - n, t.card('links').textContent.includes('끊긴 사이의 링크')]).toEqual([2, true]) // 링크 카드와 키워드 카드
    dataAnswer = () => json({ detail: '없는 칸' }, 400)
    await rows('portal.links')
    expect(t.card('links').textContent).toContain('없는 칸')
  })
  it('처음 붙을 때는 홈만 읽는다. 가린 탭과 고치는 중에는 모았다가 한 번에', async () => {
    const t = await open()
    await nap(50)
    const once = 4 // 링크 카드의 줄 하나 · 키워드 카드의 줄과 곁들여 세는 표 둘
    let n = dataReads()
    await act(async () => live()[0].on.open({}))
    await nap(380)
    expect(dataReads() - n).toBe(0)
    await hide(true)
    await rows('portal.links')
    await rows('portal.links')
    expect(dataReads() - n).toBe(0)
    await hide(false)
    await nap(380)
    expect(dataReads() - n).toBe(once)
    await t.click('[data-begin]')
    await t.has('[data-finish]')
    n = dataReads()
    await rows('portal.links')
    expect([dataReads() - n, t.told()]).toEqual([0, ''])
    await t.click('[data-cancel]')
    await nap(380)
    expect(dataReads() - n).toBe(once)
  })
  it('바로가기의 갈 곳은 링크가 바뀌면 따라오고, DB를 못 읽은 답으로는 지우지 않는다. 말하지 않는다', async () => {
    const byWord = words('by-word', '키워드로', { table: 'portal.links', row: { text: 'label' }, filter: [{ field: 'id', is: 'keyword', value: 'keyword:12' }] })
    await placed(byWord) // 화면 밖에서 놓으면 기다린다 (HL7)
    links = [link(40, '가게')]
    write([{ id: 'go-shop', title: '가게로', source: { kind: 'shortcut', to: 'link:40' } }, byWord])
    const t = await open('go-shop')
    const href = () => t.$('[data-open="go-shop"]').getAttribute('href')
    expect(href()).toBe('https://site40.example/x')
    links = [link(40, '가게', { url: 'https://site40.example/new' })]
    await rows('portal.links')
    expect([href(), t.told()]).toEqual(['https://site40.example/new', ''])
    dbDown = true
    write([{ id: 'go-shop', title: '새 이름', source: { kind: 'shortcut', to: 'link:40' } }, byWord, { id: 'go-new', title: '새 가게', source: { kind: 'shortcut', to: 'link:40' } }])
    await tell()
    expect([href(), t.card('go-shop').textContent.includes('새 이름'), t.card('by-word').textContent.includes('가마'), t.card('by-word').textContent.includes('읽지 못했다'), !!t.card('go-new'), t.told()]).toEqual(['https://site40.example/new', true, true, false, true, '홈에 카드 1개가 새로 왔다'])
    links = []
    dbDown = false
    await rows('portal.links')
    expect([href(), t.ui.container.textContent.includes('읽지 못했다')]).toEqual([null, false]) // 정말 없어진 것은 까닭으로
  })
  it('갈무리 보기를 켠 채 줄이 와도 실제 글이 문서에 들어오지 않는다', async () => {
    dataAnswer = DATA([link(1, MARK)])
    const t = await open()
    await act(async () => {
      window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
      window.dispatchEvent(new dom.window.Event('focus'))
    })
    await nap(50)
    let leaks = 0
    const seen = new dom.window.MutationObserver(() => void (t.ui.container.innerHTML.includes(MARK) && leaks++))
    seen.observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
    dataAnswer = DATA([link(1, MARK), link(2, `${MARK} 둘`)])
    await rows('portal.links')
    expect([t.card('links').querySelectorAll('li').length, leaks, t.ui.container.innerHTML.includes(MARK)]).toEqual([2, 0, false])
    seen.disconnect()
  })
})

describe('고치는 중 (명세 6절)', () => {
  const NOTE = '화면 밖에서 홈이 바뀌었다'
  const outside = (t: Any) => (t.$('.home-outside')?.textContent ?? '') as string
  const at = (t: Any, id: string) => `${t.card(id).style.gridColumn} | ${t.card(id).style.gridRow}`
  const startEdit = async (t: Any) => { await t.click('[data-begin]'); await t.has('[data-finish]') }
  const pick = async (t: Any, id: string) => { for (let i = 0; i < 2; i++) await act(async () => void fireEvent.keyDown(t.$(`[data-handle="${id}"]`), { key: 'Enter' })) }

  it('옮기던 카드는 그대로, 한 줄과 단추. 누르면 고치던 것이 남은 채 새 카드가 서고, 끝내면 저장된다', async () => {
    await placed(go('mark-a'))
    const t = await open('mark-a')
    await startEdit(t)
    await pick(t, 'mark-a')
    await t.click('[data-tool="넓게"]')
    const was = at(t, 'mark-a')
    write([go('mark-a'), go('mark-new')])
    await tell(3)
    await tell(2)
    expect([at(t, 'mark-a'), !!t.card('mark-new'), t.ui.container.querySelectorAll('[data-read-again]').length, outside(t).startsWith(NOTE), t.$('.home-outside').getAttribute('role'), !!t.$('.home-trouble')]).toEqual([was, false, 1, true, 'status', false])
    await t.click('[data-read-again]')
    await t.has('[data-card="mark-new"]')
    expect([at(t, 'mark-a'), outside(t), t.told().startsWith('다시 읽었다'), !!t.$('[data-finish]')]).toEqual([was, '', true, true])
    await t.click('[data-finish]')
    await t.has('[data-begin]')
    const file = JSON.parse(readFileSync(cardFile(), 'utf8'))
    expect([Object.hasOwn(file.layout, 'mark-a'), file.cards.length]).toEqual([true, 2])
    await nap(380)
    expect(at(t, 'mark-a')).toBe(was)
  })
  it('다른 홈의 알림 · 내 저장의 메아리 · 줄에는 말하지 않는다. 밖의 것이 되돌아오면 줄이 사라진다', async () => {
    write([go('mark-a')])
    const t = await open('mark-a')
    await startEdit(t)
    await tell(3)
    expect(outside(t)).toBe('')
    const n = dataReads()
    await rows('portal.links')
    expect([outside(t), dataReads() - n]).toEqual(['', 0])
    write([go('mark-a'), go('mark-b')])
    await tell()
    expect(outside(t)).toContain(NOTE)
    write([go('mark-a')])
    await tell()
    expect(outside(t)).toBe('')
  })
  it('고친 것 없이 끝내거나 그만두면 기다리던 것을 바로 읽는다', async () => {
    for (const end of ['[data-finish]', '[data-cancel]']) {
      write([])
      const t = await open()
      await startEdit(t)
      write([go('mark-a')])
      await tell()
      expect([!!t.card('mark-a'), outside(t).startsWith(NOTE)]).toEqual([false, true])
      await t.click(end)
      await nap(380)
      expect([!!t.card('mark-a'), outside(t)]).toEqual([true, ''])
      t.ui.unmount()
    }
  })
  it('누르지 않고 끝내면 409와 같은 단추 하나. 눌러 다시 읽고 끝내면 둘 다 남는다', async () => {
    await placed(go('mark-a'))
    const t = await open('mark-a')
    await startEdit(t)
    await pick(t, 'mark-a')
    await t.click('[data-tool="넓게"]')
    write([go('mark-a'), go('mark-new')])
    await tell()
    await t.click('[data-finish]')
    await t.has('.home-trouble')
    expect([outside(t), t.ui.container.querySelectorAll('[data-read-again]').length]).toEqual(['', 1])
    await t.click('[data-read-again]')
    await t.has('[data-card="mark-new"]')
    await t.click('[data-finish]')
    await t.has('[data-begin]')
    expect(JSON.parse(readFileSync(cardFile(), 'utf8')).cards.length).toBe(2)
  })
  it('다시 읽은 뒤에는 앞의 알림으로 또 읽지 않는다. 읽는 사이에 온 것은 남는다', async () => {
    const t = await open()
    await startEdit(t)
    write([go('mark-a')])
    await tell()
    await t.click('[data-read-again]')
    await t.has('[data-card="mark-a"]')
    await nap(380)
    const n = reads()
    await t.click('[data-cancel]')
    await nap(380)
    expect(reads() - n).toBe(0)
  })
  it('든 동안에는 머리의 줄을 세우지 않고, 놓으면 선다. 갈무리 보기에서는 그리지 않는다', async () => {
    write([go('mark-a')])
    const t = await open('mark-a')
    await startEdit(t)
    await act(async () => void fireEvent.keyDown(t.$('[data-handle="mark-a"]'), { key: 'Enter' }))
    write([go('mark-a'), go('mark-b')])
    await tell()
    expect(outside(t)).toBe('')
    await act(async () => void fireEvent.keyDown(t.$('[data-handle="mark-a"]'), { key: 'Escape' }))
    expect(outside(t)).toContain(NOTE)
    await act(async () => {
      window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
      window.dispatchEvent(new dom.window.Event('focus'))
    })
    expect(outside(t)).toBe('')
  })
  it('파일이 깨진 채면 말하지 않고, 끝낸 뒤 보던 홈과 까닭. 그동안 줄은 보던 카드의 것만 읽는다 (HL13)', async () => {
    await placed(shopping)
    const t = await open('shop-x')
    await startEdit(t)
    writeFileSync(cardFile(), '{')
    await tell()
    expect(outside(t)).toBe('')
    await t.click('[data-cancel]')
    await nap(380)
    expect([!!t.card('shop-x'), t.problems().startsWith('내 카드 파일을 읽지 못해')]).toEqual([true, true])
    const n = [dataReads(), dataReads('parent.shopping')]
    await rows('parent.shopping', 'parent.meals')
    expect([dataReads() - n[0], dataReads('parent.shopping') - n[1]]).toEqual([1, 1])
  })
})
