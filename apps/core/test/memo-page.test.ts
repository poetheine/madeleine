// 메모 화면의 주소 시험 (docs/spec/spec-memo-page.md 4절): 셸 안 · ?only=memo · 넘김 · 이 값을 받는 화면. 글은 목업이다
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/ceo/memo', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
const asked: string[] = []
G.fetch = (path: unknown) => (asked.push(String(path)), new Promise(() => {}))
const { createElement: h, Fragment } = (await import('../node_modules/react/index.js')) as Any
const { MemoryRouter, Route, Routes, useLocation, useNavigationType } = (await import('react-router')) as Any
const { act, cleanup, render } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const { MockProvider } = (await import('@madeleine/foundry/lib')) as Any
const { PersonaListProvider } = (await import('@madeleine/foundry/persona')) as Any
const { addMemo, WIDGET_MEMO_ID, writeDraft } = (await import('../src/entities/memo')) as Any
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture')
const { TAB_KEY } = await import('../../../packages/foundry/src/shared/persona/tab')
const { PERSONAS } = (await import('../src/app/personas')) as Any
const { ALWAYS } = (await import('../src/app/always')) as Any
const { assemble } = (await import('../src/app/assembly')) as Any
const { LIST } = (await import('../src/app/parts')) as Any
const { aloneAt } = (await import('../src/app/alone')) as Any
const { MemoHop } = (await import('../src/app/hops')) as Any
const { MemoPage } = (await import('../src/pages/memo')) as Any

const L = dom.window.localStorage
const Where = () => {
  const { pathname, search } = useLocation()
  return h('output', { 'data-type': useNavigationType() }, pathname + search)
}
const draw = (at: string, el: Any) => render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(MemoryRouter, { initialEntries: [at] }, el)))).container as HTMLElement
afterEach(() => {
  cleanup()
  L.clear()
  dom.window.sessionStorage.clear()
})

describe('?only=', () => {
  it('memo면 셸 없이, 모르는 값 · 빈 값 · 대문자 · 없는 값이면 셸 안으로. 모든 Lens에서 같다', () => {
    for (const { base } of PERSONAS) expect([base, !!aloneAt(base, `${base}/memo`, '?only=memo')]).toEqual([base, true])
    for (const q of ['', '?only=', '?only=Memo', '?only=write', '?only=anything', '?plain', '?memo']) expect([q, aloneAt('/cns/ceo', '/cns/ceo/memo', q)]).toEqual([q, null])
  })
  it('선언에 적지 않은 화면은 받지 않는다', () => {
    for (const p of ['/cns/ceo/keywords', '/cns/ceo/trash', '/cns/ceo/company', '/cns/ceo/memo/x', '/cns/memo']) expect([p, aloneAt('/cns/ceo', p, '?only=memo')]).toEqual([p, null])
  })
  it('셸 밖인 줄에 적으면 어긋난 것이다', () => {
    const wrong = { ...ALWAYS, entrance: { screens: [{ id: 'root', path: '/', name: '지어낸 화면', shell: false, why: '시험', alone: { only: 'x', element: null } }] } }
    expect(assemble(LIST, wrong).problems).toEqual(['「entrance」의 /: 셸 밖인 줄에 alone이 있다'])
  })
})

describe('/cns/memo', () => {
  it('이 탭의 페르소나의 메모로 셸 없이, 기록을 남기지 않고 넘긴다', () => {
    for (const [id, to] of [['ceo', '/cns/ceo/memo?only=memo'], ['parent', '/cns/parent/memo?only=memo']]) {
      dom.window.sessionStorage.setItem(TAB_KEY, id)
      const el = draw('/cns/memo', h(Fragment, null, h(Routes, null, h(Route, { path: '/cns/memo', element: h(MemoHop) }), h(Route, { path: '*', element: null })), h(Where)))
      expect([el.querySelector('output')!.textContent, el.querySelector('output')!.dataset.type]).toEqual([to, 'REPLACE'])
      cleanup()
    }
  })
})

describe('화면', () => {
  const page = (alone = false, at = '/cns/ceo/memo') => draw(at, h(MemoPage, { alone }))
  it('주소의 페르소나의 글 · 탭 제목 · 쓰다 만 글. 셸이 없을 때만 가리기와 나가는 고리', () => {
    writeDraft('ceo', '쓰다 만 것')
    addMemo('ceo', '대표의 글')
    addMemo(WIDGET_MEMO_ID, '서랍의 글')
    addMemo('parent', '부모의 글')
    for (const alone of [false, true]) {
      const el = page(alone, `/cns/ceo/memo${alone ? '?only=memo' : ''}`)
      expect([(document.getElementById('memo-text') as Any).value, el.textContent!.includes('되살렸다'), el.querySelectorAll('.memo-row').length, document.title]).toEqual(['쓰다 만 것', true, 2, `메모 · ${PERSONAS.find((p: Any) => p.id === 'ceo').label}`])
      expect([el.querySelectorAll('main, h1').length, [...el.querySelectorAll('a')].map((a) => a.getAttribute('href')), el.textContent!.includes('가리기')]).toEqual(alone ? [2, ['/cns/ceo/memo'], true] : [0, [], false])
      cleanup()
    }
  })
  it('이 탭의 페르소나가 바뀐 뒤 처음 열면 한 줄로 알린다', () => {
    page()
    cleanup()
    expect(page(false, '/cns/parent/memo').querySelector('[data-memo-switched]')?.textContent).toContain('이 탭의 페르소나가 바뀌었다')
  })
  it('갈무리 보기: 글 · 개수 · 칸 · 요청이 0이고, 가리기로 다시 끌 수 있다', () => {
    writeDraft('ceo', '비밀 목업')
    addMemo('ceo', '비밀 목업')
    const el = page(true)
    expect(el.textContent).toContain('비밀')
    const on = '{"v":1,"seed":5}'
    L.setItem(CAPTURE_KEY, on) // 다른 탭이 켠 것처럼
    asked.length = 0
    act(() => void dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key: CAPTURE_KEY, newValue: on })))
    expect([el.textContent!.includes('비밀'), el.textContent!.includes('남긴 메모'), el.querySelectorAll('textarea').length, asked.filter((a) => a.includes('/api/memos'))]).toEqual([false, false, 0, []])
    expect([...el.querySelectorAll('button')].map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['가리기', 'true']])
  })
})
