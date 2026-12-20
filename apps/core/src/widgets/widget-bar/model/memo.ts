import type { DrawerMemory } from '@madeleine/shell'
import { keepMemoTab, readMemoTab } from './tab'

// 공통 메모를 셸의 위젯 상태 기계(@madeleine/shell WidgetBarProvider)에 끼우는 값 (docs/plan/plan-shell-package.md 3-6 · 11절, 이슈 #100 걸음 4).
// id와 열쇠는 걸음 4 전과 같다 — 바꾸면 사용자의 지금 열림 · 핀이 풀리고(열쇠), 화면의 aria · 초점 자리가 달라진다(id)

export const MEMO_DRAWER_ID = 'widget-memo'
export const MEMO_TEXT_ID = 'widget-memo-text'
export const MEMO_BAR_BUTTON_ID = 'widget-bar-memo'
export const MEMO_TITLE_ID = 'widget-memo-title'

// 열림 · 핀의 기억: 이 탭의 세션 저장소, 열쇠 madeleine.widget-bar.memo (tab.ts)
const session = () => window.sessionStorage
export const MEMO_TAB: DrawerMemory = { read: () => readMemoTab(session), keep: (tab) => keepMemoTab(session, tab) }
