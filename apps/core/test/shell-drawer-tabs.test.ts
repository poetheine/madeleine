// @madeleine/shell의 페이지 서랍(PageDrawer)과 탭 줄(OpenTabs) (이슈 #142 걸음 3). shell-widgets.test.ts와 같은 길: 정적 HTML로 견준다.
// 초점 · Esc · 움직임 · 넘침은 정적 그리기에서 돌지 않는다
import { createElement as h } from 'react'
import { renderToStaticMarkup as draw } from 'react-dom/server'
import { OpenTabs, openTabId, PageDrawer, type OpenTabsProps, type PageDrawerProps } from '@madeleine/shell'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toContain: (x: string) => void }

const drawer = (more: Partial<PageDrawerProps> = {}) => draw(h(PageDrawer, { open: true, from: 'right', name: '자세히', buttonId: 'b', onClose: () => {}, children: '몸', ...more }))
const tabs = (more: Partial<OpenTabsProps> = {}) =>
  draw(h(OpenTabs, { id: 't', label: '작업 칸', open: null, onOpen: () => {}, controls: 'p', tabs: [{ key: 'a', face: '가', disabled: true, label: '가 (준비 중)' }, { key: 'b', face: '나' }, { key: 'c', face: '다' }], ...more }))
const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? []

describe('PageDrawer', () => {
  it('닫혀 있으면 DOM에 없다', () => expect(drawer({ open: false })).toBe(''))
  it('이름을 가진 dialog이고 본문을 막지 않는다 (aria-modal 없음). 저절로 열린 것은 움직이지 않는다 (data-slide 없음)', () =>
    expect(drawer()).toBe(
      '<div role="dialog" aria-label="자세히" tabindex="-1" class="page-drawer" data-from="right"><header class="page-drawer__head"><h2>자세히</h2><button type="button" class="drawer__close" aria-label="닫기">닫기 ✕</button></header><div class="page-drawer__body">몸</div></div>',
    ))
  it('뒤를 어둡게 하는 것은 달라고 할 때만', () => {
    expect(drawer().includes('page-drawer__backdrop')).toBe(false)
    expect(drawer({ from: 'top', backdrop: true })).toContain('<div class="page-drawer__backdrop"></div><div role="dialog"')
  })
})

describe('OpenTabs', () => {
  it('탭 역할 없이 열림만 알린다. 열린 것만 칸을 가리킨다', () => {
    const html = tabs({ open: 'b' })
    expect(/role="tab|aria-selected/.test(html)).toBe(false)
    expect(buttons(html).map((b) => [/aria-expanded="(\w+)"/.exec(b)?.[1], /aria-controls="(\w+)"/.exec(b)?.[1]])).toEqual([['false', undefined], ['true', 'p'], ['false', undefined]])
    expect(html).toContain(`id="${openTabId('t', 'b')}"`)
  })
  it('Tab은 한 번만 선다: 열린 것, 없으면 막히지 않은 첫 단추', () => {
    const stops = (html: string) => buttons(html).map((b) => /tabindex="(-?\d)"/.exec(b)?.[1])
    expect(stops(tabs())).toEqual(['-1', '0', '-1'])
    expect(stops(tabs({ open: 'c' }))).toEqual(['-1', '-1', '0'])
  })
})
