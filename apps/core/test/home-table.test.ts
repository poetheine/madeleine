// 표 카드 (이슈 #259, docs/plan/plan-table-card.md 5절, docs/security/security-home-cards.md 12절 HC52 ~ HC60).
// 앱을 통째로 그리고 요청은 모두 지어낸 답으로 가로챈다. 이름 · 주소도 지어낸 것이고 사용자의 폴더 · DB에는 닿지 않는다.
// 글자의 폭과 넘침은 jsdom이 모른다 — 카드의 폭만 시험이 정한다. 상황의 홈에서 기다리는 것은 home-live-screen.test.ts에
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPages } from '../../../packages/db/src/data'
import { freePageCards } from '../../../packages/db/src/free-page-file'
import { CLOSED_TABLES } from '../../../packages/db/src/home-bind'
import { changesBetween, judge } from '../../../packages/db/src/home-confirm'
import { withMyCards } from '../../../packages/db/src/home-file'
import { CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { ISSUE_TURNS, LOCAL_SERVICES, NOW } from '../../../schemas/home-cards'
import { CARD_LIMITS, checkHomeSection, type HomePageSchema, type HomeSection } from '../../../schemas/page-schema'
import { EDITION } from '../src/app/edition'
import { addColumn, columnChoices, columnsAt, describeCard, draftProblems, dropColumn, startSource, withLook } from '../src/widgets/persona-home/model/decl'
import { CELL_MAX, cellText, columnWidths, type HomeColumn } from '../src/widgets/persona-home/model/rows'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
vi.mock('../../../packages/db/src/data', async (real) => (await import('./ceo-home')).withCeoHome(await real()))

// 서버의 코드는 node의 URL로 파일을 읽는다 → jsdom을 환경으로 쓰지 않고, 없는 이름만 빌린다 (free-pages-edit.test.ts와 같다)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] })
for (const k of ['Event', 'CustomEvent', 'EventTarget']) G[k] = dom.window[k]
const { createElement: h } = await import('react')
const { createRoot } = await import('react-dom/client')
const { App } = await import('../src/app/App')

const { pages, homes } = loadPages()
const MARK = '표식이름'
const BOARD = 'b-aaaaaaaa'
const TMP = mkdtempSync(join(tmpdir(), 'home-table-'))
let made = 0
afterAll(() => rmSync(TMP, { recursive: true, force: true }))

// ── 선언 ──
const LINKS = { kind: 'table', table: 'portal.links' }
const WORDS = { kind: 'table', table: 'portal.keywords' }
const COUNT = { label: '키워드', table: 'portal.keyword_links', by: 'linkId' }
const WITH = { label: '링크', table: 'portal.keyword_links', by: 'keywordId' }
const card = (source: object, over: object = {}) => ({ id: 'one', title: '표 하나', source, ...over })
const tableOf = (row: object, base: object = LINKS, more: object = {}) => card({ ...base, show: 'table', row, ...more })
const why = (one: object, persona = 'ceo') => {
  const dir = join(TMP, String(made++))
  mkdirSync(dir)
  writeFileSync(join(dir, `${persona}.json`), JSON.stringify({ persona, cards: [one] }))
  return withMyCards(homes.find((x) => x.persona === persona) as HomePageSchema, pages, dir).problems
}
const section = (one: object) => ({ weight: 'normal', empty: '-', ...one, source: { ref: '-', ...(one as Any).source } }) as unknown as HomeSection

describe('모양 검사 (HC52)', () => {
  it('row가 꼭 있고, 첫 열 말고 넷까지, 모르는 꼴은 거절. order는 쓸 수 있다', () => {
    expect(why(tableOf({ text: 'label', label: 'labelIds', counts: [COUNT], meta: ['createdAt', 'updatedAt'] }, LINKS, { order: ['-createdAt'] }))).toEqual([])
    expect(why(card({ ...LINKS, show: 'table' })).join()).toContain('source.row: 표 카드에는 열이 필요하다')
    const five = { text: 'label', counts: [COUNT, { ...COUNT, label: '둘째' }], meta: ['createdAt', 'updatedAt', 'labelIds'] }
    expect(why(tableOf(five)).join()).toContain('표의 열이 많다 — 첫 열을 넣어 5개까지 (지금 6개')
    expect(why(card({ ...LINKS, row: five }))).toEqual([]) // 목록의 한도는 전과 같다
    expect(why(card({ ...LINKS, show: 'tabel', row: { text: 'label' } })).join()).toContain('"tabel"은 없는 값 — 표는 "table"')
  })
  it('넘치는 목록을 화면에서 표로 바꾸면 하나도 말없이 빠지지 않고, 하나를 빼야 놓을 수 있다', () => {
    const row = { text: 'label', counts: [COUNT, { ...COUNT, label: '둘째' }], meta: ['createdAt', 'updatedAt', 'labelIds'] }
    const { source } = withLook({ ...LINKS, row } as Any, 'table')
    expect([source.show, columnsAt('portal.links', source.row!).map((c) => c.name).slice(0, 2), columnsAt('portal.links', source.row!).length]).toEqual(['table', ['키워드', '둘째'], CARD_LIMITS.columns + 1])
    expect(draftProblems(section(card(source)) as Any).join()).toContain('표의 열이 많다')
    expect(draftProblems(section(card({ ...source, row: dropColumn(source.row!, 0) })) as Any)).toEqual([])
  })
})

describe('목록 ↔ 표 ↔ 세기 (#269)', () => {
  const go = (from: Any, ...to: ('list' | 'table' | 'count')[]) => to.reduce((d, look) => withLook(d.source, look, d.kept), { source: from } as ReturnType<typeof withLook>)
  const then = (d: Any, edit: (row: Any) => Any) => ({ ...d, source: { ...d.source, row: edit(d.source.row) } })
  const words = startSource('portal.keywords') as Any
  const back = (d: Any) => withLook(d.source, 'list', d.kept).source.row
  it('표에서 열을 더하거나 옮긴 뒤 목록으로 돌아와도, 표가 저절로 더한 레이블은 따라오지 않는다', () => {
    const table = go(words, 'table')
    expect(table.source.row!.meta).toEqual(['labelIds', 'updatedAt'])
    expect(back(table)).toEqual(words.row)
    expect(back(then(table, (r) => addColumn(r, 'note'))).meta).toEqual(['updatedAt', 'note'])
    expect(back(then(table, (r) => ({ ...r, meta: ['updatedAt', 'labelIds'] })))).toEqual(words.row)
    expect(back(then(table, (r) => ({ ...r, meta: ['labelIds'] }))).meta).toEqual(['labelIds']) // 날짜를 뺀 것은 사람이다
    expect(withLook({ ...table.source, row: addColumn(table.source.row!, 'note') } as Any, 'list').source.row!.meta).toEqual(['updatedAt', 'note']) // 저장한 표를 다시 열어 고친 때
    expect([back(go(words, 'table', 'count', 'table')), back(go(words, 'table', 'count')), back(go(words, 'count', 'table'))]).toEqual([words.row, words.row, words.row])
  })
  it('목록에서 사람이 고른 레이블은 표를 다녀와도 그대로다', () => {
    for (const meta of [['labelIds', 'updatedAt'], ['updatedAt', 'labelIds'], ['labelIds']]) expect([meta, back(go({ ...words, row: { text: 'term', meta } }, 'table')).meta]).toEqual([meta, meta])
    const ceo = { ...words, row: { text: 'term', meta: ['updatedAt'], counts: [COUNT] } }
    expect(back(go(ceo, 'table'))).toEqual(ceo.row)
    expect(back(go(LINKS_URL, 'table'))).toEqual(LINKS_URL.row) // 표가 그리지 않는 주소 칸도
  })
  const LINKS_URL = { ...LINKS, row: { text: 'label', meta: ['url', 'createdAt'] } } as Any
})

describe('자료와 칸은 목록과 같은 검사 (HC53)', () => {
  it('닫힌 자료 · 화면 없는 자료는 표로도 까닭이고, 까닭이 목록과 같다', () => {
    for (const table of [...CLOSED_TABLES, 'portal.memos', 'portal.library', 'portal.edits', 'portal.labels', 'parent.shopping', 'nope']) {
      const [asTable, asList] = [tableOf({ text: 'id' }, { kind: 'table', table }), card({ kind: 'table', table, row: { text: 'id' } })].map((c) => why(c))
      expect([table, asTable.length > 0, asTable]).toEqual([table, true, asList])
    }
  })
  it('숨은 칸은 첫 열 · 앞글 · 곁의 열 어디에도 못 쓴다', () => {
    for (const key of ['origin', 'situationIds', 'deletedAt'])
      for (const row of [{ text: key }, { text: 'label', label: key }, { text: 'label', meta: [key] }]) {
        const got = why(tableOf(row))
        expect([key, got.length > 0, got]).toEqual([key, true, why(card({ ...LINKS, row }))])
      }
  })
})

describe('확인의 판정 (HC57)', () => {
  const of = (source: object) => section(card({ ...LINKS, ...source }))
  const row = { text: 'label', meta: ['createdAt'] }
  const [list, table, count] = [of({ row }), of({ row, show: 'table' }), of({ show: 'count' })]
  const waits = (a: HomeSection, b: HomeSection) => changesBetween(a, b).filter((c) => c.wait).map((c) => c.say)
  it('목록과 표는 바로, 표 → 세기도 바로, 세기 → 표는 기다린다', () => {
    expect([waits(list, table), waits(table, list)]).toEqual([[], []])
    expect(changesBetween(list, table).map((c) => c.say)).toEqual(['목록 대신 표로 보임'])
    expect([judge(list, table, true, false)?.state, judge(count, table, true, false)?.state]).toEqual(['changed', 'waiting'])
    expect(changesBetween(table, count).find((c) => c.say.includes('대신'))).toEqual({ say: '표 대신 수만 보임', wait: false })
    expect(waits(count, table)).toContain('수 대신 표로 보임')
  })
  it('표로 바꾸며 메모를 더하면 메모 하나로 기다린다. 모르는 꼴은 기다린다', () => {
    const got = waits(list, of({ row: { ...row, meta: ['createdAt', 'note'] }, show: 'table' }))
    expect([got.length, got[0].includes('메모')]).toEqual([1, true])
    expect([waits(list, of({ row, show: 'later' })), waits(of({ row, show: 'later' }), table)]).toEqual([['보이는 꼴이 바뀜'], ['보이는 꼴이 바뀜']])
  })
  it('확인 창의 말은 좁아서 숨을 열까지 모두 말하고, 그리지 않는 주소는 말하지 않는다', () => {
    const said = describeCard(tableOf({ text: 'label', label: 'labelIds', counts: [COUNT], meta: ['url', 'note'] }) as Any).find((x) => x.what === '보이는 꼴')!.text
    expect(said).toBe('표 — 링크 이름 · 갈 곳 · 붙은 레이블 · 키워드 · 메모')
  })
  it('목록에도 사이트 주소가 보인다고 말한다. 새로 링크를 보이게 되는 때마다 (#269)', () => {
    const look = (c: Any) => describeCard(c).find((x) => x.what === '보이는 꼴')!.text
    expect(look(card({ ...LINKS, row: { text: 'label', meta: ['url', 'createdAt'] } }))).toBe('목록 — 링크 이름 · 갈 곳(사이트 주소) · 저장한 때')
    expect(look(card({ kind: 'table', table: 'portal.keywords', row: { text: 'term', meta: ['updatedAt'] } }))).toBe('목록 — 키워드 · 고친 때')
    const say = '줄마다 갈 곳(사이트 주소)이 함께 보임'
    const [words, note] = [section(card({ kind: 'table', table: 'portal.keywords', row: { text: 'term' } })), section(card({ kind: 'file', ref: '-' }))]
    for (const [a, b, says] of [[words, list, true], [note, list, true], [count, list, true], [count, table, true], [words, count, false], [list, table, false], [list, list, false], [list, words, false]] as const) expect(waits(a, b).includes(say)).toBe(says)
  })
})

describe('처음 열과 고를 수 있는 열 (HC55 · HC56)', () => {
  it('처음 놓는 표의 열에 메모가 없고, 링크의 주소는 고르는 칸에 없다', () => {
    for (const table of ['portal.links', 'portal.keywords']) {
      const row = withLook(startSource(table) as Any, 'table').source.row!
      expect([table, columnsAt(table, row).some((c) => ['note', 'lens', 'url'].includes(c.key))]).toEqual([table, false])
    }
    const keys = columnChoices('portal.links', { text: 'label' }).map((c) => c.key)
    expect([keys.includes('url'), keys.includes('note')]).toEqual([false, true])
    expect(checkHomeSection(section(tableOf(addColumn({ text: 'label' }, 'note'))))).toEqual([])
  })
  it('칸의 글: 줄바꿈은 빈칸, 방향 바꿈은 드러나고, 200자까지', () => {
    expect(cellText('가\n\n나')).toBe('가 나')
    expect(cellText('가\u202e나').includes('\u202e')).toBe(false)
    expect([[...cellText('가'.repeat(2000))].length, cellText('가'.repeat(2000)).endsWith('…'), cellText('가'.repeat(CELL_MAX))]).toEqual([CELL_MAX, true, '가'.repeat(CELL_MAX)])
  })
  it('폭: 갈 곳은 자리가 있는 한 남고, 나머지는 오른쪽부터 빠진다', () => {
    const cols = (['first', 'go', 'short', 'time', 'long'] as const).map((kind) => ({ name: kind, kind })) satisfies HomeColumn[]
    expect([1050, 470, 340, 260, 195, 176, 175, 0].map((w) => columnWidths(cols, w).length)).toEqual([5, 4, 3, 2, 2, 2, 1, 0])
    for (const w of [1050, 470, 195]) expect(Math.round(columnWidths(cols, w).reduce((a, b) => a + b, 0))).toBe(w)
  })
})

describe('CEO 홈의 제 자료는 페이지에 표로도 놓지 못한다 (HC60)', () => {
  it('까닭이고, 자료의 이름이 답에 남지 않는다', () => {
    const dir = join(TMP, String(made++))
    mkdirSync(join(dir, BOARD), { recursive: true, mode: 0o700 })
    const files = [...Object.keys(ISSUE_TURNS), LOCAL_SERVICES, NOW].map((table, i) => ({ id: `f-${i}`, title: '제 자료', empty: '-', source: { kind: 'file', ref: '-', table, show: 'table', row: { text: 'id' } } }))
    writeFileSync(join(dir, BOARD, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: files }))
    const got = freePageCards(dir, { id: BOARD, owner: 'ceo' }, pages).home.sections
    expect(got.map((s) => [s.id, (s as Any).problems?.length > 0, s.source.table])).toEqual(files.map((f) => [f.id, true, undefined]))
  })
})

// ── 화면 ──
let asked: string[] = []
let cards: object[] = []
let rows: Record<string, object[]> = {}
let width = 1050
let watching: { el: Element; tell: () => void }[] = []
let box: HTMLElement
let root: import('react-dom/client').Root
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } })
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms))
const until = async (ok: () => boolean, what: string) => {
  for (let i = 0; i < 800 && !ok(); i++) await nap(5)
  expect([what, ok()]).toEqual([what, true])
}
const dataAsks = () => asked.filter((u) => u.startsWith('/api/data/'))
const $ = (sel: string) => box.querySelector<HTMLElement>(sel)
const all = (sel: string) => [...box.querySelectorAll<HTMLElement>(sel)]
const heads = () => all('.home-card__table thead th').map((x) => x.querySelector('bdi')!.textContent)
const lines = () => all('.home-card__table tbody tr').map((tr) => [...tr.children].map((x) => x.textContent))
const cut = () => $('.home-card__cut')?.textContent ?? ''
const open = async (persona: 'ceo' | 'writer', ...list: object[]) => {
  cards = list.map((c) => ({ weight: 'normal', empty: '빈 카드', mine: true, activity: (c as Any).source.table === 'portal.links' ? 'links' : 'keywords', ...c, source: { ref: '-', ...(c as Any).source } }))
  window.history.pushState(null, '', `${persona === 'writer' ? '/gliam' : '/cns'}/${persona}/b/${BOARD}`)
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
  root = createRoot(box)
  root.render(h(App))
  await until(() => all('[data-card]').length === list.length && !$('main')!.textContent!.includes('읽는 중'), '카드')
}
const resize = async (w: number) => {
  width = w
  watching.forEach((x) => x.tell())
  await nap(20)
}
const capture = (on: boolean) => {
  if (on) window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
  else window.localStorage.removeItem(CAPTURE_KEY)
  window.dispatchEvent(new Event('focus'))
}
const link = (id: number, over: object = {}) => ({ id, url: `https://host${id}.example/`, label: `링크 ${id}`, note: '', labelIds: [], lens: null, origin: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z', ...over })

vi.setConfig({ testTimeout: 30_000 })
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string) => {
    const at = String(url)
    asked.push(at)
    const persona = /owner=(\w+)/.exec(at)?.[1] ?? 'ceo'
    if (at === '/api/portal/personas') return json([])
    if (at === '/api/personas') return json({ personas: [], problems: [] })
    if (at === '/api/situations') return json({ situations: [], problems: [] })
    if (at === '/api/free-pages') return json({ pages: ['ceo', 'writer'].map((owner) => ({ id: BOARD, owner, label: '페이지', order: 0 })).filter((p) => window.location.pathname.includes(p.owner)), problems: [] })
    if (at.startsWith('/api/free-pages/')) return json({ home: { id: BOARD, persona, route: '', title: '페이지', view: 'home', sections: cards, seen: '0'.repeat(64) }, pages: pages.filter((p) => p.persona === 'ceo'), borrowed: [] })
    if (at.startsWith('/api/data/')) {
      const table = decodeURIComponent(at.slice('/api/data/'.length).split(/[?/]/)[0])
      return json(at.includes('/count') ? { count: rows[table]?.length ?? 0 } : (rows[table] ?? []))
    }
    return new Promise<Response>(() => {})
  })
  vi.stubGlobal('ResizeObserver', class {
    mine: (typeof watching)[number][] = []
    constructor(private tell: (entries: never[], me: unknown) => void) {}
    observe(el: Element) {
      if (!el.classList.contains('home-card__table')) return
      const one = { el, tell: () => this.tell([], this) }
      this.mine.push(one)
      watching.push(one)
    }
    unobserve() {}
    disconnect() {
      watching = watching.filter((x) => !this.mine.includes(x))
    }
  })
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.stubGlobal('EventSource', class { addEventListener() {} removeEventListener() {} close() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  for (const k of ['fetch', 'ResizeObserver', 'IntersectionObserver', 'BroadcastChannel', 'EventSource', 'matchMedia']) dom.window[k] = G[k]
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {}, scrollIntoView() {} })
  const size = (own: () => number, rest: number) => ({ configurable: true, get(this: Element) { return this.classList.contains('home-card__table') ? own() : rest } })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', size(() => width, 1052))
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', size(() => 400, 0))
  Element.prototype.getAnimations ??= () => []
})
beforeEach(() => {
  box = document.body.appendChild(document.createElement('div'))
  asked = []
  rows = {}
  width = 1050
  watching = []
})
afterEach(async () => {
  capture(false)
  root?.unmount()
  box.remove()
  window.sessionStorage.clear()
  window.localStorage.clear()
  await nap(5)
})
afterAll(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('값은 제 열 아래에 (HC54)', () => {
  it('가운데 값이 비어도 뒤의 값이 당겨 오지 않고, 딸린 수 0도 제자리다', async () => {
    rows = { 'portal.links': [link(1, { note: '메모 하나' }), link(2)], 'portal.keyword_links': [{ id: 1, linkId: 1 }, { id: 2, linkId: 1 }] }
    await open('ceo', tableOf({ text: 'label', counts: [COUNT], meta: ['note', 'createdAt'] }))
    await until(() => lines().length === 2, '줄')
    expect(heads()).toEqual(['링크 이름', '갈 곳', '키워드', '메모', '저장한 때'])
    const [one, two] = lines()
    expect([one.slice(0, 4), two.slice(0, 4)]).toEqual([['링크 1', 'host1.example', '2', '메모 하나'], ['링크 2', 'host2.example', '0', '']])
    expect([one[4] !== '', one[4]]).toEqual([true, two[4]])
  })
})

describe('키워드의 줄 (#269)', () => {
  const words = (over: object = {}) => card({ kind: 'table', table: 'portal.keywords', row: { text: 'term', meta: ['updatedAt'] }, ...over })
  it('페르소나의 홈에서도 누르면 그 키워드를 펼친 키워드 화면으로 간다. 목록도 표도. 갈무리 보기에는 고리가 없다', async () => {
    rows = { 'portal.keywords': [{ id: 7, term: '낱말 7', labelIds: [], updatedAt: '2026-12-02T00:00:00Z' }] }
    for (const [persona, home] of [['ceo', '/cns/ceo'], ['writer', '/gliam/writer']])
      for (const over of [{}, { show: 'table' }]) {
        await open(persona, words(over))
        const links = () => all('[data-card] :is(.home-card__rows, .home-card__table) a') as HTMLAnchorElement[]
        await until(() => links().length === 1, '고리')
        expect([persona, links()[0].getAttribute('href')]).toEqual([persona, `${home}/keywords?open=7`])
        if (EDITION.capture) {
          capture(true)
          await until(() => links().length === 0, '갈무리 보기')
          capture(false)
        }
        root?.unmount()
      }
  })
})

describe('링크의 갈 곳 (HC55)', () => {
  const SECRET = 'marked-token'
  const bad = [
    link(1, { url: `https://host1.example/p?key=${SECRET}`, origin: 'received' }),
    link(2, { url: `https://user:${SECRET}@host2.example/` }),
    link(3, { url: `https://host3.example/?key=${SECRET}`, label: '' }),
  ]
  it('주소의 물음표 뒤는 href에만 있고, 비밀번호가 든 주소에는 고리가 없고, url은 열로도 숨은 열로도 없다', async () => {
    rows = { 'portal.links': bad }
    await open('ceo', tableOf({ text: 'label', meta: ['url', 'note', 'createdAt'] }))
    await until(() => lines().length === 3, '줄')
    const links = all('.home-card__table a') as HTMLAnchorElement[]
    expect(links.map((a) => [a.getAttribute('href'), a.getAttribute('aria-label'), a.rel, a.target])).toEqual([
      [bad[0].url, '링크 1, host1.example, 받은 링크, 새 탭', 'noopener noreferrer', '_blank'],
      [bad[2].url, 'host3.example, host3.example, 새 탭', 'noopener noreferrer', '_blank'],
    ])
    expect(lines().map((l) => l[1])).toEqual(['host1.example받은', '열 수 없는 주소', 'host3.example'])
    links.forEach((a) => a.removeAttribute('href'))
    expect(box.innerHTML.includes(SECRET)).toBe(false)
    for (const w of [1050, 195]) {
      await resize(w)
      expect([w, heads().includes('주소'), cut().includes('주소')]).toEqual([w, false, false])
    }
  })
  it('첫 열이 주소인 표도 주소를 글로 싣지 않는다', async () => {
    rows = { 'portal.links': bad }
    await open('ceo', tableOf({ text: 'url' }))
    await until(() => lines().length === 3, '줄')
    expect(lines().map((l) => l[0])).toEqual(['host1.example/p', '(비어 있음)', 'host3.example'])
    all('.home-card__table a').forEach((a) => a.removeAttribute('href'))
    expect(box.innerHTML.includes(SECRET)).toBe(false)
  })
  it('고리가 있으면 갈 곳이 늘 보이고, 갈 곳이 설 자리가 없으면 첫 칸은 글이다', async () => {
    rows = { 'portal.links': [link(1), link(2)] }
    await open('ceo', tableOf({ text: 'label', meta: ['labelIds', 'createdAt'] }))
    await until(() => lines().length === 2, '줄')
    for (const w of [1050, 429, 252, 195, 176]) {
      await resize(w)
      expect([w, all('.home-card__table a').length, all('.home-card__table .home-card__place').map((x) => x.textContent)]).toEqual([w, 2, ['host1.example', 'host2.example']])
    }
    await resize(150)
    expect([all('.home-card__table a').length, lines(), cut().includes('갈 곳')]).toEqual([0, [['링크 1'], ['링크 2']], true])
  })
})

describe('칸의 글은 글로만 (HC56)', () => {
  it('방향 바꿈은 드러나고, 태그는 글이고, title이 없고, 긴 메모는 200자까지만 문서에 있다', async () => {
    rows = { 'portal.links': [link(1, { label: '가\u202e나<img src=x onerror=1>', note: `${'메'.repeat(1999)}끝 https://inside.example/`, origin: 'received' })] }
    await open('ceo', tableOf({ text: 'label', meta: ['note'] }))
    await until(() => lines().length === 1, '줄')
    const table = $('.home-card__table')!
    expect([table.querySelectorAll('img').length, table.querySelectorAll('[title]').length, table.querySelectorAll('a').length]).toEqual([0, 0, 1])
    expect([table.outerHTML.includes('\u202e'), lines()[0][0].includes('<img src=x onerror=1>'), [...lines()[0][2]!].length, box.innerHTML.includes('메'.repeat(CELL_MAX))]).toEqual([false, true, CELL_MAX, false])
    expect(all('.home-card__table tbody tr > *').every((x) => x.querySelector('bdi'))).toBe(true)
  })
})

describe('숨은 열과 요청 (HC59)', () => {
  const NOTE = '메모속표식'
  it('숨은 열의 값은 문서에 없고 이름만 남는다. 폭을 열 번 바꿔도 다시 묻지 않는다', async () => {
    rows = { 'portal.links': [link(1, { note: NOTE })] }
    await open('ceo', tableOf({ text: 'label', meta: ['createdAt', 'note'] }))
    await until(() => box.innerHTML.includes(NOTE), '넓은 표')
    const n = asked.length
    await resize(252)
    expect([box.innerHTML.includes(NOTE), heads(), cut()]).toEqual([false, ['링크 이름', '갈 곳'], '넓히면 저장한 때 · 메모'])
    for (const w of [1050, 200, 900, 300, 1050, 176, 100, 600, 252, 1050]) await resize(w)
    expect([box.innerHTML.includes(NOTE), asked.length - n]).toEqual([true, 0])
  })
  it('같은 칸의 목록과 표는 요청이 같다', async () => {
    const row = { text: 'label', counts: [COUNT], meta: ['labelIds', 'createdAt'] }
    rows = { 'portal.links': [link(1)] }
    const got: string[][] = []
    for (const show of [undefined, 'table']) {
      asked = []
      await open('ceo', card({ ...LINKS, row, ...(show && { show }) }))
      await until(() => box.textContent!.includes('링크 1'), '줄')
      got.push(dataAsks().sort())
      root.unmount()
      await nap(20)
    }
    expect([got[1].length > 1, got[1]]).toEqual([true, got[0]])
  })
})

describe('읽기는 주인의 것 하나로 (HC60)', () => {
  it('작가의 페이지: 링크 · 키워드 표와 딸린 것의 링크를 읽는 요청마다 lens=writer. 잇는 표에는 렌즈가 없다 (목록과 같다)', async () => {
    rows = { 'portal.links': [link(1)], 'portal.keywords': [{ id: 7, term: '가마', labelIds: [], createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z' }] }
    await open('writer', tableOf({ text: 'label', counts: [COUNT] }), { ...tableOf({ text: 'term', counts: [{ ...WITH, alive: { field: 'linkId', table: 'portal.links' } }] }, WORDS), id: 'two' })
    await until(() => lines().length === 2, '줄')
    const lensOf = (part: RegExp) => dataAsks().filter((u) => part.test(u)).map((u) => new URL(u, 'http://x').searchParams.get('lens'))
    expect([lensOf(/portal\.(links|keywords)\b/), lensOf(/portal\.keyword_links/)]).toEqual([['writer', 'writer', 'writer'], [null, null]])
  })
})

describe.runIf(EDITION.capture)('갈무리 보기 (HC58)', () => {
  it('이름 · 메모 · 레이블 · 딸린 수의 이름이 문서에 없고, 갈 곳과 고리도 없다. 좁아서 숨은 열의 이름도', async () => {
    rows = {
      'portal.links': [link(1, { label: `${MARK} 링크`, note: `${MARK} 메모`, labelIds: [3], url: 'https://marked-host.example/' })],
      'portal.labels': [{ id: 3, name: `${MARK} 레이블`, position: 0 }],
    }
    const leaks = () => [MARK, 'marked-host'].filter((w) => document.documentElement.outerHTML.includes(w))
    await open('ceo', tableOf({ text: 'label', label: 'labelIds', counts: [{ ...COUNT, label: `${MARK} 수` }], meta: ['note'] }, LINKS, {}))
    await until(() => [`${MARK} 링크`, `${MARK} 레이블`, `${MARK} 메모`, `${MARK} 수`].every((w) => box.textContent!.includes(w)), '켜기 전')
    capture(true)
    await until(() => leaks().length === 0 && lines().length === 1, '가림')
    // 가린 뒤에는 어떤 폭에서도 다시 나오지 않는다
    let seen = 0
    const watch = new dom.window.MutationObserver(() => void (leaks().length && seen++))
    watch.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true })
    for (const w of [300, 150, 1050]) {
      await resize(w)
      expect([w, leaks(), all('.home-card__table a').length, all('.home-card__goes').length, heads().includes('갈 곳'), cut().includes('갈 곳')]).toEqual([w, [], 0, 0, false, false])
    }
    watch.disconnect()
    expect(seen).toBe(0)
  })
})
