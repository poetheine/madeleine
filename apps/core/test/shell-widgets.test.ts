// @madeleine/shell의 위젯 막대 · 상태 기계 · Drawer 틀 (docs/plan/plan-shell-package.md 3-6 · 3-8 #51 · 5-1, 이슈 #100 걸음 4).
// shell-frame.test.ts와 같은 길: 패키지에 시험 도구가 없어 앱 시험 자리에서 패키지를 부르고, DOM이 없는 Node라 정적 HTML 글로 견준다.
// 정적 그리기에서는 효과(useEffect)가 돌지 않는다 — 기억(remember.read)은 첫 상태로만 읽히고, 적기(keep) · 초점 · 바깥 누름은 화면 시험(shell-behavior.mjs memo-*)이 잰다
import { createElement as h, type CSSProperties, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { drawerPlace, pageDrawerStep, PageWidgets, ShellFrame, WidgetBar, WidgetBarProvider, WidgetDrawer, WidgetToggle, type DrawerMemory, type DrawerTab, type ShellFrameProps } from '@madeleine/shell'

const memory = (tab: DrawerTab) => {
  const kept: DrawerTab[] = []
  const m: DrawerMemory = { read: () => tab, keep: (t) => void kept.push(t) }
  return Object.assign(m, { kept })
}
const wrap = (node: ReactNode, opt: { remember?: DrawerMemory; off?: boolean } = {}) =>
  renderToStaticMarkup(h(MemoryRouter, null, h(WidgetBarProvider, { drawerId: 'd', buttonId: 'b', ...opt }, node)))
const DRAWER = { title: '메모', titleId: 't', body: h('p', null, '몸') }
const frame = (props: Partial<ShellFrameProps>, opt?: { remember?: DrawerMemory; off?: boolean }) => wrap(h(ShellFrame, props, h('p', null, '본문')), opt)
const HEAD = '<header class="app-header"><span class="app-header__title"></span><div class="app-header__end"></div></header>'
const SHELL = '<div class="shell"><main class="main"><p>본문</p></main></div>'
const TOGGLE = (open: boolean) => `<button type="button" id="b"${open ? ' class="on"' : ''} aria-label="메모" title="메모" aria-expanded="${open}" aria-controls="d" data-memo-toggle="true"><i></i></button>`
const BAR = (open: boolean) => `<nav class="widget-bar" aria-label="위젯 막대"><div class="widget-bar__group"></div><div class="widget-bar__group">${TOGGLE(open)}</div></nav>`
const icon = h('i')

// 핀 아이콘(svg)의 속은 걷어 견준다 (켜짐의 채움은 아래에서 따로)
const foldSvg = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>')

describe('ShellFrame — widgets 칸', () => {
  it('차례: 머리 → 셸 → Drawer → 위젯 막대 → after (형제 차례가 --rightside-w · data-docked 선택자의 약속)', () => {
    const html = frame({ widgets: { items: h(WidgetToggle, { label: '메모', icon }), drawer: DRAWER }, after: h('b', { className: 'voice' }) })
    expect(html).toBe(`${HEAD}${SHELL}<aside inert="" id="d" class="widget-drawer" aria-labelledby="t" hidden=""></aside>${BAR(false)}<b class="voice"></b>`)
  })

  it('없음은 false · null · undefined 모두 같다 — 막대도 Drawer도 서지 않는다', () => {
    for (const widgets of [false, null, undefined] as const) expect(frame({ widgets })).toBe(`${HEAD}${SHELL}`)
  })

  it('drawer가 없으면(false · null · undefined) 막대만', () => {
    for (const drawer of [false, null, undefined] as const) expect(frame({ widgets: { items: h(WidgetToggle, { label: '메모', icon }), drawer } })).toBe(`${HEAD}${SHELL}${BAR(false)}`)
  })

  it('집중 모드: 막대와 Drawer에 inert와 표지(data-focus · style)가 셸 조각과 같게 붙는다', () => {
    const attrs = { 'data-focus': true as const, style: { '--focus-move': '300ms' } as CSSProperties }
    const html = frame({ focus: { focus: true, opened: true, attrs }, widgets: { items: null, drawer: DRAWER } })
    const mark = 'inert="" data-focus="true" style="--focus-move:300ms"'
    expect(html).toContain(`<aside ${mark} id="d" class="widget-drawer" aria-labelledby="t" hidden=""></aside><nav ${mark} class="widget-bar" aria-label="위젯 막대">`)
  })
})

describe('위젯 상태 기계 — 기억에서 읽은 첫 상태', () => {
  it('기억이 열림 · 핀이면 저절로 열린 채 밀어냄(data-docked), 움직임(data-slide) 없이 · 몸을 올린다', () => {
    const html = foldSvg(frame({ widgets: { items: h(WidgetToggle, { label: '메모', icon }), drawer: DRAWER } }, { remember: memory({ open: true, pinned: true }) }))
    expect(html).toBe(
      `${HEAD}${SHELL}<aside id="d" class="widget-drawer" aria-labelledby="t" data-docked="true">` +
        '<header class="widget-drawer__head"><h2 id="t">메모</h2>' +
        '<button type="button" class="drawer__close" aria-label="핀" aria-pressed="true"><svg/> 핀 켜짐</button>' +
        '<button type="button" class="drawer__close" aria-label="닫기">닫기 ✕</button></header>' +
        `<div class="widget-drawer__body"><p>몸</p></div></aside>${BAR(true)}`,
    )
  })

  it('핀이 켜지면 그림도 채운다 (aria-pressed와 함께)', () => {
    const pin = (pinned: boolean) => /aria-pressed="(\w+)"><svg[^>]* fill="(\w+)"/.exec(frame({ widgets: { items: null, drawer: DRAWER } }, { remember: memory({ open: true, pinned }) }))?.slice(1)
    expect([pin(true), pin(false)]).toEqual([['true', 'currentColor'], ['false', 'none']])
  })

  it('열림 · 핀 없음이면 덮음 — data-docked 없음', () => {
    const html = foldSvg(frame({ widgets: { items: null, drawer: DRAWER } }, { remember: memory({ open: true, pinned: false }) }))
    expect(html).toContain('<aside id="d" class="widget-drawer" aria-labelledby="t"><header')
    expect(html).toContain('aria-pressed="false"><svg/> 핀 꺼짐</button>')
  })

  it('닫힘이면 몸을 올리지 않는다 (처음 열 때 올림) · 기억이 없으면 닫힘', () => {
    expect(frame({ widgets: { items: null, drawer: DRAWER } }, { remember: memory({ open: false, pinned: true }) })).toContain('<aside inert="" id="d" class="widget-drawer" aria-labelledby="t" hidden=""></aside>')
    expect(frame({ widgets: { items: null, drawer: DRAWER } })).toContain('hidden=""></aside>')
  })

  it('off(시안용 더미 껍데기): 기억을 읽지 않고 닫힘 · 단추는 inert · aria-controls 없음', () => {
    const m = memory({ open: true, pinned: true })
    let read = 0
    m.read = () => (read++, { open: true, pinned: true })
    const html = wrap(h(WidgetToggle, { label: '메모', icon }), { remember: m, off: true })
    expect(read).toBe(0)
    expect(html).toBe('<button type="button" id="b" aria-label="메모" title="메모" aria-expanded="false" inert="" data-memo-toggle="true"><i></i></button>')
  })

  it('머리 단추(아이콘 없음): 글자 단추 · id · 이름표 없음, 같은 Drawer를 가리킨다', () => {
    expect(wrap(h(WidgetToggle, { label: '메모' }))).toBe('<button type="button" class="app-header__button" aria-expanded="false" aria-controls="d" data-memo-toggle="true">메모</button>')
    expect(wrap(h(WidgetToggle, { label: '메모' }), { remember: memory({ open: true, pinned: false }) })).toContain('aria-expanded="true" aria-controls="d"')
  })

  it('정적 그리기는 기억에 적지 않는다 (적기는 효과에서)', () => {
    const m = memory({ open: true, pinned: false })
    frame({ widgets: { items: null, drawer: DRAWER } }, { remember: m })
    expect(m.kept).toEqual([])
  })

  it('Provider 밖에서 쓰면 알린다', () => {
    let msg = ''
    try {
      renderToStaticMarkup(h(WidgetBar, { items: null }))
    } catch (e) {
      msg = String(e)
    }
    expect(msg.includes('WidgetBarProvider 밖')).toBe(true)
  })
})

describe('위젯 상태 기계 — 자리 (drawerPlace)', () => {
  it('밀어냄은 열림 + 핀 + 넓은 창일 때만, 나머지 열림은 덮음', () => {
    const rows: [boolean, boolean, boolean, { docked: boolean; over: boolean }][] = [
      [false, false, false, { docked: false, over: false }],
      [false, true, false, { docked: false, over: false }],
      [true, false, false, { docked: false, over: true }],
      [true, true, false, { docked: true, over: false }],
      [true, true, true, { docked: false, over: true }], // 720px 아래는 핀이어도 덮음
      [true, false, true, { docked: false, over: true }],
    ]
    for (const [open, pinned, narrow, want] of rows) expect(drawerPlace(open, pinned, narrow)).toEqual(want)
  })
})

describe('한 번에 하나 (pageDrawerStep — usePageDrawer)', () => {
  it('덮는 메모가 새로 열리면 페이지 Drawer를, 페이지 Drawer가 새로 열리면 덮는 메모를 닫는다', () => {
    expect(pageDrawerStep({ over: false, open: true }, { over: true, open: true })).toBe('page')
    expect(pageDrawerStep({ over: true, open: false }, { over: true, open: true })).toBe('widget')
    expect(pageDrawerStep({ over: false, open: false }, { over: true, open: true })).toBe('page') // 둘이 함께 섰으면 나중에 연 덮는 메모가 이긴다
  })
  it('둘 중 하나라도 닫혔거나(핀으로 선 메모는 덮지 않음) 이미 함께였으면 그대로', () => {
    expect(pageDrawerStep({ over: false, open: false }, { over: false, open: true })).toBe(null)
    expect(pageDrawerStep({ over: true, open: false }, { over: true, open: false })).toBe(null)
    expect(pageDrawerStep({ over: true, open: true }, { over: true, open: true })).toBe(null)
  })
})

describe('위젯 막대 · 페이지 위젯', () => {
  it('막대: 위 = 페이지 위젯 자리(빈 묶음), 아래 = 앱이 준 항목', () => {
    expect(wrap(h(WidgetBar, { items: h('b', null, '?') }))).toBe('<nav class="widget-bar" aria-label="위젯 막대"><div class="widget-bar__group"></div><div class="widget-bar__group"><b>?</b></div></nav>')
  })
  it('페이지 위젯은 막대 자리가 서기 전(정적 그리기)에는 아무것도 그리지 않는다', () => {
    expect(wrap(h(PageWidgets, { label: '위젯', widgets: [{ key: 'a', label: '가', icon: 'list', on: false, onToggle: () => {} }] }))).toBe('')
  })
  it('Drawer 틀만 따로: 제목 · 몸은 앱 것', () => {
    const html = foldSvg(wrap(h(WidgetDrawer, { title: '도움말', titleId: 'h' }, h('p', null, '글')), { remember: memory({ open: true, pinned: false }) }))
    expect(html.startsWith('<aside id="d" class="widget-drawer" aria-labelledby="h"><header class="widget-drawer__head"><h2 id="h">도움말</h2>')).toBe(true)
    expect(html.endsWith('<div class="widget-drawer__body"><p>글</p></div></aside>')).toBe(true)
  })
})
