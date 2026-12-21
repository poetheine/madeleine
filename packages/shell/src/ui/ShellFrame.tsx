import type { CSSProperties, ReactNode } from 'react'
import { ActivityBar, type ShellNav } from './ActivityBar'
import { SidePanel, type ShellScope } from './SidePanel'
import { SideResize, type SideMemory } from './SideResize'
import { TopHeader, type TopHeaderProps } from './TopHeader'
import { WidgetBar } from './WidgetBar'
import { WidgetDrawer, type ShellDrawer } from './WidgetDrawer'

// 셸 틀 (plan-shell-package.md 3-1 · 5-1, 이슈 #100 걸음 2 · 3 · 4): 칸 나누기와 활동 막대 · 옆 패널 · 위젯 막대 · 위젯 Drawer의 틀을 안다 — 머리 · 활동 막대 | 옆 패널 | 본문(위 줄 + 페이지) | 오른쪽 끝(위젯 막대) · 상태바.
// 칸을 채우는 것(활동 막대의 항목 · 옆 패널 몸 · 위 줄 내용 · 상태바 칸 · 위젯 Drawer의 몸 · 음성 …)은 쓰는 앱이 준다. 페르소나 · API를 모른다 (라우터는 router.ts 한 곳에서만).
//
// 그리는 차례 (형제 차례가 CSS 약속이다 — 바꾸지 않는다):
//   before → header.app-header → wrap( div.shell[data-persona] · div.shell-status ) → aside.widget-drawer → nav.widget-bar → after
//   - before: 머리 앞 형제 (Madeleine 배경 영상 — `.focus-bg[data-on] ~ .app-header` 형제 선택자라 앞이어야 한다, 3-8 #47)
//   - widgets: 위젯 Drawer · 위젯 막대 (걸음 4 — 그 전에는 after 안). `:root:has(.widget-drawer[data-docked])`가 --rightside-w를 바꾼다.
//     상태 기계(WidgetBarProvider)는 쓰는 앱이 이 틀 밖에 감싼다 — 머리의 여닫는 단추 · 본문의 페이지 위젯도 같은 상태를 읽는다
//   - after: 틀 뒤 형제 (Madeleine 음성 구석)
//   - wrap: 셸 몸과 상태바를 감쌀 것 (Madeleine은 페르소나의 데이터 Provider — key가 바뀌면 앞 페르소나의 데이터가 내려간다, 3-7 #45)
// `class="shell"`과 `data-persona`는 페르소나 바꾸기 전환이 기다리는 표지다 (`.shell[data-persona="…"]`, 3-7 #44)

// 집중 모드의 표지 (3-8 #46): 상태 기계는 앱에 있고, 틀은 받은 값을 숨고 나오는 조각의 바깥(머리 · 셸 · 상태바)에 건다
export type ShellFocusAttrs = { 'data-focus'?: true; 'data-toggled'?: true; style?: CSSProperties }
export type ShellFocus = {
  focus: boolean // 집중 모드 — 활동 막대 · 옆 패널 · 위 줄 · 상태바가 inert, 머리는 오른쪽 끝만 inert
  opened: boolean // 껍데기 조각(활동 막대 · 옆 패널 · 위 줄 · 상태바)을 올렸나 — 거짓이면 그리지 않는다 (처음 펼칠 때 올림)
  attrs?: ShellFocusAttrs
}
const NO_FOCUS: ShellFocus = { focus: false, opened: true }

// 옆 패널: aside의 접근성 이름 · 깊이 2 고르기(없으면 머리 없음) · 몸 · 폭을 기억할 곳(#198 — 주면 오른쪽 경계에 폭 손잡이, 안 주면 늘 처음 폭. 저장소 · 열쇠는 앱이 정한다)
export type ShellSide = { label: string; scope?: ShellScope; body: ReactNode; width?: SideMemory }

// 오른쪽 끝 (3-6 #33 · #36): 위젯 막대 아래 묶음의 항목 + 그 단추가 여는 Drawer(틀은 패키지, 몸 · 제목은 앱). 없음은 false · null · undefined 모두 같다
export type ShellWidgets = { items?: ReactNode; drawer?: ShellDrawer | null | false }

export type ShellFrameProps = {
  header?: Pick<TopHeaderProps, 'title' | 'center' | 'end'> // 머리의 타이틀 · 가운데 · 오른쪽 끝
  nav?: ShellNav // 활동 막대 (nav.nav)의 항목 — 없으면 막대 칸도 없다. 집중 모드 · inertNav면 막대에 inert를 건다
  side?: ShellSide | null // 없으면 옆 패널 칸도 없다 (.shell만, .shell--side 없음)
  topBar?: ReactNode // 위 줄(.top-bar)의 내용 — 없으면(null · undefined · false) 위 줄 자리도 없다
  status?: ReactNode // 상태바 (보통 <StatusBar>) — div.shell-status가 감싼다. 없으면(null · undefined · false) 그 자리도 없다
  widgets?: ShellWidgets | null | false // 위젯 막대 · 위젯 Drawer — 없으면 둘 다 없다. 집중 모드면 둘에 inert와 표지(attrs)를 건다
  before?: ReactNode
  after?: ReactNode
  wrap?: (body: ReactNode) => ReactNode
  focus?: ShellFocus // 안 주면 집중 모드 없음 (늘 펼침)
  personaKey?: string // div.shell의 data-persona — 페르소나가 없는 앱은 안 준다
  inertNav?: boolean // 활동 막대 · 옆 패널을 눌러도 아무 일 없게 (HTML inert, 모양은 그대로) — Madeleine 시안용 더미 껍데기 (3-10 #66)
  children?: ReactNode // 본문 (main.main 안, 위 줄 다음)
}

// 칸이 있나: null · undefined · false(`cond && <X/>` 꼴) · true는 모두 "없음" — 빈 칸이 서지 않게 (걸음 5, Reviewer 걸음 2)
const present = (node: ReactNode) => node != null && typeof node !== 'boolean'

const withoutKey = ({ key: _key, ...rest }: ShellNav) => rest // key는 요소의 열쇠로만 (props로 펼치지 않는다)

// 위젯 Drawer: 집중 모드면 inert · 표지를 걸고 바깥 누름 · Esc로 닫기를 쉰다 (숨은 동안). 속성 차례는 걸음 4 전과 같게 inert → 표지 → 틀의 것
function Drawer({ drawer: { body, ...rest }, focus, attrs }: { drawer: ShellDrawer; focus: boolean; attrs?: ShellFocusAttrs }) {
  return (
    <WidgetDrawer inert={focus} {...attrs} {...rest} suspend={focus}>
      {body}
    </WidgetDrawer>
  )
}

export function ShellFrame({ header, nav, side, topBar, status, widgets, before, after, wrap, focus: { focus, opened, attrs } = NO_FOCUS, personaKey, inertNav, children }: ShellFrameProps) {
  const navInert = !!inertNav || focus
  const body = (
    <>
      <div className={side ? 'shell shell--side' : 'shell'} data-persona={personaKey} {...attrs}>
        {opened && nav && <ActivityBar key={nav.key} {...withoutKey(nav)} inert={navInert} />}
        {opened && side && (
          <aside className="side-panel" aria-label={side.label} inert={navInert}>
            <SidePanel scope={side.scope}>{side.body}</SidePanel>
            {side.width && <SideResize memory={side.width} />}
          </aside>
        )}
        <main className="main">
          {opened && present(topBar) && (
            <div className="top-bar" inert={focus}>
              {topBar}
            </div>
          )}
          {children}
        </main>
      </div>
      {opened && present(status) && (
        <div className="shell-status" inert={focus} {...attrs}>
          {status}
        </div>
      )}
    </>
  )
  return (
    <>
      {before}
      {/* 머리는 집중 모드에서도 그 자리에 선다 — 오른쪽 끝만 inert (plan-focus-search.md 11-1절). 같은 요소라 펼쳐도 칸이 이어진다 */}
      <TopHeader {...attrs} endInert={focus} title={header?.title} center={header?.center} end={header?.end} />
      {wrap ? wrap(body) : body}
      {widgets ? (
        <>
          {widgets.drawer ? <Drawer drawer={widgets.drawer} focus={focus} attrs={attrs} /> : null}
          <WidgetBar inert={focus} {...attrs} items={widgets.items} />
        </>
      ) : null}
      {after}
    </>
  )
}
