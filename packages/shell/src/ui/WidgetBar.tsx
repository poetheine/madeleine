import type { ComponentProps, ReactNode } from 'react'
import { useWidgetBar } from '../model/useWidgetBar'

// 위젯 막대 (plan-shell-package.md 3-6 #33, 이슈 #100 걸음 4 — 옛 자리 apps/core widgets/widget-bar): 셸 오른쪽 끝에 늘 있다 (머리와 상태바 사이).
// 위 = 페이지의 위젯(PageWidgets가 채움), 아래 = 쓰는 앱이 준 항목(items — Madeleine은 공통 메모 단추, 도움말 단추(HelpToggle)도 이 묶음에 — Madeleine은 켜지 않음)
export type WidgetBarProps = Omit<ComponentProps<'nav'>, 'className' | 'children'> & { items?: ReactNode }

export function WidgetBar({ items, ...props }: WidgetBarProps) {
  const { setSlot } = useWidgetBar()
  return (
    <nav {...props} className="widget-bar" aria-label="위젯 막대">
      <div ref={setSlot} className="widget-bar__group" />
      <div className="widget-bar__group">{items}</div>
    </nav>
  )
}
