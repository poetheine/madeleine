// @madeleine/shell의 페르소나 없는 모양 · 도움말 칸 · 패키지 지킴 (docs/plan/plan-shell-package.md 4절 · 7절 · 6-3 · 6-4 · 8-4, 이슈 #100 걸음 5).
// shell-frame · shell-nav · shell-widgets.test.ts와 같은 길: 앱 시험 자리에서 패키지를 부르고, DOM 없는 Node라 정적 HTML 글로 견준다.
// 눈으로 볼 곳은 개발 주소 /dev/shell-bare (shell-behavior.mjs --bare가 잰다)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { createElement as h, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { HELP_IDS, HelpBody, helpDrawer, HelpToggle, pickHelp, ShellFrame, WidgetBarProvider, type DrawerTab, type ShellFrameProps, type ShellHelpEntry } from '@madeleine/shell'

const at = (path: string, node: ReactNode, open?: DrawerTab) =>
  renderToStaticMarkup(
    h(MemoryRouter, { initialEntries: [path] }, h(WidgetBarProvider, { drawerId: HELP_IDS.drawerId, buttonId: HELP_IDS.buttonId, remember: open ? { read: () => open, keep: () => undefined } : undefined }, node)),
  )
const frame = (props: Partial<ShellFrameProps>, path = '/x', open?: DrawerTab) => at(path, h(ShellFrame, props, h('p', null, '본문')), open)
const noSvg = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>').replaceAll(' data-discover="true"', '')

const HELP: ShellHelpEntry[] = [
  { id: 'start', title: '처음', body: h('p', null, '처음 글') },
  { id: 'svc', title: '서비스', paths: ['/admin'], body: h('p', null, '서비스 글') },
  { id: 'logs', title: '기록', paths: ['/admin/logs'], body: () => Promise.resolve({ default: () => h('p', null, '늦은 글') }) },
]

describe('페르소나 없는 모양 (4절 · 정할 것 4)', () => {
  const MARK = { kind: 'mark', badge: '관', label: '관리자 (목업)' } as const

  it('앱 표지: 배지 자리(li.nav__persona)에 누르지 않는 span — 단추 · tabindex · 메뉴 없음', () => {
    const html = noSvg(frame({ nav: { home: { to: '/admin', title: '관리자 홈' }, identity: MARK } }))
    expect(html).toContain('<li class="nav__persona"><span class="persona-badge persona-badge--mark" role="img" aria-label="관리자 (목업)" title="관리자 (목업)">관</span></li>')
    const persona = html.slice(html.indexOf('nav__persona'), html.indexOf('</li>', html.indexOf('nav__persona')))
    expect(persona).not.toMatch(/<button|tabindex|aria-haspopup/)
  })

  it('accent를 주면 표지 바탕만 그 색', () => {
    expect(frame({ nav: { home: { to: '/', title: '홈' }, identity: { ...MARK, accent: '#123456' } } })).toContain('role="img" style="background:#123456"')
  })

  it('표지의 커서는 기본 — shell.css의 --mark 규칙이 .persona-badge(cursor: pointer)보다 뒤', () => {
    const css = readFileSync(new URL('../../../packages/shell/src/shell.css', import.meta.url), 'utf8')
    const base = css.indexOf('.persona-badge {')
    const mark = css.indexOf('.persona-badge--mark { cursor: default; }')
    expect(base).toBeGreaterThan(-1)
    expect(mark).toBeGreaterThan(base)
  })

  it('톱니 · 옆 패널 · 위 줄 · 상태바 · 위젯 막대를 안 주면 그 칸도 없다 — 머리 · 활동 막대 · 본문만', () => {
    const html = noSvg(frame({ nav: { home: { to: '/admin', title: '관리자 홈' }, identity: MARK } }))
    expect(html).toBe(
      '<header class="app-header"><span class="app-header__title"></span><div class="app-header__end"></div></header>' +
        '<div class="shell"><nav class="nav" aria-label="활동"><ul class="nav__list"><li class="nav__home"><a class="nav__home-link" aria-label="홈" title="관리자 홈" href="/admin"><svg/></a></li>' +
        '<li class="nav__persona"><span class="persona-badge persona-badge--mark" role="img" aria-label="관리자 (목업)" title="관리자 (목업)">관</span></li></ul>' +
        '<ul class="nav__list nav__list--end"></ul></nav><main class="main"><p>본문</p></main></div>',
    )
  })

  it('topBar · status: false · null · undefined · true는 모두 "없음" — 빈 칸이 서지 않는다 (걸음 2의 남긴 것)', () => {
    const none = frame({})
    for (const v of [false, null, undefined, true] as const) {
      expect(frame({ topBar: v })).toBe(none)
      expect(frame({ status: v })).toBe(none)
    }
    expect(frame({ topBar: h('i', null, '줄') })).toContain('<div class="top-bar"><i>줄</i></div>')
    expect(frame({ status: h('b', null, '상태') })).toContain('<div class="shell-status"><b>상태</b></div>')
  })
})

describe('도움말 칸 — 고르는 글 (pickHelp)', () => {
  it('paths가 가장 길게 맞는 글 · 주소 경계에서만 맞음 · 맞는 것이 없으면 맨 앞 글', () => {
    expect(pickHelp(HELP, '/admin')?.id).toBe('svc')
    expect(pickHelp(HELP, '/admin/s/a')?.id).toBe('svc')
    expect(pickHelp(HELP, '/admin/logs')?.id).toBe('logs')
    expect(pickHelp(HELP, '/admin/logs/1')?.id).toBe('logs')
    expect(pickHelp(HELP, '/adminx')?.id).toBe('start')
    expect(pickHelp(HELP, '/')?.id).toBe('start')
    expect(pickHelp([], '/')).toBeUndefined()
  })
})

describe('도움말 칸 — 몸 · 단추 · Drawer (7절 · 정할 것 8 · 9)', () => {
  it('글이 둘 이상이면 차례(지금 글에 aria-current) + 지금 글, 손으로 열면 초점이 갈 article', () => {
    const html = at('/admin', h(HelpBody, { entries: HELP }))
    expect(html).toBe(
      '<div class="shell-help"><nav class="shell-help__topics" aria-label="도움말 차례"><ul>' +
        '<li><button type="button" class="shell-help__topic">처음</button></li>' +
        '<li><button type="button" class="shell-help__topic" aria-current="true">서비스</button></li>' +
        '<li><button type="button" class="shell-help__topic">기록</button></li></ul></nav>' +
        '<article id="shell-help-title-entry" class="shell-help__entry" aria-labelledby="shell-help-title-entry-title" tabindex="-1"><h3 id="shell-help-title-entry-title">서비스</h3>' +
        '<div class="shell-help__text"><p>서비스 글</p></div></article></div>',
    )
  })

  it('글이 하나면 차례 없음 · 없으면 아무것도', () => {
    expect(at('/', h(HelpBody, { entries: [HELP[0]] }))).not.toContain('shell-help__topics')
    expect(at('/', h(HelpBody, { entries: [] }))).toBe('')
  })

  it('늦게 읽는 글: 읽기 전에는 "읽는 중…" (정적 그리기는 기다리지 않는다)', () => {
    const html = at('/admin/logs', h(HelpBody, { entries: HELP }))
    expect(html).toContain('<h3 id="shell-help-title-entry-title">기록</h3><div class="shell-help__text"><p class="muted">읽는 중…</p></div>')
  })

  it('`?` 단추: 위젯 막대 아이콘 판 — 이름표 "도움말" · 도움말 Drawer를 가리킨다', () => {
    expect(noSvg(at('/', h(HelpToggle)))).toBe('<button type="button" id="shell-help-button" aria-label="도움말" title="도움말" aria-expanded="false" aria-controls="shell-help" data-memo-toggle="true"><svg/></button>')
  })

  it('helpDrawer: 메모와 같은 Drawer 틀 — 제목 "도움말" · 초점 자리 · 몸', () => {
    const d = helpDrawer(HELP)
    expect([d.title, d.titleId, d.focusId]).toEqual(['도움말', 'shell-help-title', 'shell-help-title-entry'])
    expect(helpDrawer(HELP, { title: 'Help', titleId: 'h' })).toMatchObject({ title: 'Help', titleId: 'h', focusId: 'h-entry' })
  })

  it('ShellFrame에 끼우면: 셸 → 도움말 Drawer(닫힘) → 위젯 막대(아래 묶음에 `?`)', () => {
    const html = noSvg(frame({ widgets: { items: h(HelpToggle), drawer: helpDrawer(HELP) } }, '/admin'))
    expect(html).toContain(
      '</div><aside inert="" id="shell-help" class="widget-drawer" aria-labelledby="shell-help-title" hidden=""></aside>' +
        '<nav class="widget-bar" aria-label="위젯 막대"><div class="widget-bar__group"></div><div class="widget-bar__group"><button type="button" id="shell-help-button" aria-label="도움말"',
    )
  })

  it('열린 채(기억이 열림 · 핀): 머리(제목 · 핀 · 닫기) + 몸에 지금 주소의 글', () => {
    const html = noSvg(frame({ widgets: { items: h(HelpToggle), drawer: helpDrawer(HELP) } }, '/admin/s/a', { open: true, pinned: true }))
    expect(html).toContain('<aside id="shell-help" class="widget-drawer" aria-labelledby="shell-help-title" data-docked="true"><header class="widget-drawer__head"><h2 id="shell-help-title">도움말</h2>')
    expect(html).toContain('<div class="widget-drawer__body"><div class="shell-help">')
    expect(html).toContain('<h3 id="shell-help-title-entry-title">서비스</h3>')
  })
})

describe('Drawer 머리 단추 모양 (걸음 5 — 앱에서 셸로)', () => {
  it('.drawer__close의 모양 규칙은 shell.css에 하나, 앱 styles.css에는 없다', () => {
    const shell = readFileSync(new URL('../../../packages/shell/src/shell.css', import.meta.url), 'utf8')
    const app = readFileSync(new URL('../src/app/styles.css', import.meta.url), 'utf8')
    expect(shell.match(/^\.drawer__close \{/gm)).toHaveLength(1)
    expect(app).not.toContain('.drawer__close')
  })
})

// 6-3 · 6-4 · 정할 것 2 · 5: 패키지는 서버에 묻지 않고 · 빌드 환경 값 · 열쇠 · 저장소를 모르고, 라우터는 한 파일 · 앞서 쓰던 부품 라이브러리는 없다
describe('패키지 지킴 (packages/shell/src — 주석까지)', () => {
  const SRC = new URL('../../../packages/shell/src/', import.meta.url).pathname
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]))
  const all = files(SRC).map((f) => ({ rel: relative(SRC, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))

  it('파일을 읽었다 (빈 목록으로 통과하지 않게)', () => {
    expect(all.length).toBeGreaterThan(10)
  })

  it.each(['import.meta.env', 'fetch(', 'EventSource', 'getJson', 'license', 'sessionStorage', 'localStorage', 'gliam.'])('"%s" 0개', (word) => {
    expect(all.filter((f) => f.text.includes(word)).map((f) => f.rel)).toEqual([])
  })

  it('react-router는 router.ts에만 · 앞서 쓰던 부품 라이브러리를 부르는 파일은 없다', () => {
    expect(all.filter((f) => f.text.includes('react-router')).map((f) => f.rel)).toEqual(['router.ts'])
    expect(all.filter((f) => f.text.includes('@prime')).map((f) => f.rel)).toEqual([])
  })
})
