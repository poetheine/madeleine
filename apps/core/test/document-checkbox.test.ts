// 할 일 상자를 늦게 받는 길 (docs/spec/spec-document-checkbox.md 11절). 글은 지어낸 것. 줄의 높이 · 자리는 브라우저로 따로 본다
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { forVaadin } from './vaadin-dom'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
forVaadin(dom)
const { createElement: h } = (await import('../node_modules/react/index.js')) as Any
const { act, cleanup, render } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const PART = (await import('@madeleine/ui-vaadin/checkbox')) as Any

let DocText: Any
beforeEach(async () => {
  vi.resetModules() // 받은 부품은 모듈이 하나로 든다 → 시험마다 새로
  DocText = ((await import('../src/entities/document/ui/DocText')) as Any).DocText
})
afterEach(cleanup)
const count = (ui: Any) => ['.rich-text__check', 'vaadin-checkbox'].map((s) => ui.container.querySelectorAll(s).length)

it('상자가 없으면 부르지 않고, 여럿이어도 한 번만 부른다. 오는 동안은 브라우저 상자가 눌린다', async () => {
  let come = (_: Any) => {}
  const load = vi.fn(() => new Promise((r) => (come = r)))
  const press = vi.fn()
  const draw = (text: string) => h(DocText, { text, checkbox: load, checks: () => ({ press }) })
  const ui = render(draw('글\n\n- 점\n\n`- [ ] 코드`'))
  expect(load).toHaveBeenCalledTimes(0)
  ui.rerender(draw('- [ ] 하나\n- [x] 둘'))
  expect([load.mock.calls.length, count(ui)]).toEqual([1, [2, 0]])
  await act(async () => ui.container.querySelector('input').click())
  expect(press).toHaveBeenCalledTimes(1)
  const second = ui.container.querySelectorAll('input')[1]
  second.focus()
  await act(async () => come(PART))
  const now = [...ui.container.querySelectorAll('vaadin-checkbox input')] as Any[]
  expect([count(ui), now.map((b) => b.checked), dom.window.document.activeElement === now[1]]).toEqual([[0, 2], [false, true], true]) // 초점은 그 할 일의 새 상자에
  await act(async () => now[0].click())
  expect([press.mock.calls.length, now[0].checked]).toEqual([2, false]) // 새 상태가 오지 않으면 상자도 그대로
})
it('바뀔 때 초점이 상자에 없었으면 옮기지 않는다', async () => {
  let come = (_: Any) => {}
  render(h(DocText, { text: '- [ ] 하나', checkbox: () => new Promise((r) => (come = r)), checks: () => ({ press() {} }) }))
  await act(async () => come(PART))
  expect(dom.window.document.activeElement).toBe(dom.window.document.body)
})
it('못 받으면 브라우저 상자가 남고 다시 부르지 않는다', async () => {
  const load = vi.fn(() => Promise.reject(new Error('지어낸 오류')))
  const press = vi.fn()
  const draw = (key: string) => h(DocText, { key, text: '- [ ] 하나', checkbox: load, checks: () => ({ press }) })
  const ui = render(draw('a'))
  await act(async () => {})
  ui.rerender(draw('b'))
  await act(async () => ui.container.querySelector('label').click())
  expect([load.mock.calls.length, count(ui), press.mock.calls.length]).toEqual([1, [1, 0], 1])
})
it('보이기만 하는 것도 Vaadin의 모양이고, 눌리지 않고 초점이 가지 않는다 (inert)', async () => {
  const ui = render(h(DocText, { text: '- [x] 하나\n- [ ] 둘', checkbox: async () => PART }))
  await act(async () => {})
  expect([...ui.container.querySelectorAll('li')].map((li: Any) => [li.textContent, li.querySelector('vaadin-checkbox').hasAttribute('inert'), li.querySelector('vaadin-checkbox').checked, li.querySelector('label')?.textContent ?? ''])).toEqual([['한 것 하나', true, true, ''], ['할 것 둘', true, false, '']])
})
it('글의 꺾쇠는 글자 그대로이고 이름 밖으로 새지 않는다', async () => {
  const ui = render(h(DocText, { text: '- [ ] <img src=x> 카나리아', checkbox: async () => PART, checks: () => ({ press() {} }) }))
  await act(async () => {})
  const box = ui.container.querySelector('vaadin-checkbox')
  expect([box.querySelectorAll('img').length, box.querySelector('label').textContent, box.querySelector('input').getAttribute('aria-label')]).toEqual([0, '<img src=x> 카나리아', '<img src=x> 카나리아'])
  const loose = [...box.querySelectorAll('*'), box].flatMap((el: Any) => [...el.attributes].filter((a: Any) => a.name !== 'aria-label' && a.value.includes('카나리아')).map((a: Any) => a.name))
  expect(loose.filter((n) => n !== 'accessible-name')).toEqual([])
})
it('카드: 늦게 바뀐 상자도 가려진 줄의 것은 눌리지 않는다', async () => {
  // jsdom에는 자리가 없다 → 카드 100px에 24px 줄 여섯을 지어낸다
  G.__MADELEINE_SITE__ = 'author'
  G.ResizeObserver = class { observe() {} disconnect() {} }
  G.fetch = async () => new Response(JSON.stringify({ state: 'ready', text: Array.from({ length: 6 }, (_, i) => `- [ ] 할 일 ${i}`).join('\n'), print: 'x', editedAt: '2026-12-01T00:00:00.000Z' }), { headers: { 'content-type': 'application/json' } })
  const proto = dom.window.HTMLElement.prototype
  const spies = [
    vi.spyOn(proto, 'clientHeight', 'get').mockReturnValue(100),
    vi.spyOn(proto, 'offsetHeight', 'get').mockReturnValue(144),
    vi.spyOn(proto, 'getBoundingClientRect').mockImplementation(function (this: Any) {
      const i = [...dom.window.document.querySelectorAll('.doc-body input')].indexOf(this)
      return (i < 0 ? { top: 0, bottom: 100 } : { top: i * 24, bottom: i * 24 + 24 }) as Any
    }),
  ]
  const { DocumentCard } = (await import('../src/widgets/persona-home/ui/DocumentCard')) as Any
  const { MockProvider } = (await import('@madeleine/foundry/lib')) as Any
  const { PersonaListProvider } = (await import('@madeleine/foundry/persona')) as Any
  const { PERSONAS } = (await import('../src/app/personas')) as Any
  const { MemoryRouter } = (await import('react-router')) as Any
  let come = (_: Any) => {}
  const c = { id: 'a', title: '나의 맥락', weight: 'normal', empty: '-', source: { kind: 'document', ref: '-', doc: 'my-context' } }
  const card = h(DocumentCard, { c, h: 4, screenName: String, still: false, head: (x: Any) => h('h3', null, x), checkbox: () => new Promise((r) => (come = r)) })
  const ui = render(h(MemoryRouter, { initialEntries: ['/cns/ceo/home'] }, h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, card))))
  const shut = () => [...ui.container.querySelectorAll('input')].map((b: Any) => !!b.inert)
  await act(async () => {})
  expect([count(ui), shut()]).toEqual([[6, 0], [false, false, false, true, true, true]])
  await act(async () => come(PART))
  await act(async () => {})
  expect([count(ui), shut()]).toEqual([[0, 6], [false, false, false, true, true, true]])
  spies.forEach((s) => s.mockRestore())
}, 60_000) // 앱의 페르소나 묶음을 시험 안에서 처음 읽는다 — 바쁜 컴퓨터에서는 5초를 넘는다
it('통계를 끄는 줄이 등록보다 먼저다 (VA20 · VA22)', () => {
  const lines = readFileSync(new URL('../../../packages/ui-vaadin/src/checkbox.tsx', import.meta.url), 'utf8').split('\n')
  expect(lines[0]).toMatch(/^import '\.\/statistics-off\.ts'$/)
})
