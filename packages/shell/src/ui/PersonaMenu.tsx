import type { ReactNode } from 'react'
import { Menu, type MenuEntry } from './Menu'

// 페르소나 배지 + 바꾸기 메뉴 (plan-shell-package.md 3-2 #10 · 5-3). 활동 막대 맨 위 홈 아래 (Slack · Discord의 워크스페이스 줄 자리).
// 셸은 메뉴 모양 · 표시 규칙만 — 목록(켠 것만 · 정한 순서 · 기본 · 숨김)과 바꾸기는 앱이 준다 (Madeleine: 내 페르소나 고름 · usePersonaNavigate)
// 메뉴는 한 단: 사용자는 자기 페르소나 몇 개만 보니 묶음 머리를 두지 않는다. 이름은 앱이 다 만든 것(끝 단 이름)
// 지금 것은 다시 부르지 않는다 (p.id !== current.id)

// 셸이 아는 페르소나 — 작게 줄인 모양 (3-7 #39). isDefault = "기본" · shellOnly = "껍데기" · hidden = 꺼졌지만 지금 것이라 남음 ("숨김") · outline = 테두리 배지 (페르소나가 아닌 곳 — 색이 아니라 꼴로 가른다)
export type ShellPersona = { id: string; name: string; badge: ReactNode; accent?: string; isDefault?: boolean; shellOnly?: boolean; hidden?: boolean; outline?: boolean }
export type ShellPersonas = {
  kind: 'personas'
  list: ShellPersona[] // 메뉴에 보일 것만, 보일 차례대로
  current: ShellPersona
  onSwitch: (id: string) => void // 바꾸기 — 전환 · 주소 · 기억은 앱 (5-3)
  label?: string // 메뉴 머리 · 배지 이름표의 앞말 (기본 "페르소나")
  currentLabel?: string // 지금 것이 아래 묶음의 것일 때 배지 이름표의 앞말 (기본 label)
  groups?: { label: string; list: ShellPersona[] }[] // 페르소나 아래에 설 묶음 (Madeleine: 상황). 있으면 묶음마다 제목이 선다. 고르면 같은 onSwitch
  more?: { key: string; label: string; disabled?: boolean; onSelect?: () => void }[] // 목록 끝의 할 일 — 묶음이 있으면 마지막 묶음 안에, 없으면 금 아래에
  onOpen?: () => void // 메뉴를 펼 때
}

export function PersonaMenu({ list, current, onSwitch, label = '페르소나', currentLabel = label, groups = [], more = [], onOpen }: ShellPersonas) {
  const entriesOf = (those: ShellPersona[]) => those.map((p): MenuEntry => ({
    kind: 'item',
    key: p.id,
    current: p.id === current.id,
    onSelect: () => p.id !== current.id && onSwitch(p.id),
    body: (
      <>
        <span className={`side-title__badge side-title__badge--${p.outline ? 'outline' : 'persona'}`} style={{ background: p.accent }} aria-hidden>
          {p.badge}
        </span>
        {p.name}
        {p.isDefault && <span className="side-title__note side-title__note--default">기본</span>}
        {p.shellOnly && <span className="side-title__note">껍데기</span>}
        {p.hidden && <span className="side-title__note">숨김</span>}
      </>
    ),
  }))
  const acts = more.map((m): MenuEntry => ({ kind: 'item', key: `@${m.key}`, disabled: m.disabled, onSelect: m.onSelect, body: m.label }))
  return (
    <Menu
      heading={[label, ...groups.map((g) => g.label)].join(' · ')}
      bare={groups.length ? true : undefined}
      onOpen={onOpen}
      button={{ className: current.outline ? 'persona-badge persona-badge--outline' : 'persona-badge', label: `${currentLabel}: ${current.name} (바꾸기)`, title: current.name, style: { background: current.accent }, face: current.badge }}
      entries={groups.length ? [{ kind: 'group', key: 'g', label, entries: entriesOf(list) }, ...groups.flatMap((g, i): MenuEntry[] => [{ kind: 'separator', key: `s${i}` }, { kind: 'group', key: `g${i}`, label: g.label, entries: [...entriesOf(g.list), ...(i === groups.length - 1 ? acts : [])] }])] : [...entriesOf(list), ...(acts.length ? [{ kind: 'separator', key: 's' } satisfies MenuEntry, ...acts] : [])]}
    />
  )
}
