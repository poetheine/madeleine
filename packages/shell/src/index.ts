// @madeleine/shell (docs/plan/plan-shell-package.md, 이슈 #100): React 앱끼리 함께 쓰는 셸.
// 걸음 2: 틀(ShellFrame) · 머리(TopHeader) · 상태바(StatusBar). 걸음 3: 활동 막대(ActivityBar — 항목 · 배지 · 톱니) · 옆 패널(SidePanel · SideLink · 깊이 2 메뉴).
// 걸음 4: 위젯 막대(WidgetBar · WidgetToggle) · 상태 기계(WidgetBarProvider · useWidgetBar) · 위젯 Drawer 틀(WidgetDrawer) · 페이지 위젯(PageWidgets · usePageDrawer).
// 걸음 5: 페르소나 없는 모양(identity의 mark · 칸을 안 주면 그 자리도 없음) · 도움말 칸(HelpToggle · helpDrawer · HelpBody — 메모와 같은 Drawer 틀, Madeleine은 켜지 않음).
// Drawer의 몸(Madeleine 공통 메모의 글 칸 · 저장)과 열림 · 핀을 기억할 열쇠는 쓰는 앱이 준다 (정할 것 3 · 11절).
// 지킴 (6-3 · 6-4): 이 패키지는 서버에 묻지 않고(요청 · 알림 연결 없음), 빌드 환경 값 · 열쇠를 읽지 않는다. 라우터는 router.ts 한 파일에서만 (정할 것 2).
// 메뉴 · 옆 패널 · 페이지 서랍(PageDrawer) · 탭 줄(OpenTabs)도 UI 라이브러리 없이 직접 그린다 (이슈 #142, docs/plan/plan-primeui-out.md 3 · 4절)
// 안내 쪽(NoticeView · 자료 Notice · 리액트 전에 그리는 drawNotice, 모양은 notice.css — base.css가 읽는다)은 #209 (docs/plan/plan-notice-pages.md)
// 옆 패널 폭 손잡이(SideResize) · 떠 있는 스크롤바(ScrollArea — foundry에서 옮김)는 #198 (docs/spec/spec-side-panel-width.md)
export { DRAWER_CLOSED, drawerPlace, pageDrawerStep, usePageDrawer, useWidgetBar, WidgetBarProvider, type DrawerMemory, type DrawerTab, type WidgetBarProviderProps } from './model/useWidgetBar'
export { useBottomStrip } from './model/useBottomStrip'
export { ActivityBar, type ActivityBarProps, type ShellActivity, type ShellHome, type ShellIdentity, type ShellLinkActivity, type ShellMark, type ShellNav, type ShellOwnActivity } from './ui/ActivityBar'
export { HELP_IDS, HelpBody, helpDrawer, HelpToggle, pickHelp, type ShellHelpEntry, type ShellHelpLoader } from './ui/Help'
export { Menu, type MenuEntry } from './ui/Menu'
export { OpenTabs, openTabId, type OpenTab, type OpenTabsProps } from './ui/OpenTabs'
export { PageDrawer, type PageDrawerProps } from './ui/PageDrawer'
export { PageWidgets, type PageWidget } from './ui/PageWidgets'
export { PersonaMenu, type ShellPersona, type ShellPersonas } from './ui/PersonaMenu'
export { SettingsMenu, type ShellMenuEntry, type ShellSettings } from './ui/SettingsMenu'
export { SideGroup, SideLink, SidePanel, type ShellScope, type ShellScopeItem, type SideLinkProps } from './ui/SidePanel'
export { SideResize, type SideMemory, type SideResizeProps } from './ui/SideResize'
export { ScrollArea } from './ui/ScrollArea'
export { THUMB_MIN, thumbOf, type Sizes, type Thumb } from './model/thumb'
export { clampSide, firstSide, heightRange, heldBack, readSide, SIDE_DEFAULT, SIDE_MAIN_MIN, SIDE_MAX, SIDE_MIN, SIDE_RANGE, SIDE_STEP, sideKey, sideMax, type SideEdge, type SideRange } from './model/sideWidth'
export { ShellFrame, type ShellFocus, type ShellFocusAttrs, type ShellFrameProps, type ShellSide, type ShellWidgets } from './ui/ShellFrame'
export { StatusBar, type StatusBarProps } from './ui/StatusBar'
export { TopHeader, type TopHeaderProps } from './ui/TopHeader'
export { WidgetBar, type WidgetBarProps } from './ui/WidgetBar'
export { WidgetDrawer, type ShellDrawer, type WidgetDrawerProps } from './ui/WidgetDrawer'
export { WidgetToggle } from './ui/WidgetToggle'
export { NoticeCommand, NoticeView } from './ui/Notice'
export { drawNotice } from './notice-dom'
export { NOTICE_WORDS, noticeRuns, noticeTitle, type Notice, type NoticeLang, type NoticePlace, type NoticeRun, type NoticeStep } from './model/notice'
