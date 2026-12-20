import type { ReactNode } from 'react'
import { useWidgetBar } from '../model/useWidgetBar'

// 위젯 Drawer를 여닫는 단추 (plan-shell-package.md 3-3 #21 · 3-6, 이슈 #100 걸음 4 — 옛 자리 apps/core widgets/widget-bar MemoToggle):
// icon을 주면 위젯 막대 아래 묶음의 아이콘 단추(이름표 = label), 안 주면 머리 오른쪽 끝의 글자 단추(.app-header__button). 둘 다 같은 Drawer를 가리킨다.
// data-memo-toggle: Drawer가 "바깥 누름"으로 보지 않는 표지 — 이름은 걸음 4 전 그대로 (앱 CSS · 선택자가 읽는다)
export function WidgetToggle({ label, icon }: { label: string; icon?: ReactNode }) {
  const { off, open, toggle, drawerId, buttonId } = useWidgetBar()
  const bar = icon != null && icon !== false
  return (
    <button
      type="button"
      id={bar ? buttonId : undefined}
      className={bar ? (open ? 'on' : undefined) : 'app-header__button'}
      aria-label={bar ? label : undefined}
      title={bar ? label : undefined}
      aria-expanded={open}
      aria-controls={off ? undefined : drawerId}
      inert={off}
      data-memo-toggle
      onClick={(e) => toggle(e.currentTarget)}
    >
      {bar ? icon : label}
    </button>
  )
}
