// 메모 칸의 "알아본 것"과 홈의 링크 줄을 화면으로 (이슈 #127 · #145, docs/security/security-link-capture.md LC3 · LC8 · LC12 ~ LC16). 응답은 모두 지어낸 것이다
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/memo', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.CustomEvent = dom.window.CustomEvent
G.IS_REACT_ACT_ENVIRONMENT = true
const { createElement: h } = (await import('../node_modules/react/index.js')) as Any
const { MemoryRouter } = (await import('react-router')) as Any
const { act, cleanup, fireEvent, render, waitFor } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const { MemoPad } = (await import('../src/widgets/memo-pad')) as Any
const { HomeTableSection } = (await import('../src/pages/schema-page/ui/HomeTableSection')) as Any
const { CardFace } = (await import('../src/widgets/persona-home/ui/CardFace')) as Any
const { announceChange } = await import('../src/entities/page-data')
const { MockProvider } = (await import('@madeleine/foundry/lib')) as Any
const { PersonaListProvider } = (await import('@madeleine/foundry/persona')) as Any

const ROAD = '/api/data/portal.links/capture'
const A = 'https://mock.example/a'
const planOf = (over: object = {}) => ({ how: 'new', why: null, url: A, place: 'mock.example', id: null, name: '', note: '', labels: [], fresh: [], situationIds: [], was: null, left: [], risky: false, ...over })
const tick = (ms = 0) => act(() => new Promise((r) => setTimeout(r, ms)))

type Call = { path: string; body: Any; signal?: AbortSignal; answer: (v: unknown, status?: number) => Promise<void>; drop: () => Promise<void> }
let calls: Call[] = []
let rows: Any[] = []
beforeEach(() => {
  calls = []
  dom.window.localStorage.clear()
  G.fetch = (url: string, init: Any = {}) => {
    if (!url.startsWith(ROAD)) return Promise.resolve(new Response(JSON.stringify(rows), { status: 200 }))
    return new Promise((ok, fail) => {
      calls.push({
        path: url.slice(ROAD.length),
        body: JSON.parse(init.body),
        signal: init.signal,
        answer: async (v, status = 200) => {
          ok(new Response(JSON.stringify(v), { status }))
          await tick()
          await tick()
        },
        drop: async () => {
          fail(new Error('끊김'))
          await tick()
        },
      })
    })
  }
})
afterEach(() => cleanup())

const FOCUS = { recent: { rows: 0, all: '/cns/memo' } } // 집중 모드: 자리를 늘 비워 둔다
const open = (props: object = {}) => {
  const saved: boolean[] = []
  const ui = render(h(MemoryRouter, null, h('h1', { id: 't' }, '메모'), h(MemoPad, { persona: 'ceo', id: 'x', labelledBy: 't', onLink: (first: boolean) => saved.push(first), ...props })))
  const field = () => ui.container.querySelector('#x') as HTMLTextAreaElement
  return { ui, saved, field, type: (v: string) => fireEvent.change(field(), { target: { value: v } }), save: () => ui.container.querySelector('[data-offer-save]'), undo: () => ui.container.querySelector('[data-offer-undo]'), said: () => ui.container.querySelector('.link-offer').textContent as string }
}

describe('무엇을 언제 보내나 (LC3)', () => {
  it('주소 없는 글 · 주소 둘 · 한도를 넘은 글은 보내지 않는다', async () => {
    const p = open()
    for (const t of ['그냥 쓰는 메모 #태그', 'https://a.example https://b.example', `${A} ${'가'.repeat(6000)}`]) {
      p.type(t)
      await tick(350)
    }
    expect([calls.length, p.said().includes('글이 길어'), p.save()]).toEqual([0, true, null])
  })
  it('붙여 넣으면 바로, 치는 동안에는 멈춘 뒤 한 번만. 앞 요청은 끊고 늦은 답은 버린다', async () => {
    const p = open()
    p.type(A)
    await tick(5)
    expect(calls.map((c) => [c.path, c.body])).toEqual([['/look', { text: A }]])
    for (const t of [' ', ' 가', ' 가마']) p.type(A + t)
    await tick(350)
    expect([calls.length, calls[1].body.text, calls[0].signal!.aborted]).toEqual([2, `${A} 가마`, true])
    await calls[1].answer({ plan: planOf({ name: '가마' }), seal: 's2' })
    await calls[0].answer({ plan: planOf({ name: '늦은 답' }), seal: 's1' })
    expect([p.said().includes('이름 가마'), p.said().includes('늦은')]).toEqual([true, false])
    p.type(`${A} 가마터`)
    expect(p.save()).toBe(null)
  })
  it('한글을 짜 맞추는 중에는 보내지 않는다', async () => {
    const p = open()
    fireEvent.compositionStart(p.field())
    p.type(`${A} 읽`)
    await tick(350)
    expect(calls.length).toBe(0)
    fireEvent.compositionEnd(p.field())
    await tick(350)
    expect(calls.length).toBe(1)
  })
})

describe('저장 · 되돌리기 (LC8 · LC11 · LC12)', () => {
  const seen = async (text: string, plan: object = {}, props: object = {}) => {
    const p = open(props)
    p.type(text)
    await tick(5)
    await calls[0].answer({ plan: planOf(plan), seal: 's' })
    return p
  }
  it('본 글과 봉인을 보내고, 된 것을 본 뒤에 칸을 비운다. 초점은 되돌리기로, 되돌리면 글과 초점이 칸으로', async () => {
    const p = await seen(A)
    p.save().focus()
    act(() => {
      const button = p.save()
      button.click()
      button.click()
    })
    expect([calls.length, calls[1].body, p.field().value]).toEqual([2, { text: A, seal: 's' }, A])
    await calls[1].answer({ result: 'saved', receipt: 'r', first: true })
    expect([p.field().value, p.saved, document.activeElement === p.undo()]).toEqual(['', [true], true])
    fireEvent.click(p.undo())
    expect([calls[2].path, calls[2].body]).toEqual(['/undo', { receipt: 'r' }])
    await calls[2].answer({ result: 'undone', how: 'new', kept: 1 })
    expect([p.field().value, document.activeElement === p.field(), p.said().includes('휴지통으로 옮겼다. 새로 만든 레이블 1개는 남아 있다')]).toEqual([A, true, true])
  })
  it('저장하는 사이 글이 바뀌었거나 옮기지 못한 글이 있으면 비우지 않는다', async () => {
    const p = await seen(A)
    fireEvent.click(p.save())
    p.type('새로 쓰는 글')
    await calls[1].answer({ result: 'saved', receipt: 'r', first: false })
    expect(p.field().value).toBe('새로 쓰는 글')
    cleanup()
    calls = []
    dom.window.localStorage.clear()
    const q = await seen(`${A} 이름`, { how: 'had', was: { name: '옛', note: '', received: false, labels: [] }, fresh: ['새'], left: ['이름은 옮기지 않는다'] })
    fireEvent.click(q.save())
    await calls[1].answer({ result: 'saved', receipt: 'r', first: false })
    await tick(350)
    expect([q.field().value, calls.length, !!q.undo()]).toEqual([`${A} 이름`, 2, true])
  })
  it('되돌릴 때 칸에 새 글이 있으면 덮지 않는다', async () => {
    const p = await seen(A, {}, FOCUS)
    fireEvent.click(p.save())
    await calls[1].answer({ result: 'saved', receipt: 'r', first: false })
    p.type('새 메모')
    fireEvent.click(p.undo())
    await calls[2].answer({ result: 'undone', how: 'new', kept: 0 })
    expect([p.field().value, p.said().includes('새 글이 있어'), p.said().includes(`앞의 글 ${A}`)]).toEqual(['새 메모', true, true])
  })
  it('되돌리는 답이 끊겨도 다시 누를 수 있고, 이미 되돌린 것이면(gone) 친 글을 칸에 돌려준다', async () => {
    for (const fresh of ['', '새 메모']) {
      const p = await seen(A, {}, FOCUS)
      fireEvent.click(p.save())
      await calls[1].answer({ result: 'saved', receipt: 'r', first: false })
      fireEvent.click(p.undo())
      await calls[2].drop()
      await tick()
      expect([p.field().value, p.said().includes('다시 누르거나')]).toEqual(['', true])
      if (fresh) p.type(fresh)
      fireEvent.click(p.undo())
      expect(calls[3].body).toEqual({ receipt: 'r' })
      await calls[3].answer({ result: 'gone' })
      expect([p.field().value, p.said().includes('이미 되돌렸거나'), p.said().includes(`앞의 글 ${A}`)]).toEqual([fresh || A, true, !!fresh])
      cleanup()
      calls = []
      dom.window.localStorage.clear()
    }
  })
  it('403 · 500 · 끊김 · 꼴이 다른 답: 글은 그대로이고 서버의 글을 옮기지 않는다', async () => {
    for (const fail of [(c: Call) => c.answer({ detail: '서버의 까닭' }, 403), (c: Call) => c.answer({ detail: '서버의 까닭' }, 500), (c: Call) => c.drop(), (c: Call) => c.answer({ result: 'saved' })]) {
      const p = await seen(A)
      fireEvent.click(p.save())
      await fail(calls[1])
      expect([p.field().value, p.said().includes('칸에 그대로'), p.said().includes('서버의'), p.saved, window.location.search, document.title.includes('mock')]).toEqual([A, true, false, [], '', false])
      cleanup()
      calls = []
      dom.window.localStorage.clear()
    }
  })
  it('그사이 바뀌었으면 새 계획을 보이고, 저절로 다시 보내지 않는다', async () => {
    const p = await seen(A)
    fireEvent.click(p.save())
    await calls[1].answer({ result: 'changed', plan: planOf({ name: '바뀐 것' }), seal: 's2' })
    expect([calls.length, p.said().includes('다시 보고 누른다'), p.said().includes('바뀐 것')]).toEqual([2, true, true])
    fireEvent.click(p.save())
    expect(calls[2].body.seal).toBe('s2')
  })
  it('더할 것이 없으면 단추가 없다. 주소 · 이름 · 메모는 줄이지 않고 다 보인다', async () => {
    const p = await seen(A, { how: 'had', was: { name: '옛', note: '', received: true, labels: [] } })
    expect([p.save(), p.said().includes('이미 저장한 링크다'), p.said().includes('받은')]).toEqual([null, true, true])
    cleanup()
    calls = []
    dom.window.localStorage.clear()
    const note = '가'.repeat(499) + '끝'
    const q = await seen(`${A}\n${note}`, { note, risky: true })
    expect([q.said().includes(note), q.said().includes(`주소 ${A}`), q.said().includes('넓게 읽힌다'), q.said().includes('되돌려도')]).toEqual([true, true, true, true])
  })
})

describe('목록의 자리를 빌려 설 때', () => {
  const kept = (ui: Any) => ui.container.querySelector('.memo-pad__list button, .memo-pad__list a, .memo-pad__list section') ?? ui.container.querySelector('.memo-pad__list')
  const state = (ui: Any) => ui.container.querySelector('.link-offer').dataset.state
  const leave = async (el: Element) => {
    fireEvent.pointerDown(el)
    fireEvent.focusIn(el) // 누르면 떼기 전에 초점부터 옮겨 간다
    const during = document.querySelector('.link-offer')!.getAttribute('data-state')
    fireEvent.pointerUp(el)
    await tick(5)
    return during
  }
  it('집중 모드에서만 자리를 비워 둔다. 칸에서 Tab 한 번에 닿게 DOM에서는 단추 줄보다 앞이다', async () => {
    const p = open(FOCUS)
    expect(p.ui.container.querySelector('.link-offer').dataset.over).toBe(undefined)
    cleanup()
    const q = open()
    const box = q.ui.container.querySelector('.link-offer')
    expect([box.dataset.over, box.dataset.state, box.nextElementSibling.className]).toEqual(['true', undefined, 'memo-pad__bar'])
  })
  it('칸을 떠나면 걷히고(누르는 동안에는 그대로) 돌아오면 다시 선다. 떠나 있는 동안에는 묻지 않는다', async () => {
    const p = open()
    p.type(A)
    await tick(5)
    await calls[0].answer({ plan: planOf(), seal: 's' })
    expect(state(p.ui)).toBe('offer')
    expect([await leave(document.body), state(p.ui)]).toEqual(['offer', undefined])
    act(() => p.field().blur())
    act(() => p.field().focus())
    expect([state(p.ui), calls.length]).toEqual(['offer', 1])
    await leave(p.ui.container.querySelector('.link-offer__text'))
    expect(state(p.ui)).toBe('offer')
    await leave(document.body)
    p.type(`${A}/b`)
    await tick(350)
    expect(calls.length).toBe(1)
  })
  it('메뉴를 폈다 닫아도 남는다: Esc · 단추를 다시 · 빈 곳을 눌러. 닫은 뒤에 다른 곳으로 가면 걷힌다 (#248)', async () => {
    const pad = (menu: boolean) => h(MemoryRouter, null, h('h1', { id: 't' }, '메모'), h('button', { id: 'badge', 'aria-haspopup': 'menu' }, '배지'), h('a', { id: 'away', href: '#' }, '다른 곳'), menu && h('div', { role: 'menu', tabIndex: -1 }, h('button', { role: 'menuitem' }, '하나')), h(MemoPad, { persona: 'ceo', id: 'x', labelledBy: 't' }))
    for (const way of ['Esc', '빈 곳'] as const) {
      const ui = render(pad(false))
      const $ = (s: string) => ui.container.querySelector(s)
      act(() => $('#x').focus())
      fireEvent.change($('#x'), { target: { value: A } })
      await tick(5)
      await calls[0].answer({ plan: planOf(), seal: 's' })
      act(() => $('#badge').focus())
      await leave($('#badge'))
      ui.rerender(pad(true))
      act(() => $('[role=menu]').focus())
      expect([way, '폈다', state(ui)]).toEqual([way, '폈다', 'offer'])
      if (way === 'Esc') act(() => $('#badge').focus())
      else {
        act(() => (document.activeElement as HTMLElement).blur())
        fireEvent.pointerDown(document.body)
        fireEvent.pointerUp(document.body)
        await tick(5)
      }
      ui.rerender(pad(false))
      expect([way, '닫았다', state(ui), !!$('[data-offer-save]')]).toEqual([way, '닫았다', 'offer', true])
      if (way === 'Esc') act(() => $('#away').focus())
      else await leave(document.body)
      expect([way, '떠났다', state(ui)]).toEqual([way, '떠났다', undefined])
      cleanup()
      calls = []
      dom.window.localStorage.clear()
    }
  })
  it('펼친 홈을 단추로 접어도(집중 모드) 다시 묻는다 — 떼고 난 뒤의 늦은 판정이 새 자리를 덮지 않는다', async () => {
    const pad = (rows: number) => h(MemoryRouter, null, h('h1', { id: 't' }, '메모'), h('button', { id: 'fold' }, '집중 모드'), h(MemoPad, { persona: 'ceo', id: 'x', labelledBy: 't', recent: { rows, all: '/cns/memo' } }))
    const ui = render(pad(3))
    const fold = ui.container.querySelector('#fold')
    fireEvent.pointerDown(fold)
    fireEvent.pointerUp(fold)
    ui.rerender(pad(0)) // 누름(click)이 자리를 바꾼다
    await tick(20)
    fireEvent.change(ui.container.querySelector('#x'), { target: { value: A } })
    await tick(5)
    expect(calls.map((c) => c.path)).toEqual(['/look'])
  })
  it('저장한 뒤의 안내는 떠나도 남고, 글을 치기 시작하거나 목록으로 가면 걷힌다', async () => {
    for (const end of ['친다', '목록']) {
      const p = open()
      p.type(A)
      await tick(5)
      await calls[0].answer({ plan: planOf(), seal: 's' })
      fireEvent.click(p.save())
      await calls[1].answer({ result: 'saved', receipt: 'r', first: false })
      await leave(document.body)
      expect([end, state(p.ui), p.said().includes('링크로 저장했다')]).toEqual([end, 'done', true])
      if (end === '친다') p.type('새')
      else await leave(kept(p.ui))
      expect([end, state(p.ui)]).toEqual([end, undefined])
      cleanup()
      calls = []
      dom.window.localStorage.clear()
    }
  })
})

describe('홈의 줄 (LC13 ~ LC16)', () => {
  const card = { id: 'links', title: '링크', source: { kind: 'table', ref: '', table: 'portal.links', row: { text: 'label', meta: ['url', 'createdAt'] } }, empty: '' }
  const page = { cells: [{ key: 'url', label: '', type: 'text' }, { key: 'label', label: '', type: 'text' }] }
  const row = (id: number, url: string, over: object = {}) => ({ id, url, label: `이름 ${id}`, origin: 'hand', createdAt: '2026-12-19T01:00:00Z', ...over })
  const show = async ({ height = 6, still = false, seed, lens, c = card }: { height?: number; still?: boolean; seed?: number; lens?: string; c?: Any } = {}) => {
    const body = h(HomeTableSection, { section: c, page, today: '2026-12-19', fit: 9, show: (state: Any) => h(CardFace, { c, h: height, state, still, lens, screenName: String, head: (x: Any) => x }) })
    const ui = render(h(MemoryRouter, null, h(PersonaListProvider, { value: [{ id: 'ceo', base: '/cns/ceo' }] }, seed === undefined ? body : h(MockProvider, { forceSeed: seed }, body))))
    await waitFor(() => expect(ui.container.querySelector('li')).toBeTruthy())
    return ui.container as HTMLElement
  }
  const links = (el: HTMLElement) => [...el.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.target, a.rel, a.getAttribute('aria-label')])

  it('웹은 새 탭, 앱은 rel만. 열 수 없는 주소는 글로. 받은 것은 "받은"이 함께 보인다', async () => {
    rows = [row(1, 'https://mock.example/a'), row(2, 'javascript:alert(1)'), row(3, 'https://u:p@mock.example/'), row(4, 'https://xn--80ak6aa92e.example/', { origin: 'received' }), row(5, 'https://аррӏе.example/'), row(6, 'obsidian://open?vault=mock&file=a')]
    const el = await show()
    const REL = 'noopener noreferrer'
    expect(links(el).slice(0, 2)).toEqual([
      ['https://mock.example/a', '_blank', REL, '이름 1, mock.example, 새 탭'],
      ['https://xn--80ak6aa92e.example/', '_blank', REL, '이름 4, xn--80ak6aa92e.example, 받은 링크, 새 탭'],
    ])
    expect(links(el)[2][3]).toContain('xn--')
    expect(links(el)[3]).toEqual(['obsidian://open?vault=mock&file=a', '', REL, '이름 6, 앱 · Obsidian'])
    const items = [...el.querySelectorAll('li')]
    expect([items.length, links(el).length, items[3].textContent!.includes('받은'), el.textContent!.includes('u:p'), el.textContent!.includes('javascript')]).toEqual([6, 4, true, false, false])
    expect(items.every((li) => li.querySelector('.home-card__place'))).toBe(true)
  })
  it('이 앱의 화면으로 가는 줄: 줄 전체가 고리 하나. 고치는 중에는 글로 선다 (#248)', () => {
    G.ResizeObserver ??= class { observe() {} disconnect() {} }
    const c = { id: 'words', title: '키워드', source: { kind: 'table', ref: '', table: 'portal.keywords', row: { text: 'term' } }, empty: '' }
    const state = { status: 'ready', count: 1, at: new Date(), rows: [{ id: 1, text: '가마', meta: ['링크 2'], to: '/cns/ceo/keywords?open=1' }] }
    const draw = (still: boolean) => render(h(MemoryRouter, null, h(CardFace, { c, h: 3, state, still, screenName: String, head: (x: Any) => x }))).container as HTMLElement
    expect([...draw(false).querySelectorAll('li a')].map((a) => [a.getAttribute('href'), a.getAttribute('aria-label')])).toEqual([['/cns/ceo/keywords?open=1', '가마, 링크 2']])
    cleanup()
    const el = draw(true)
    expect([el.querySelectorAll('a').length, el.querySelector('li')!.textContent]).toEqual([0, '가마링크 2'])
  })
  it('이름 없는 링크는 호스트와 길 — 물음과 조각은 빼고 %는 풀지 않는다', async () => {
    rows = [row(1, 'https://mock.example/slow%E2%80%AE?token=1#x', { label: '' })]
    expect((await show()).querySelector('li .home-card__name')!.textContent).toBe('mock.example/slow%E2%80%AE')
  })
  it('고치는 중에는 고리가 없다 · 자리가 모자라면 글로만 · 들어가는 줄만 그린다', async () => {
    rows = [1, 2, 3, 4].map((n) => row(n, `https://mock.example/${n}`))
    expect(links(await show({ still: true })).length).toBe(0)
    cleanup()
    expect(links(await show({ height: 2 })).length).toBe(1)
    cleanup()
    expect(links(await show({ height: 3 })).length).toBe(3)
    cleanup()
    const tight = await show({ height: 2, lens: '작가에게 보이는 것만', c: { ...card, keyword: { id: 1, term: '가마' } } })
    expect([links(tight).length, !!tight.querySelector('[data-links]')]).toEqual([0, false])
  })
  it('갈무리 보기: 고리도 호스트도 없다 — 이름 없는 링크도', async () => {
    rows = [row(1, 'https://secret-host.example/a', { label: '' }), row(2, 'https://secret-host.example/b')]
    const el = await show({ seed: 42 })
    expect([el.querySelectorAll('a').length, el.outerHTML.includes('secret-host'), el.textContent!.includes('이름 2'), el.textContent!.includes('비어 있음')]).toEqual([0, false, false, false])
  })
  it('링크가 바뀌었다는 말을 들으면 그 자리에서 다시 읽는다 — 읽는 동안 앞의 줄이 남는다', async () => {
    rows = [row(1, 'https://mock.example/1')]
    const el = await show()
    rows = [row(2, 'https://mock.example/2'), ...rows]
    act(() => announceChange('portal.links'))
    expect(el.querySelectorAll('li').length).toBe(1)
    await waitFor(() => expect(el.querySelectorAll('li').length).toBe(2))
  })
})

// 안내가 없을 때 투명한 칸이 남으면 그 아래의 첫 메모 · 되돌리기 · 모두 보기가 눌리지 않는다 (2026-12-27)
test('안내가 없으면 빌린 자리의 칸은 높이가 0이다: 최소 높이도 지운다', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(new URL('../src/widgets/link-offer/ui/link-offer.css', import.meta.url), 'utf8')
  const rule = css.match(/\.link-offer\[data-over\]:not\(\[data-state\]\) \.link-offer__box \{([^}]*)\}/)?.[1]
  expect(rule).toMatch(/(^|[ ;])height: 0;/)
  expect(rule).toMatch(/min-height: 0;/)
})
