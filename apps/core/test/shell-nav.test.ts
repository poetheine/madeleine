// @madeleine/shell의 활동 막대 · 옆 패널 (docs/plan/plan-shell-package.md 3-2 · 3-4 · 4절 · 5-3, 이슈 #100 걸음 3)
// 걸음 2의 shell-frame.test.ts와 같은 방식: 패키지에 시험 도구가 없어 앱 시험 자리에서 부르고, DOM 없는 Node라 정적 HTML 글로 견준다.
// 막대는 react-router의 NavLink · Link(router.ts)를 쓰므로 메모리 라우터 안에서 그린다.
// 닫힌 메뉴는 몸이 DOM에 없다 — 단추까지만
import { createElement as h, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { ActivityBar, ShellFrame, SideGroup, SideLink, SidePanel, type ActivityBarProps, type ShellActivity } from '@madeleine/shell'

const at = (path: string, node: ReactNode) => renderToStaticMarkup(h(MemoryRouter, { initialEntries: [path] }, node))
const bar = (props: Partial<ActivityBarProps>, path = '/x') => at(path, h(ActivityBar, { home: { to: '/today', title: '작가 홈' }, ...props }))
// 위 목록의 홈 다음 li 하나 (고리 항목 하나만 준 막대에서)
const firstItem = (html: string) => {
  const from = html.indexOf('</li><li') + '</li>'.length
  return html.slice(from, html.indexOf('</ul>', from))
}
const noDiscover = (s: string) => s.replaceAll(' data-discover="true"', '') // react-router가 붙이는 표지 (화면에도 같다)

describe('ActivityBar — 틀과 차례', () => {
  it('최소: nav "활동" · 위 목록(홈만) · 아래 목록(빈) — 숨은 제목 · 배지 · ⓘ · 톱니는 주지 않으면 없다', () => {
    const html = noDiscover(bar({})).replace(/<svg[\s\S]*?<\/svg>/, '<svg/>')
    expect(html).toBe('<nav class="nav" aria-label="활동"><ul class="nav__list"><li class="nav__home"><a class="nav__home-link" aria-label="홈" title="작가 홈" href="/today"><svg/></a></li></ul><ul class="nav__list nav__list--end"></ul></nav>')
  })

  it('숨은 제목 → 홈 → 배지 → 위 항목 차례, 아래는 항목 → ⓘ → 톱니', () => {
    const html = bar({
      appName: 'Madeleine',
      identity: { kind: 'mark', badge: '관', label: '관리자' },
      activities: [{ key: 'a', render: () => h('b', null, '제 그림'), itemClass: 'nav__agents-item' }, { key: 'b', to: '/books', label: '책', icon: 'book', ready: true }],
      endActivities: [{ key: 'c', render: () => h('i', null, '끝') }],
      note: '메모 글',
      settings: { items: [] },
    })
    const order = ['<h1 class="sr-only">Madeleine</h1>', 'class="nav__home"', 'class="nav__persona"', '<li class="nav__agents-item"><b>제 그림</b></li>', 'aria-label="책"', 'nav__list--end', '<li><i>끝</i></li>', '<span class="nav__note" role="note" aria-label="메모 글" title="메모 글" tabindex="0">', 'nav__settings']
    const pos = order.map((s) => html.indexOf(s))
    expect(pos.every((x) => x >= 0)).toBe(true)
    expect([...pos].sort((a, b) => a - b)).toEqual(pos)
  })
})

describe('ActivityBar — 고리 항목 그리기 규칙 (3-2 #12)', () => {
  const one = (a: ShellActivity, path = '/x') => noDiscover(firstItem(bar({ activities: [a] }, path))).replace(/<svg[\s\S]*?<\/svg>/, '<svg/>')
  it('준비 중: 흐린 span + aria-disabled · "(준비 중)" 이름표 · "— 준비 중" 제목', () => {
    expect(one({ key: 'k', to: '/k', label: '거래', icon: 'book', ready: false })).toBe('<li><span class="nav__off" aria-disabled="true" aria-label="거래 (준비 중)" title="거래 — 준비 중"><svg/></span></li>')
  })
  it('href: 새 창 고리 (noreferrer · ↗)', () => {
    expect(one({ key: 'k', href: 'https://example.com', label: '문서', icon: 'book', ready: true })).toBe('<li><a href="https://example.com" target="_blank" rel="noreferrer" aria-label="문서 (새 창)" title="문서 ↗"><svg/></a></li>')
  })
  it('to: NavLink — 그 주소에 있으면 active · aria-current, muted면 nav__muted', () => {
    expect(one({ key: 'k', to: '/books', label: '책', icon: 'book', ready: true }, '/books')).toBe('<li><a aria-label="책" title="책" aria-current="page" class="active" href="/books"><svg/></a></li>')
    expect(one({ key: 'k', to: '/books', label: '책', icon: 'book', ready: true, muted: true })).toBe('<li><a aria-label="책" title="책" class="nav__muted" href="/books"><svg/></a></li>')
  })
  it('lit: 다른 주소에 있어도 밝게 — 지금 화면은 아니므로 aria-current는 없다', () => {
    expect(one({ key: 'k', to: '/books', label: '책', icon: 'book', ready: true, lit: true }, '/set/a')).toBe('<li><a aria-label="책" title="책" class="active" href="/books"><svg/></a></li>')
  })
  it('end: 아래 주소에서는 밝히지 않는다 (end 없으면 밝힘)', () => {
    expect(one({ key: 'k', to: '/books', label: '책', icon: 'book', ready: true, end: true }, '/books/1')).not.toContain('active')
    expect(one({ key: 'k', to: '/books', label: '책', icon: 'book', ready: true }, '/books/1')).toContain('class="active"')
  })
  it('useItems를 주면 activities · endActivities 대신 그 값', () => {
    const html = bar({ activities: [{ key: 'x', render: () => 'static' }], useItems: () => ({ activities: [{ key: 'y', render: () => 'hook' }] }) })
    expect(html).toContain('<li>hook</li>')
    expect(html).not.toContain('static')
  })
})

describe('ActivityBar — 배지 두 모양 (3-2 #10 · 4절)', () => {
  const persona = (html: string) => html.slice(html.indexOf('<li class="nav__persona">'), html.indexOf('</li>', html.indexOf('<li class="nav__persona">')) + 5)
  it('personas: 메뉴 단추 — 지금 페르소나의 색 · 글자 · "페르소나: 이름 (바꾸기)"', () => {
    const p = { id: 'writer', name: '작가', badge: 'G', accent: 'rgb(1, 2, 3)' }
    const html = persona(bar({ identity: { kind: 'personas', list: [p], current: p, onSwitch: () => {} } }))
    expect(html).toMatch(/^<li class="nav__persona"><button [^>]*>G<\/button><\/li>$/)
    expect(html).toMatch(/class="[^"]*\bpersona-badge"/)
    expect(html).toContain('style="background:rgb(1, 2, 3)"')
    expect(html).toContain('aria-label="페르소나: 작가 (바꾸기)"')
    expect(html).toContain('title="작가"')
  })
  it('mark: 누르지 않는 표지 — 같은 자리(li.nav__persona) · 단추 아님', () => {
    const html = persona(bar({ identity: { kind: 'mark', badge: '관', label: '로컬 서비스 관리자', accent: 'red' } }))
    expect(html).toBe('<li class="nav__persona"><span class="persona-badge persona-badge--mark" role="img" style="background:red" aria-label="로컬 서비스 관리자" title="로컬 서비스 관리자">관</span></li>')
  })
})

describe('ActivityBar — 톱니 (3-2 #15)', () => {
  it('activePaths의 주소에 있으면 밝게, 아니면 그냥', () => {
    const s = { items: [], activePaths: ['/settings'] }
    expect(bar({ settings: s }, '/settings')).toContain('nav__settings active')
    expect(bar({ settings: s }, '/books')).not.toContain('nav__settings active')
    expect(bar({ settings: s }, '/books')).toContain('nav__settings')
  })
})

describe('ShellFrame — 활동 막대 · 옆 패널을 패키지 틀로 (inert)', () => {
  const frame = (props: Record<string, unknown>) => at('/x', h(ShellFrame, { nav: { home: { to: '/', title: '홈' } }, side: { label: '작업 공간', body: h('p', null, '몸') }, ...props }, h('p', null, '본문')))
  it('보통: 막대 · 옆 패널 모두 inert 없음, 옆 패널 몸은 스크롤되는 칸(side-panel__body — 떠 있는 스크롤바, #198) 안', () => {
    const html = frame({})
    expect(html).toContain('<nav class="nav" aria-label="활동"><ul')
    expect(html).toContain('<aside class="side-panel" aria-label="작업 공간"><div class="scroll-area side-panel__body"><div class="scroll-area__view"><div>')
    expect(html).toContain('<p>몸</p>')
  })
  it('inertNav: 막대 · 옆 패널 inert', () => {
    const html = frame({ inertNav: true })
    expect(html).toContain('<nav class="nav" aria-label="활동" inert="">')
    expect(html).toContain('<aside class="side-panel" aria-label="작업 공간" inert="">')
  })
  it('집중 모드: 막대 inert · 올리기 전이면 막대 · 옆 패널 없음', () => {
    expect(frame({ focus: { focus: true, opened: true } })).toContain('<nav class="nav" aria-label="활동" inert="">')
    const closed = frame({ focus: { focus: true, opened: false } })
    expect(closed).not.toContain('class="nav"')
    expect(closed).not.toContain('side-panel')
  })
  it('nav를 안 주면 막대 칸도 없다', () => {
    expect(frame({ nav: undefined })).not.toContain('class="nav"')
  })
})

describe('SidePanel — 깊이 2 머리 (3-4 #24)', () => {
  const item = { id: 'gliam', label: 'Gliam', badge: 'G', to: '/books' }
  it('scope가 있으면 머리에 고르기 단추 ("작업 공간: Gliam (바꾸기)") · 없으면 머리 없이 몸만', () => {
    const withScope = at('/books', h(SidePanel, { scope: { label: '작업 공간', items: [item], current: item } }, h('p', null, '몸')))
    expect(withScope).toContain('aria-label="작업 공간: Gliam (바꾸기)"')
    expect(withScope).toContain('<span class="side-title__badge side-title__badge--gliam" aria-hidden="true">G</span>')
    expect(withScope).toContain('<p>몸</p>')
    const bare = at('/books', h(SidePanel, {}, h('p', null, '몸')))
    expect(bare).not.toContain('side-title')
    expect(bare).toContain('<p>몸</p>')
  })
  it('묶음의 이름은 목록의 이름이고, 고른 줄은 주소가 아니라 앱이 정한다', () => {
    const html = at('/books', h(SideGroup, { label: '책' }, h(SideLink, { to: '/books', active: false }, '전체 목록'), h(SideLink, { to: '/other', active: true, title: '전체 글', mark: h('i') }, '긴 제목')))
    const id = /class="side-group__label" id="([^"]+)">책</.exec(html)?.[1]
    expect(html).toContain(`<ul aria-labelledby="${id}">`)
    expect(noDiscover(html)).toContain('<a class="side-link" title="전체 목록" href="/books"><span class="side-link__text">전체 목록</span></a>')
    expect(noDiscover(html)).toContain('<a class="side-link active" aria-current="page" title="전체 글" href="/other"><span class="side-link__text">긴 제목</span><i></i></a>')
  })
})
