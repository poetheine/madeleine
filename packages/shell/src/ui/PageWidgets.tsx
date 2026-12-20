import { Icon, type IconName } from '@madeleine/icons'
import { createPortal } from 'react-dom'
import { useWidgetBar } from '../model/useWidgetBar'

export type PageWidget = {
  key: string
  id?: string // 단추의 id — 서랍을 닫을 때 초점이 돌아올 자리 (PageDrawer의 buttonId)
  label: string
  title?: string
  icon: IconName
  on: boolean // 열려 있다
  dot?: string // 점 표시 (상태 이름)
  onToggle: () => void
}

// 페이지가 제 위젯 목록을 껍데기 막대의 위쪽에 낸다. 글의 언어는 페이지 것이라 lang을 따로 받는다 (막대는 페이지 밖)
// (plan-shell-package.md 3-6 #35, 이슈 #100 걸음 4 — 옛 자리 apps/core widgets/widget-bar. Madeleine 에이전트 공간이 쓴다)
export function PageWidgets({ label, lang, widgets }: { label: string; lang?: string; widgets: PageWidget[] }) {
  const { slot } = useWidgetBar()
  if (!slot) return null
  return createPortal(
    <div role="group" className="widget-bar__group" aria-label={label} lang={lang}>
      {widgets.map(({ key, id, label: name, title, icon, on, dot, onToggle }) => (
        <button key={key} id={id} type="button" className={on ? 'on' : undefined} aria-pressed={on} aria-label={name} title={title ?? name} onClick={onToggle}>
          <Icon name={icon} />
          {dot && <span className="widget-bar__dot" data-state={dot} aria-hidden />}
        </button>
      ))}
    </div>,
    slot,
  )
}
