// @madeleine/shell의 틀 · 머리 · 상태바 (docs/plan/plan-shell-package.md 3-1 · 3-3 · 3-5 · 5-1, 이슈 #100 걸음 2)
// 걸음 3: 활동 막대가 항목 props(nav)로 바뀌었다 — 여기서는 칸 나누기만 보므로 막대 · 옆 패널의 속은 접어서 견준다 (속은 shell-nav.test.ts)
// 패키지에 시험 도구(vitest)가 없어 — 새 의존을 더하지 않으려고 — 앱 시험 자리에서 패키지를 부른다.
// 앱 시험은 DOM이 없는 Node라 정적 HTML 글로 견준다 (요소 · 클래스 · 속성 차례가 그대로 드러난다)
import { createElement as h, type CSSProperties } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { ShellFrame, StatusBar, TopHeader, type ShellFrameProps, type ShellNav } from '@madeleine/shell'

const nav: ShellNav = { home: { to: '/', title: '홈' } }
// 막대(nav.nav)의 속은 비우고, 옆 패널(aside)의 속은 스크롤되는 칸을 걷어 앱이 준 몸만 남긴다
const fold = (html: string) =>
  html
    .replace(/(<nav class="nav"[^>]*>)[\s\S]*?<\/nav>/, '$1</nav>')
    .replace(/(<aside [^>]*>)([\s\S]*?)(<\/aside>)/, (_m, a: string, inner: string, b: string) => a + (inner.match(/<p>몸<\/p>/)?.[0] ?? '') + b)
const draw = (props: Partial<ShellFrameProps>) => fold(renderToStaticMarkup(h(MemoryRouter, null, h(ShellFrame, props, h('p', null, '본문')))))
const HEAD = '<header class="app-header"><span class="app-header__title"></span><div class="app-header__end"></div></header>'

describe('ShellFrame — 칸 나누기', () => {
  it('아무것도 안 주면 머리 · 셸(옆 패널 없음) · 본문만, 페르소나 표지 · 위 줄 · 상태바 없음', () => {
    expect(draw({})).toBe(`${HEAD}<div class="shell"><main class="main"><p>본문</p></main></div>`)
  })

  it('칸의 차례: before → 머리 → (wrap 안) 셸 · 상태바 → after, 셸 안은 활동 막대 → 옆 패널 → 본문(위 줄 → 페이지)', () => {
    const html = draw({
      before: h('i', { className: 'bg' }),
      after: h('b', { className: 'bar' }),
      wrap: (body) => h('section', null, body),
      status: h('footer', null),
      topBar: h('span', null, '줄'),
      nav,
      side: { label: '작업 공간', body: h('p', null, '몸') },
      personaKey: 'writer',
    })
    expect(html).toBe(
      `<i class="bg"></i>${HEAD}<section>` +
        '<div class="shell shell--side" data-persona="writer"><nav class="nav" aria-label="활동"></nav><aside class="side-panel" aria-label="작업 공간"><p>몸</p></aside>' +
        '<main class="main"><div class="top-bar"><span>줄</span></div><p>본문</p></main></div>' +
        '<div class="shell-status"><footer></footer></div></section><b class="bar"></b>',
    )
  })

  it('inertNav: 활동 막대 · 옆 패널만 inert, 위 줄 · 상태바 · 머리는 산다', () => {
    const html = draw({ inertNav: true, nav, side: { label: '옆', body: null }, topBar: 'x', status: 'y' })
    expect(html).toBe(`${HEAD}<div class="shell shell--side"><nav class="nav" aria-label="활동" inert=""></nav><aside class="side-panel" aria-label="옆" inert=""></aside><main class="main"><div class="top-bar">x</div><p>본문</p></main></div><div class="shell-status">y</div>`)
  })

  it('집중 모드: 껍데기 조각이 모두 inert, 머리는 오른쪽 끝만 · 표지(data-focus · style)는 머리 · 셸 · 상태바 바깥에', () => {
    const attrs = { 'data-focus': true as const, style: { '--focus-move': '300ms' } as CSSProperties }
    const html = draw({ focus: { focus: true, opened: true, attrs }, nav, side: { label: '옆', body: null }, topBar: 'x', status: 'y' })
    const mark = 'data-focus="true" style="--focus-move:300ms"'
    expect(html).toBe(
      `<header ${mark} class="app-header"><span class="app-header__title"></span><div class="app-header__end" inert=""></div></header>` +
        `<div class="shell shell--side" ${mark}><nav class="nav" aria-label="활동" inert=""></nav><aside class="side-panel" aria-label="옆" inert=""></aside><main class="main"><div class="top-bar" inert="">x</div><p>본문</p></main></div>` +
        `<div class="shell-status" inert="" ${mark}>y</div>`,
    )
  })

  it('올리기 전(opened 거짓): 머리와 본문만 — 활동 막대 · 옆 패널 · 위 줄 · 상태바는 그리지 않고, 격자는 옆 패널 칸을 그대로 둔다', () => {
    let asked = 0
    const html = draw({ focus: { focus: true, opened: false }, nav: { ...nav, useItems: () => (asked++, {}) }, side: { label: '옆', body: null }, topBar: 'x', status: 'y' })
    expect(asked).toBe(0)
    expect(html).toBe('<header class="app-header"><span class="app-header__title"></span><div class="app-header__end" inert=""></div></header><div class="shell shell--side"><main class="main"><p>본문</p></main></div>')
  })
})

describe('TopHeader · StatusBar — 틀', () => {
  it('머리: 타이틀 · 가운데 · 오른쪽 끝, 타이틀은 바꿀 수 있다', () => {
    const html = renderToStaticMarkup(h(TopHeader, { title: '관리자', center: h('div', { className: 'gs' }), end: h('button', null, '메모'), endInert: true }))
    expect(html).toBe('<header class="app-header"><span class="app-header__title">관리자</span><div class="gs"></div><div class="app-header__end" inert=""><button>메모</button></div></header>')
  })

  it('상태바: 왼쪽 칸 → 한 줄 알림 → 앱 표시 → 오른쪽 끝 (끝 자리는 비어도 있다)', () => {
    const html = renderToStaticMarkup(h(StatusBar, { items: h('span', { className: 'status-bar__item' }, '작가'), note: '목업', marks: h('span', null, '개발 43722'), end: 'v1' }))
    expect(html).toBe('<footer class="status-bar" aria-label="상태바"><span class="status-bar__item">작가</span><span class="status-bar__item status-bar__note" role="note" title="목업">목업</span><span>개발 43722</span><span class="status-bar__item status-bar__end">v1</span></footer>')
    expect(renderToStaticMarkup(h(StatusBar, {}))).toBe('<footer class="status-bar" aria-label="상태바"><span class="status-bar__item status-bar__end"></span></footer>')
  })
})
