// 공통 메모 Drawer의 열림 · 핀 — 이 탭만 (세션 저장소, docs/spec/spec-top-header.md 6-2절 3). 글은 여기에 담지 않는다 (entities/memo)
// 저장소를 못 쓰는 문맥이면 "닫힘 · 핀 없음"
import { browserKey } from '@madeleine/browser-keys'

export const MEMO_TAB_KEY = browserKey('widget-bar.memo')

export type MemoTab = { open: boolean; pinned: boolean }
export const CLOSED: MemoTab = { open: false, pinned: false }

type Area = () => Pick<Storage, 'getItem' | 'setItem'>

export function readMemoTab(area: Area): MemoTab {
  try {
    const v: unknown = JSON.parse(area().getItem(MEMO_TAB_KEY) ?? 'null')
    if (v && typeof v === 'object') return { open: (v as MemoTab).open === true, pinned: (v as MemoTab).pinned === true }
  } catch {
    // 꼴이 다르거나 막혔으면 닫힘
  }
  return CLOSED
}

export function keepMemoTab(area: Area, { open, pinned }: MemoTab) {
  try {
    area().setItem(MEMO_TAB_KEY, JSON.stringify({ open, pinned }))
  } catch {
    // 기억 못 해도 화면은 그대로
  }
}
