// 메모 입력부의 목록 시험 (docs/spec/spec-memo-page.md 2 · 3절): 줄의 자리 · 글쇠 · 더 보기 · 놓는 자리가 주는 값. 높이는 브라우저가 정하므로 여기서는 규칙의 글만 본다. 글은 목업이다
import { readFileSync } from 'node:fs'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>, ms?: number) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/ceo/memo', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
const w = dom.window as Any
const { createElement: h } = (await import('../node_modules/react/index.js')) as Any
const { MemoryRouter } = (await import('react-router')) as Any
const { act, cleanup, fireEvent, render } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const { MemoPad } = (await import('../src/widgets/memo-pad')) as Any
const { keepEdit, keptKey, listEdits, listMemos } = await import('../src/entities/memo')

const day = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()
const seed = (n: number, persona = 'ceo') => {
  for (let i = 0; i < n; i++) {
    const m = { id: `m${i}`, persona, text: `글 ${i}`, createdAt: day(i), updatedAt: day(i) }
    w.localStorage.setItem(keptKey(m), JSON.stringify(m))
  }
}
const pad = (props: object = {}) => h(MemoryRouter, null, h(MemoPad, { persona: 'ceo', id: 'f', labelledBy: 't', ...props }))
const at = (props: object = {}) => render(pad(props)).container as HTMLElement
const opens = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.memo-row__open')]
const titles = (el: HTMLElement) => [...el.querySelectorAll('.memo-row__title > span')].map((e) => e.textContent)
const lines = (el: HTMLElement) => [...el.querySelectorAll('.memo-pad__rows li')].map((li) => (li.querySelector('.memo-edit') ? '고침' : li.querySelector('.memo-row__title > span')?.textContent ?? '지움'))
const named = (el: HTMLElement, name: string) => [...el.querySelectorAll<HTMLElement>('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!
const on = () => document.activeElement as HTMLElement
const row = (el: HTMLElement, t: string) => opens(el).find((b) => b.querySelector('.memo-row__title > span')!.textContent === t)!
const edit = async (el: HTMLElement, from: string, to: string) => {
  fireEvent.click(row(el, from))
  fireEvent.change(document.getElementById('f-edit'), { target: { value: to } })
  await act(async () => void named(el, '저장').click())
}
const another = (m: Any, gone = false) => {
  // 다른 탭이 쓴 것처럼
  const key = keptKey(m)
  if (gone) w.localStorage.removeItem(key)
  else w.localStorage.setItem(key, JSON.stringify(m))
  act(() => void w.dispatchEvent(new w.StorageEvent('storage', { key, newValue: gone ? null : JSON.stringify(m) })))
}
beforeEach(() => {
  w.localStorage.clear()
  w.sessionStorage.clear()
})
afterEach(() => cleanup())

describe('줄의 자리', () => {
  it('고치는 칸은 그 줄 자리에서 열리고, 저장해도 차례가 그대로다. 줄에 "방금 고침"이 붙고 초점이 그 줄에 있다', async () => {
    seed(5)
    const el = at()
    fireEvent.click(row(el, '글 2'))
    expect([lines(el), on().id]).toEqual([['글 4', '글 3', '고침', '글 1', '글 0'], 'f-edit'])
    fireEvent.change(document.getElementById('f-edit'), { target: { value: '고친 글' } })
    await act(async () => void named(el, '저장').click())
    expect(lines(el)).toEqual(['글 4', '글 3', '고친 글', '글 1', '글 0'])
    expect([on() === row(el, '고친 글'), on().textContent!.includes('방금 고침'), opens(el).filter((b) => b.textContent!.includes('방금 고침')).length]).toEqual([true, true, 1])
    cleanup()
    const again = at() // 다음에 열 때
    expect([titles(again)[0], again.textContent!.includes('방금 고침')]).toEqual(['고친 글', false])
  })
  it('여닫는 자리(서랍)는 닫으면 차례를 새로 세운다', async () => {
    seed(3)
    const ui = render(pad())
    await edit(ui.container, '글 0', '고친 글')
    expect(titles(ui.container)).toEqual(['글 2', '글 1', '고친 글'])
    ui.rerender(pad({ open: false }))
    expect(titles(ui.container)).toEqual(['고친 글', '글 2', '글 1'])
  })
  it('지우면 그 자리에 되돌리기가 서고 초점이 간다. 또 지워도 앞의 것이 남고, 되돌리면 제자리로', () => {
    seed(5)
    const el = at({ undos: 'each' })
    for (const t of ['글 3', '글 1']) {
      fireEvent.click(row(el, t))
      act(() => named(el, '지우기').click())
      expect(on().textContent).toBe('되돌리기')
    }
    expect(lines(el)).toEqual(['글 4', '지움', '글 2', '지움', '글 0'])
    act(() => on().click())
    expect([lines(el), on() === row(el, '글 1'), listMemos('ceo').length]).toEqual([['글 4', '지움', '글 2', '글 1', '글 0'], true, 4])
  })
  it('홈과 서랍은 마지막에 지운 것 하나만 되돌린다. 서랍을 닫으면 걷는다', () => {
    seed(5)
    const ui = render(pad())
    for (const t of ['글 3', '글 1']) {
      fireEvent.click(row(ui.container, t))
      act(() => named(ui.container, '지우기').click())
    }
    expect(lines(ui.container)).toEqual(['글 4', '글 2', '지움', '글 0'])
    ui.rerender(pad({ open: false }))
    expect(lines(ui.container)).toEqual(['글 4', '글 2', '글 0'])
  })
  it('방금 고침은 다른 탭이 또 고치면 풀린다. 표로 옮기며 때만 달라진 것으로는 풀리지 않는다', async () => {
    seed(3)
    const el = at()
    await edit(el, '글 0', '여기서 고침')
    const now = listMemos('ceo').find((m) => m.id === 'm0')!
    another({ ...now, updatedAt: day(9) })
    expect([titles(el), el.textContent!.includes('방금 고침')]).toEqual([['글 2', '글 1', '여기서 고침'], true])
    another({ ...now, text: '다른 탭이 고침', updatedAt: day(10) })
    expect([titles(el), el.textContent!.includes('방금 고침')]).toEqual([['다른 탭이 고침', '글 2', '글 1'], false])
  })
  it('보이는 범위 밖의 줄을 저장하거나 닫아도 그 줄과 초점이 남는다 (홈의 세 줄 · 화면의 50줄)', async () => {
    for (const [props, n] of [[{ recent: { rows: 3, all: '/x' } }, 12], [{ undos: 'each' }, 60]] as [object, number][])
      for (const how of ['저장', '닫기']) {
        w.localStorage.clear()
        seed(n)
        const m = listMemos('ceo').find((x) => x.id === 'm2')!
        keepEdit({ memo: m, text: '고치던 글' })
        const el = at(props)
        if (how === '닫기') fireEvent.change(document.getElementById('f-edit'), { target: { value: m.text } })
        await act(async () => void named(el, how).click())
        expect([how, on().id, lines(el).length]).toEqual([how, 'f-row-m2', n === 12 ? 4 : 51])
        cleanup()
      }
  })
})

describe('고치는 동안', () => {
  it('다른 줄이 어떻게 바뀌어도 고치는 칸이 떼이지 않는다. 닫으면 차례를 다시 세운다', async () => {
    seed(60)
    const kept = (id: string) => listMemos('ceo').find((m) => m.id === id)!
    keepEdit({ memo: kept('m58'), text: '고치다 만 글' })
    const el = at({ undos: 'each' })
    fireEvent.click(row(el, '글 57'))
    act(() => named(el, '지우기').click())
    fireEvent.click(row(el, '글 55'))
    const box = el.querySelector('.memo-edit')!
    const out: Any[] = []
    const watch = new w.MutationObserver((all: Any[]) => out.push(...all.flatMap((x) => [...x.removedNodes]).filter((n) => n.contains?.(box))))
    watch.observe(el, { childList: true, subtree: true })
    another({ ...kept('m50'), text: '아래 줄을 고침', updatedAt: day(500) }) // 아래에서 위로
    another({ ...kept('m59'), text: '위 줄을 고침', updatedAt: day(501) })
    another({ id: 'm99', persona: 'ceo', text: '새로 온 줄', createdAt: day(502), updatedAt: day(502) })
    another({ ...kept('m55'), text: '고치는 그 줄', updatedAt: day(503) })
    another(kept('m58'), true) // 고치다 만 글의 원본이 사라짐
    another(kept('m10'), true)
    act(() => el.querySelector<HTMLElement>('.memo-pad__more button')!.click())
    act(() => named(el, '되돌리기').click())
    await act(() => new Promise((r) => setTimeout(r, 5)))
    expect([out.length, el.contains(box), titles(el)[0]]).toEqual([0, true, '새로 온 줄'])
    expect(titles(el).indexOf('아래 줄을 고침')).toBeGreaterThan(3)
    act(() => named(el, '닫기').click())
    expect(titles(el).slice(0, 4)).toEqual(['고치다 만 글', '고치는 그 줄', '새로 온 줄', '위 줄을 고침'])
 }, 20_000) // 60줄을 여러 번 다시 그린다 — 다른 시험과 함께 돌면 5초를 넘기도 한다
})

describe('두 자리 (메모 화면 · 공통 메모 서랍)', () => {
  const W = '@widget-bar'
  const two = () => {
    const ui = render(h(MemoryRouter, null, h('div', { id: 'page' }, h(MemoPad, { persona: 'ceo', id: 'f', labelledBy: 't', withCommon: 'CEO', undos: 'each' })), h('div', { id: 'drawer' }, h(MemoPad, { persona: W, id: 'g', labelledBy: 't', autoFocus: false }))))
    return [ui.container.querySelector('#page'), ui.container.querySelector('#drawer')] as HTMLElement[]
  }
  const value = (id: string) => (document.getElementById(id) as HTMLTextAreaElement | null)?.value
  const edits = () => listEdits(W).map((e) => e.text)
  it('한 메모의 고치는 칸은 하나. 다른 자리는 알리기만 하고, 눌러 열면 글이 옮겨 온다', async () => {
    seed(3, W)
    const [page, drawer] = two()
    fireEvent.click(row(page, '글 1'))
    fireEvent.change(document.getElementById('f-edit'), { target: { value: '고치던 글' } })
    expect([lines(drawer), drawer.querySelectorAll('.memo-row')[1].textContent!.includes('다른 자리에서 고치는 중')]).toEqual([['글 2', '글 1', '글 0'], true])
    fireEvent.click(row(drawer, '글 1'))
    expect([value('f-edit'), value('g-edit'), on().id, edits(), page.textContent!.includes('다른 자리에서 고치는 중')]).toEqual([undefined, '고치던 글', 'g-edit', ['고치던 글'], true])
    await act(async () => void named(drawer, '저장').click())
    expect([titles(page).includes('고치던 글'), page.textContent!.includes('고치는 중'), page.textContent!.includes('고치던 글 있음'), edits()]).toEqual([true, false, false, []])
  })
  it('되살릴 때도 한 자리에만 선다. 거기서 버리면 다른 자리에도 남지 않는다', () => {
    seed(3, W)
    keepEdit({ memo: listMemos(W)[1], text: '고치던 글' })
    const [page, drawer] = two()
    expect([value('f-edit'), value('g-edit'), edits()]).toEqual(['고치던 글', undefined, ['고치던 글']])
    act(() => named(page, '닫기').click())
    act(() => named(page, '고친 것 버리기').click())
    expect([lines(page), lines(drawer), drawer.textContent!.includes('고치던 글 있음'), edits()]).toEqual([['글 2', '글 1', '글 0'], ['글 2', '글 1', '글 0'], false, []])
  })
  it('앞 자리에서 조합 중이면 끝낸 글이 옮겨 온다', async () => {
    seed(2, W)
    const [page, drawer] = two()
    fireEvent.click(row(page, '글 1'))
    const field = document.getElementById('f-edit')!
    fireEvent.compositionStart(field)
    fireEvent.change(field, { target: { value: '하' } })
    fireEvent.click(row(drawer, '글 1'))
    expect(value('g-edit')).toBe(undefined) // 아직 조합 중
    await act(async () => {
      fireEvent.change(field, { target: { value: '한' } })
      fireEvent.compositionEnd(field)
      await new Promise((r) => setTimeout(r, 20))
    })
    expect([value('f-edit'), value('g-edit'), edits()]).toEqual([undefined, '한', ['한']])
  })
  it('한 자리가 내려가면 다른 자리에서 이어 고칠 수 있다', () => {
    seed(2, W)
    const { unmount } = render(pad({ withCommon: 'CEO' }))
    fireEvent.click(row(document.body, '글 1'))
    fireEvent.change(document.getElementById('f-edit'), { target: { value: '고치던 글' } })
    const drawer = at({ persona: W, id: 'g' })
    unmount()
    expect(drawer.textContent).toContain('고치던 글 있음')
    fireEvent.click(row(drawer, '글 1'))
    expect(value('g-edit')).toBe('고치던 글')
  })
})

describe('글쇠', () => {
  it('Tab은 한 줄(여는 단추 · 복사)에만 서고, 줄 사이는 ↑ ↓ Home End', () => {
    seed(4)
    const el = at()
    const tabbed = () => [...el.querySelectorAll<HTMLElement>('.memo-row button')].filter((b) => b.tabIndex === 0).map((b) => b.id)
    const key = (k: string, o: object = {}) => fireEvent.keyDown(on(), { key: k, ...o })
    expect(tabbed()).toEqual(['f-row-m3', 'f-row-m3-copy'])
    act(() => opens(el)[0].focus())
    const seen = ['ArrowDown', 'ArrowDown', 'ArrowUp', 'End', 'ArrowDown', 'Home', 'ArrowUp'].map((k) => (key(k), on().id))
    expect(seen).toEqual(['f-row-m2', 'f-row-m1', 'f-row-m2', 'f-row-m0', 'f-row-m0', 'f-row-m3', 'f-row-m3'])
    key('ArrowDown')
    expect(tabbed()).toEqual(['f-row-m2', 'f-row-m2-copy'])
    key('ArrowDown', { metaKey: true })
    expect(on().id).toBe('f-row-m2')
  })
  it('고치는 칸의 화살표와 조합 중의 Esc는 건드리지 않는다. 고친 것이 없으면 Esc로 닫혀 그 줄로 돌아온다', () => {
    seed(3)
    const el = at()
    fireEvent.click(row(el, '글 1'))
    const field = on()
    expect(fireEvent.keyDown(field, { key: 'ArrowDown' })).toBe(true) // 막지 않았다
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true, keyCode: 229 })
    expect(on()).toBe(field)
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(on()).toBe(row(el, '글 1'))
  })
})

describe('더 보기', () => {
  it('처음 50줄, 남은 수를 말하고, 누르면 새로 나온 첫 줄로 초점', () => {
    seed(120)
    const el = at()
    const more = () => el.querySelector('.memo-pad__more')?.textContent
    expect([opens(el).length, more()]).toEqual([50, '50개 더 보기· 70개 남음'])
    act(() => named(el, '50개 더 보기').click())
    expect([opens(el).length, on().id, more()]).toEqual([100, 'f-row-m69', '20개 더 보기· 20개 남음'])
    act(() => named(el, '20개 더 보기').click())
    expect([opens(el).length, on().id, more()]).toEqual([120, 'f-row-m19', undefined])
  })
  it('여기서 새로 남긴 줄은 있던 줄을 밀어내지 않는다', () => {
    seed(60)
    const el = at()
    fireEvent.change(document.getElementById('f'), { target: { value: '새 글' } })
    act(() => named(el, '남기기').click())
    expect([titles(el)[0], titles(el).at(-1), opens(el).length]).toEqual(['새 글', '글 10', 51])
  })
  it('50줄 밖의 것을 고치던 중이었으면 그 칸도 보인다', () => {
    seed(60)
    let el = at()
    act(() => named(el, '10개 더 보기').click())
    fireEvent.click(row(el, '글 3'))
    fireEvent.change(document.getElementById('f-edit'), { target: { value: '고치던 글' } })
    cleanup()
    el = at()
    expect([(document.getElementById('f-edit') as HTMLTextAreaElement).value, lines(el).length]).toEqual(['고치던 글', 51])
  })
})

describe('놓는 자리가 주는 값', () => {
  const given = (el: HTMLElement) => {
    const box = el.querySelector<HTMLElement>('.memo-pad')!
    return [box.style.getPropertyValue('--memo-rows'), box.style.getPropertyValue('--memo-low-rows'), box.querySelector<HTMLElement>('.memo-pad__in')!.dataset.list]
  }
  it('주지 않으면 4줄 · 아래. lowRows는 rows를 따른다', () => {
    expect(given(at())).toEqual(['4', '4', 'below'])
    cleanup()
    expect(given(at({ rows: 7 }))).toEqual(['7', '7', 'below'])
    cleanup()
    expect(given(at({ rows: 2, lowRows: 1, list: 'beside' }))).toEqual(['2', '1', 'beside'])
  })
  it('홈의 입력부는 높이로 재지 않는다 — 속이 높이를 정하는 카드라 그러면 납작해진다', () => {
    const css = readFileSync(`${__dirname}/../src/widgets/memo-pad/ui/memo-pad.css`, 'utf8')
    expect([css.includes('container: memo-pad / size'), css.includes('.memo-pad[data-home] { container-type: inline-size; }')]).toEqual([true, true])
    expect(at({ recent: { rows: 3, all: '/x' } }).querySelector<HTMLElement>('.memo-pad')!.dataset.home).toBe('true')
  })
})

describe('복사', () => {
  it('셋 다 아이콘이고 이름과 말풍선이 있다. 줄의 이름은 제목 칸을 가리킨다. 모두 복사는 글자', () => {
    seed(2)
    const el = at()
    fireEvent.click(row(el, '글 1'))
    const copies = [...el.querySelectorAll<HTMLElement>('button')].filter((b) => b.getAttribute('aria-label') === '복사')
    expect(copies.map((b) => [b.textContent, !!b.querySelector('svg'), b.closest<HTMLElement>('[title]')?.title])).toEqual(Array(3).fill(['', true, '복사']))
    const ids = el.querySelector('.memo-row__copy')!.getAttribute('aria-labelledby')!.split(' ')
    expect(ids.map((i) => document.getElementById(i)!.getAttribute('aria-label') ?? document.getElementById(i)!.textContent)).toEqual(['복사', '글 0'])
    expect(named(el, '모두 복사').textContent).toBe('모두 복사')
  })
})
