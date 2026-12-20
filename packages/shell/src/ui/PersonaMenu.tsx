import type { ReactNode } from 'react'
import { Menu } from './Menu'

// 페르소나 배지 + 바꾸기 메뉴 (plan-shell-package.md 3-2 #10 · 5-3). 활동 막대 맨 위 홈 아래 (Slack · Discord의 워크스페이스 줄 자리).
// 셸은 메뉴 모양 · 표시 규칙만 — 목록(켠 것만 · 정한 순서 · 기본 · 숨김)과 바꾸기는 앱이 준다 (Madeleine: 내 페르소나 고름 · usePersonaNavigate)
// 메뉴는 한 단: 사용자는 자기 페르소나 몇 개만 보니 묶음 머리를 두지 않는다. 이름은 앱이 다 만든 것(끝 단 이름)
// 지금 것은 다시 부르지 않는다 (p.id !== current.id)

// 셸이 아는 페르소나 — 작게 줄인 모양 (3-7 #39). isDefault = "기본" · shellOnly = "껍데기" · hidden = 꺼졌지만 지금 것이라 남음 ("숨김")
export type ShellPersona = { id: string; name: string; badge: ReactNode; accent?: string; isDefault?: boolean; shellOnly?: boolean; hidden?: boolean }
export type ShellPersonas = {
  kind: 'personas'
  list: ShellPersona[] // 메뉴에 보일 것만, 보일 차례대로
  current: ShellPersona
  onSwitch: (id: string) => void // 바꾸기 — 전환 · 주소 · 기억은 앱 (5-3)
  label?: string // 메뉴 머리 · 배지 이름표의 앞말 (기본 "페르소나")
}

export function PersonaMenu({ list, current, onSwitch, label = '페르소나' }: ShellPersonas) {
  return (
    <Menu
      heading={label}
      button={{ className: 'persona-badge', label: `${label}: ${current.name} (바꾸기)`, title: current.name, style: { background: current.accent }, face: current.badge }}
      entries={list.map((p) => ({
        kind: 'item',
        key: p.id,
        current: p.id === current.id,
        onSelect: () => p.id !== current.id && onSwitch(p.id),
        body: (
          <>
            <span className="side-title__badge side-title__badge--persona" style={{ background: p.accent }} aria-hidden>
              {p.badge}
            </span>
            {p.name}
            {p.isDefault && <span className="side-title__note side-title__note--default">기본</span>}
            {p.shellOnly && <span className="side-title__note">껍데기</span>}
            {p.hidden && <span className="side-title__note">숨김</span>}
          </>
        ),
      }))}
    />
  )
}
