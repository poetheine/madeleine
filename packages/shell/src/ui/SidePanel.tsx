import { Icon } from '@madeleine/icons'
import { useId, type MouseEventHandler, type ReactNode } from 'react'
import { Link, useNavigate } from '../router'
import { Menu } from './Menu'
import { ScrollArea } from './ScrollArea'

// 옆 패널 틀 (plan-shell-package.md 3-4 #23 ~ #25): 머리 = 깊이 2 고르기 메뉴 (이름 · 항목은 앱이 줌: Madeleine의 작업 공간 · 거래소),
// 몸 = 앱이 준 것 (Madeleine: 페르소나 정의의 SideBody — SideGroup과 SideLink로 짠다). 머리는 서 있고 몸만 스크롤된다 — 넘칠 때만 떠 있는 스크롤바 (#198, 홈 카드와 같은 ScrollArea)

// 몸의 묶음 하나: 이름과 고리 목록
export function SideGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return (
    <div className="side-group">
      <div className="side-group__label" id={id}>
        {label}
      </div>
      <ul aria-labelledby={id}>{children}</ul>
    </div>
  )
}

// 고리 한 줄. 고른 줄은 앱이 정한다(active) — 갈무리 보기는 실제 자리와 보이는 주소가 달라 주소로 알 수 없다
// children은 한 줄로 서고 넘치면 …, mark는 그 뒤에 남는 표시. 글자만 주면 title을 안 줘도 전체 글이 뜬다
export type SideLinkProps = { to: string; active: boolean; title?: string; mark?: ReactNode; onClick?: MouseEventHandler<HTMLAnchorElement>; children: ReactNode }
export function SideLink({ to, active, title, mark, onClick, children }: SideLinkProps) {
  return (
    <li>
      <Link
        to={to}
        onClick={onClick}
        className={active ? 'side-link active' : 'side-link'}
        aria-current={active ? 'page' : undefined}
        title={title ?? (typeof children === 'string' ? children : undefined)}
      >
        <span className="side-link__text">{children}</span>
        {mark}
      </Link>
    </li>
  )
}

// 깊이 2의 항목 (Madeleine의 ScopeItem과 같은 모양). to = 그 깊이의 첫 화면 · ready가 false면 막힘 · badgeClass가 없으면 side-title__badge--<id>
export type ShellScopeItem = { id: string; label: string; note?: string; badge: ReactNode; badgeClass?: string; to: string; ready?: boolean }
export type ShellScope = {
  label: string // 고르는 이름 (작업 공간 · 거래소)
  items: ShellScopeItem[]
  current: ShellScopeItem
  addLabel?: string | null // 맨 아래 자리만인 줄 (기본 "<label> 더하기 (나중에)"). null이면 그 줄이 없다
  onPick?: (item: ShellScopeItem) => void // 안 주면 그 항목의 to로 옮긴다
}

function Badge({ item }: { item: ShellScopeItem }) {
  return (
    <span className={`side-title__badge ${item.badgeClass ?? `side-title__badge--${item.id}`}`} aria-hidden>
      {item.badge}
    </span>
  )
}
const Note = ({ item }: { item: ShellScopeItem }) => item.note && <span className="side-title__note">{item.note}</span>

function ScopeMenu({ label, items, current, addLabel, onPick }: ShellScope) {
  const navigate = useNavigate()
  const pick = onPick ?? ((item: ShellScopeItem) => navigate(item.to))
  return (
    <Menu
      heading={label}
      button={{
        className: 'side-title',
        label: `${label}: ${current.label} (바꾸기)`,
        face: (
          <>
            <Badge item={current} />
            <span className="side-title__text">
              {current.label}
              <Note item={current} />
            </span>
            <Icon name="chevron-down" />
          </>
        ),
      }}
      entries={[
        ...items.map((item) => ({
          kind: 'item' as const,
          key: item.id,
          disabled: item.ready === false,
          current: item.id === current.id,
          onSelect: () => pick(item),
          body: (
            <>
              <Badge item={item} />
              {item.label}
              <Note item={item} />
            </>
          ),
        })),
        ...(addLabel === null
          ? []
          : [
              { kind: 'separator' as const, key: '@line' },
              { kind: 'item' as const, key: '@add', disabled: true, body: <><Icon name="plus" />{addLabel ?? `${label} 더하기 (나중에)`}</> },
            ]),
      ]}
    />
  )
}

// scope가 없으면 머리 없이 몸만 (페르소나 없는 앱 — 확인 화면은 Madeleine 개발 주소 /dev/shell-bare)
export function SidePanel({ scope, children }: { scope?: ShellScope; children?: ReactNode }) {
  return (
    <>
      {scope && (
        <div className="side-panel__head">
          <ScopeMenu {...scope} />
        </div>
      )}
      <ScrollArea className="side-panel__body">{children}</ScrollArea>
    </>
  )
}
