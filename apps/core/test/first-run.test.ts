// 첫 화면의 안내와, 갈무리 보기가 없는 판 (이슈 #145, docs/plan/plan-first-run.md 4절 · 10절 1번). 응답 · 글은 지어낸 것이고 DB는 메모리의 내장 DB다
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import { createRow, hasStarted, trashRow } from '../../../packages/db/src/data'
import { links } from '../../../packages/db/src/tables/index'
import { LABS, openLab, TAGS } from './db-lab'

declare const describe: (name: string, fn: () => void) => void
declare const it: ((name: string, fn: () => Promise<void>, timeout?: number) => void) & { each: (rows: object[]) => (name: string, fn: (row: object) => Promise<void>) => void }
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/ceo/company', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.CustomEvent = dom.window.CustomEvent
G.IS_REACT_ACT_ENVIRONMENT = true
G.ResizeObserver = G.window.ResizeObserver = class { observe() {} disconnect() {} }
;(dom.window as Any).Element.prototype.getAnimations = () => []
G.matchMedia = (dom.window as Any).matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
const { createElement: h, useState } = (await import('../node_modules/react/index.js')) as Any
const { createMemoryRouter, RouterProvider } = (await import('react-router')) as Any
const { act, cleanup, fireEvent, render } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const { HomeScreen } = (await import('../src/pages/schema-page/ui/HomeScreen')) as Any
const { announceChange } = await import('../src/entities/page-data')
const { addMemo, WIDGET_MEMO_ID, tellKept } = await import('../src/entities/memo')
const { FocusModeProvider, PersonaListProvider } = (await import('@madeleine/foundry/persona')) as Any
const { MockProvider, useMock, CAPTURE_KEY } = { ...((await import('@madeleine/foundry/lib')) as Any), ...((await import('../../../packages/foundry/src/shared/lib/capture')) as Any) }
const { CaptureShortcut, CaptureToggle } = (await import('@madeleine/foundry/capture-view')) as Any
const { MockToggle } = (await import('@madeleine/foundry/mock-toggle')) as Any

const tick = () => act(() => new Promise((r) => setTimeout(r, 5)))
let asked: string[] = []
let answers: ((v: unknown, status?: number) => void)[] = []
beforeEach(() => {
  answers = []
  dom.window.localStorage.clear()
  asked = []
  dom.window.sessionStorage.clear()
  G.fetch = (url: string) => asked.push(url) && new Promise((ok) => url === '/api/portal/started' && answers.push((v, status = 200) => ok(new Response(JSON.stringify(v), { status }))))
})
afterEach(() => cleanup())
const answer = async (started: unknown, status?: number) => {
  answers.at(-1)!({ started }, status)
  await tick()
}
const open = ({ focus = true, over = {} } = {}) => {
  const persona = { id: 'ceo', base: '/cns/ceo', label: 'CEO', home: '/cns/ceo/company', activities: [] }
  const element = h(MockProvider, over, h(PersonaListProvider, { value: [persona] }, h(FocusModeProvider, { value: { atHome: true, focus, opened: !focus, toggle: () => undefined } }, h(HomeScreen, {}))))
  const ui = render(h(RouterProvider, { router: createMemoryRouter([{ path: '*', element }], { initialEntries: ['/cns/ceo/company'] }) }))
  const $ = (s: string) => ui.container.querySelector(s)
  return { ui, $, guide: () => !!$('[data-first-run]'), starter: () => $('[data-starter]'), field: () => $('#home-memo-text') as HTMLTextAreaElement }
}

describe('첫 화면의 안내', () => {
  it('읽는 동안에는 없다가, 내 것이 하나도 없으면 선다. 초점은 칸에', async () => {
    const p = open()
    expect([p.guide(), p.starter(), answers.length]).toEqual([false, null, 1])
    await answer(false)
    expect([p.guide(), !!p.starter(), document.activeElement === p.field()]).toEqual([true, true, true])
    expect(p.field().placeholder).toBe('주소를 붙여 넣거나, 떠오른 것을 적는다')
  })
  it('링크나 키워드가 있거나, 읽지 못했거나, 답의 꼴이 다르면 없다', async () => {
    for (const [v, status] of [[true, 200], [false, 500], ['', 200], [undefined, 200]] as const) {
      const p = open()
      await answer(v, status)
      expect([v, status, p.guide(), p.starter()]).toEqual([v, status, false, null])
      cleanup()
    }
  })
  it('누구의 것이든 남긴 메모가 있으면 묻지도 않고, 남기는 순간 걷힌다', async () => {
    addMemo(WIDGET_MEMO_ID, '공통 메모')
    open()
    expect(answers.length).toBe(0)
    cleanup()
    dom.window.localStorage.clear()
    const p = open()
    await answer(false)
    act(() => {
      addMemo('ceo', '첫 메모')
      tellKept()
    })
    expect(p.guide()).toBe(false)
  })
  it('링크가 생겼다는 말을 들으면 다시 묻는다', async () => {
    const p = open()
    await answer(false)
    act(() => announceChange('portal.links'))
    expect([p.guide(), answers.length]).toEqual([true, 2])
    await answer(true)
    expect(p.guide()).toBe(false)
  })
  it('연습용 주소는 칸이 비었을 때만 넣고, 초점은 칸으로', async () => {
    const p = open()
    await answer(false)
    fireEvent.change(p.field(), { target: { value: '쓰던 글' } })
    fireEvent.click(p.starter())
    expect(p.field().value).toBe('쓰던 글')
    fireEvent.change(p.field(), { target: { value: '' } })
    p.starter().focus()
    fireEvent.click(p.starter())
    expect([p.field().value, document.activeElement === p.field()]).toEqual(['https://example.com/slow-mornings 주말에 읽기 #읽을거리', true])
  })
  it('펼친 홈에도 선다. 초점은 주지 않는다', async () => {
    const p = open({ focus: false })
    expect([p.guide(), answers.length]).toEqual([false, 1])
    await answer(false)
    expect([p.guide(), !!p.starter(), !!p.$('[data-see-sample]'), document.activeElement === document.body]).toEqual([true, true, true, true])
    await act(() => announceChange('portal.links'))
    await answer(true)
    expect(p.guide()).toBe(false)
  })
  it('갈무리 보기에서는 묻지 않는다', async () => {
    open({ over: { forceSeed: 1 } })
    open({ focus: false, over: { forceSeed: 1 } })
    expect(answers.length).toBe(0)
  })
})

describe('예시로 채운 홈', () => {
  const PEOPLE = ['ceo', 'writer', 'parent'].map((id) => ({ id, base: `/cns/${id}`, label: id.toUpperCase(), home: `/cns/${id}/home`, activities: [] }))
  const peeks: string[] = []
  const Stage = ({ start }: Any) => {
    const [focus, setFocus] = useState(!start.open)
    const peek = (to: string) => {
      peeks.push(to)
      setFocus(to === 'end' && !start.open)
    }
    return h(PersonaListProvider, { value: PEOPLE.filter((p) => p.id !== start.without) }, h(FocusModeProvider, { value: { atHome: true, focus, opened: !focus, toggle: () => setFocus((f: boolean) => !f), peek } }, h(HomeScreen, {})))
  }
  const show = async (start: object = {}) => {
    peeks.length = 0
    const { container } = render(h(RouterProvider, { router: createMemoryRouter([{ path: '*', element: h(MockProvider, null, h(Stage, { start })) }], { initialEntries: ['/cns/ceo/home'] }) }))
    await answer(false)
    const $ = (s: string) => container.querySelector(s)
    fireEvent.click($('[data-see-sample]'))
    await tick()
    return { container, $, cards: () => [...container.querySelectorAll('.home-card')].map((c: Any) => c.dataset.card), field: () => $('#home-memo-text') }
  }

  it('카드마다 딱지 · 눌리는 것도 고치기도 없음 · 자료를 묻지 않음 · 저장소에 남는 것 없음', async () => {
    const p = await show()
    expect([peeks, p.cards(), document.activeElement === p.$('[data-sample-end]')]).toEqual([['start'], ['links', 'keywords'], true])
    const seen = () => [p.container.querySelectorAll('.home-card').length === p.container.querySelectorAll('.home-card__sample').length, p.container.querySelectorAll('.home-card a, .home-card button').length, p.$('[data-begin]')]
    expect([p.$('[data-sample]').textContent.includes('저장된 것이 아니다'), ...seen()]).toEqual([true, true, 0, null])
    for (const [who, cards, word] of [['writer', ['books', 'published', 'links'], '유리병 속의 항구'], ['parent', ['meals', 'shopping'], '버섯전골']] as const) {
      fireEvent.click(p.$(`[data-sample-who=${who}]`))
      expect([p.cards(), p.container.textContent.includes(word), p.container.textContent.includes('보이는 것만'), ...seen()]).toEqual([cards, true, false, true, 0, null])
    }
    expect([[...new Set(asked)], dom.window.localStorage.length, dom.window.sessionStorage.length]).toEqual([['/api/portal/started'], 0, 0])
  })
  it.each([{}, { open: true }])('걷으면 첫 화면으로, 초점과 쓰던 글은 칸에 (%o)', async (start: object) => {
    const p = await show(start)
    fireEvent.change(p.field(), { target: { value: '쓰던 글' } })
    fireEvent.click(p.$('[data-sample-end]'))
    await tick()
    expect([p.$('[data-sample]'), p.cards(), !!p.$('[data-first-run]'), document.activeElement === p.field(), p.field().value, peeks.at(-1)]).toEqual([null, [], true, true, '쓰던 글', 'end'])
  })
  it('내 것이 생기면 저절로 걷히고 펼친 채로 남는다 — 메모 · 링크', async () => {
    const p = await show()
    act(() => {
      addMemo('ceo', '첫 메모')
      tellKept()
    })
    expect([p.$('[data-sample]'), p.$('[data-first-run]'), peeks]).toEqual([null, null, ['start', 'keep']])
    cleanup()
    dom.window.localStorage.clear()
    const q = await show()
    act(() => announceChange('portal.links'))
    await answer(true)
    expect([q.$('[data-sample]'), peeks]).toEqual([null, ['start', 'keep']])
  })
  it('집중 모드로 접어도 걷힌다. 그 판에 없는 페르소나는 고르지 못한다', async () => {
    const p = await show({ without: 'writer' })
    expect([...p.container.querySelectorAll('[data-sample-who]')].map((b: Any) => b.dataset.sampleWho)).toEqual(['ceo', 'parent'])
    fireEvent.click(p.$('[data-focus-toggle]'))
    await tick()
    fireEvent.click(p.$('[data-focus-toggle]'))
    await tick()
    expect(p.$('[data-sample]')).toBe(null)
  })
  it('예시의 주소는 비워 둔 이름뿐이다', async () => {
    const { sampleRows, sampleView } = await import('../src/pages/schema-page/model/sample')
    const places = ['ceo', 'writer', 'parent'].flatMap((w) => sampleView(w).sections.flatMap((s) => sampleRows(w, s.id).flatMap((r) => (r.go?.kind === 'web' ? [r.go.place] : []))))
    expect([places.length > 0, places.filter((x) => !/^example\.(com|org|net)$/.test(x))]).toEqual([true, []])
  })
})

describe('우리만 아는 말', () => {
  it('문서 · 이슈를 가리키는 괄호만 뺀다', async () => {
    const { withoutRefs } = await import('../../../packages/foundry/src/shared/lib/terms')
    expect(['보인다 (plan-some.md 19-6 · 20-4)', '온 뒤 (docs/spec/spec-x.md 5절). 그때까지는', '자리 (#30) 가', '괄호 (그대로) 둔다'].map(withoutRefs)).toEqual(['보인다', '온 뒤. 그때까지는', '자리 가', '괄호 (그대로) 둔다'])
  })
})

describe('갈무리 보기가 없는 판 (MockProvider off)', () => {
  it('앞서 켜 둔 기억이 있어도 끔이고, 단추 둘과 단축키가 없다', async () => {
    dom.window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    let now: Any
    const Read = () => ((now = useMock()), null)
    const draw = (off: boolean) => h(MockProvider, { off }, h(CaptureShortcut), h(CaptureToggle), h(MockToggle), h(Read))
    const ui = render(draw(true))
    const press = () => ['metaKey', 'ctrlKey'].map((k) => fireEvent.keyDown(document.body, { code: 'Period', shiftKey: true, [k]: true }))
    expect([now.on, now.available, ui.container.innerHTML, press()]).toEqual([false, false, '', [true, true]]) // true = 막지 않고 지나갔다
    act(() => now.toggle())
    expect(now.on).toBe(false)
    ui.rerender(draw(false))
    expect([now.available, ui.container.querySelectorAll('button').length, press().filter((x) => !x).length]).toEqual([true, 2, 1])
  })
})

describe('넣은 적이 있나 (서버)', () => {
  it('링크 · 키워드가 하나도 없을 때만 거짓. 휴지통에 있는 것도 센다', async () => {
    const db = await openLab(LABS[0], 'first_run')
    try {
      await db.apply(TAGS)
      expect(await hasStarted(db.owner.db)).toBe(false)
      const page = { id: 'p', persona: 'ceo', route: 'keywords', title: '', view: 'list', source: { table: 'portal.keywords' }, cells: [{ key: 'term', label: '', type: 'text' }] }
      const row = await createRow(db.owner.db, [page as never], 'portal.keywords', { term: '가마' })
      await trashRow(db.owner.db, 'portal.keywords', Number(row.id))
      expect(await hasStarted(db.owner.db)).toBe(true)
      await db.owner.sql.unsafe('truncate portal.keywords, portal.links restart identity cascade')
      await db.owner.db.insert(links).values({ url: 'https://mock.example/a' })
      expect(await hasStarted(db.owner.db)).toBe(true)
    } finally {
      await db.drop()
    }
  }, 60_000)
})
