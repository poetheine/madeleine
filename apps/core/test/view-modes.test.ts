// @vitest-environment jsdom
// 페이지의 보기 단추 (이슈 #254, docs/plan/plan-view-switch.md 3 · 4절 · 9절 조건 1 ~ 5). 페이지 선언은 지어낸 것이다. 돌리는 길은 related.test.ts 머리 글과 같다
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LEAVE_EVENT } from '../../../packages/foundry/src/shared/lib/mock'
import { checkPageSchema, LIST_MODES, type ListMode } from '../../../schemas/page-schema.ts'
import { keepMode, modeKey, modeToOpen, readMode, useViewMode, withMode } from '../src/widgets/schema-views/modes'
import { ViewButtons } from '../src/widgets/schema-views/ViewButtons'

const ROOT = resolve(__dirname, '../../..')
const page = (more: object = {}) => ({ id: 'mock.books', persona: 'mock', route: 'library', title: '지어낸 책', view: 'list', source: { table: 'portal.library' }, cells: [{ key: 'title', label: '제목', type: 'text' }], ...more })
const BOTH: ListMode[] = ['list', 'spines']

describe('선언의 검사', () => {
  it('적지 않으면 지금과 같다. 차례는 자유', () => {
    expect(checkPageSchema(page())).toEqual([])
    expect(checkPageSchema(page({ modes: ['list', 'spines'] }))).toEqual([])
    expect(checkPageSchema(page({ modes: ['spines', 'list'] }))).toEqual([])
  })
  it.each([
    ['목록이 아님', 'list', /이름의 목록/],
    ['하나뿐', ['list'], /둘 이상/],
    ['빈 목록', [], /둘 이상/],
    ['list가 없음', ['spines', 'spines'], /"list"가 꼭/],
    ['같은 것이 두 번', ['list', 'list'], /두 번/],
    ['없는 이름', ['list', 'spine'], /없는 보기.*spines/],
    ['글이 아님', ['list', 3], /없는 보기/],
    ['물려받은 이름', ['list', 'toString'], /없는 보기/],
  ])('%s → 까닭', (_, modes, why) => {
    expect(checkPageSchema(page({ modes })).join('\n')).toMatch(why)
  })
  it('다른 뷰 · 다른 표 · 홈에는 쓰지 못한다', () => {
    expect(checkPageSchema(page({ view: 'form', modes: BOTH })).join()).toMatch(/list 뷰에서만/)
    expect(checkPageSchema(page({ source: { table: 'portal.links' }, modes: BOTH })).join()).toMatch(/portal\.library 표에서만/)
    expect(checkPageSchema({ id: 'mock.home', persona: 'mock', route: '', title: '오늘', view: 'home', sections: [], modes: BOTH }).join()).toMatch(/home 뷰에는 modes/)
  })
  it('편집기가 읽는 파일의 이름도 같다', () => {
    const file = JSON.parse(readFileSync(join(ROOT, 'schemas/page.schema.json'), 'utf8'))
    expect(file.properties.modes.items.enum).toEqual(Object.keys(LIST_MODES))
  })
})

describe('무엇으로 열리나', () => {
  it('주소 → 마지막에 고른 것 → 첫째. 모르는 이름은 없는 것', () => {
    expect(modeToOpen(BOTH, 'spines', 'list')).toBe('spines')
    expect(modeToOpen(BOTH, null, 'spines')).toBe('spines')
    expect(modeToOpen(BOTH, 'gallery', 'spines')).toBe('spines')
    expect(modeToOpen(BOTH, 'gallery', '???')).toBe('list')
    expect(modeToOpen(['spines', 'list'], null, null)).toBe('spines')
    expect(modeToOpen([], 'spines', 'spines')).toBeUndefined()
  })
  it('저장소가 막혀도 멈추지 않는다', () => {
    const blocked = () => {
      throw new Error('막힘')
    }
    expect(readMode(blocked, 'mock.books')).toBeNull()
    expect(() => keepMode(blocked, 'mock.books', 'list')).not.toThrow()
  })
  it('다른 값은 주소에 그대로 남는다', () => {
    expect(withMode('http://127.0.0.1/a/b?labels=3%2C5&open=12#x', 'spines')).toBe('/a/b?labels=3,5&open=12&view=spines#x')
    expect(withMode('http://127.0.0.1/a/b?view=spines&labels=none', 'list')).toBe('/a/b?view=list&labels=none')
  })
})

describe('단추', () => {
  let root: Root
  let box: HTMLElement
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.clear()
    history.replaceState(null, '', '/library?labels=3')
    box = document.body.appendChild(document.createElement('div'))
    root = createRoot(box)
  })
  afterEach(() => {
    act(() => root.unmount())
    box.remove()
  })
  function Head({ modes }: { modes?: ListMode[] }) {
    const view = useViewMode({ id: 'mock.books', modes })
    return h('header', { 'data-now': view.mode }, h(ViewButtons, view))
  }
  const draw = (modes?: ListMode[]) => {
    const router = createMemoryRouter([{ path: '*', element: h(Head, { modes }) }], { initialEntries: ['/library'] })
    act(() => root.render(h(RouterProvider, { router })))
  }
  const now = () => box.querySelector('header')!.dataset.now
  const button = (mode: ListMode) => box.querySelector<HTMLElement>(`[data-mode=${mode}]`)!
  const press = (mode: ListMode) => act(() => button(mode).click())
  const params = () => new URLSearchParams(location.search)

  it('보기를 적지 않은 페이지: 단추도 빈자리도 없고, 주소와 저장소를 건드리지 않는다', () => {
    draw()
    expect([box.querySelector('header')!.childElementCount, now(), location.search, localStorage.length]).toEqual([0, undefined, '?labels=3', 0])
  })
  it('묶음의 이름과 눌림을 글로 알린다', () => {
    draw(BOTH)
    const group = box.querySelector('[role=group]')!
    expect(group.getAttribute('aria-label')).toBe('보기')
    expect([...group.children].map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['목록', 'true'], ['책장', 'false']])
  })
  it('다섯 번 오가도 이력 0칸, 거르기는 그대로, 저장소에는 보기의 이름만', () => {
    draw(BOTH)
    const before = history.length
    for (const m of ['spines', 'list', 'spines', 'list', 'spines'] as const) press(m)
    expect([history.length - before, now(), params().get('view'), params().get('labels')]).toEqual([0, 'spines', 'spines', '3'])
    expect({ ...localStorage }).toEqual({ [modeKey('mock.books')]: 'spines' })
    expect(document.activeElement).toBe(button('spines'))
  })
  it('주소의 보기가 기억을 이기고, 기억을 바꾸지 않는다', () => {
    localStorage.setItem(modeKey('mock.books'), 'list')
    history.replaceState(null, '', '/library?view=spines')
    draw(BOTH)
    expect([now(), localStorage.getItem(modeKey('mock.books'))]).toEqual(['spines', 'list'])
  })
  it('고치던 것이 있으면 묻고, 답하기 전에는 그대로다', () => {
    draw(BOTH)
    let go = () => {}
    const guard = (e: Event) => {
      e.preventDefault()
      go = (e as CustomEvent<() => void>).detail
    }
    window.addEventListener(LEAVE_EVENT, guard)
    press('spines')
    window.removeEventListener(LEAVE_EVENT, guard)
    expect([now(), params().get('view'), localStorage.length]).toEqual(['list', 'list', 0])
    act(() => go())
    expect([now(), params().get('view'), document.activeElement === button('spines')]).toEqual(['spines', 'spines', true])
  })
})
