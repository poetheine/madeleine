import { Icon, type IconName } from '@madeleine/icons'
import type { Key, ReactNode } from 'react'
import { Link, NavLink } from '../router'
import { PersonaMenu, type ShellPersonas } from './PersonaMenu'
import { SettingsMenu, type ShellSettings } from './SettingsMenu'

// 활동 막대 (VS Code 맨 왼쪽 아이콘 줄, plan-shell-package.md 3-2 · 이슈 #100 걸음 3).
// 셸은 그리기 규칙만 안다 — 무엇을 그릴지(항목 · 페르소나 목록 · 톱니 항목 · 메모 글)는 쓰는 앱이 준다. 페르소나 정의 · 주소 규칙 · API를 모른다.
//
// 차례 (바꾸지 않는다 — Tab 차례가 이것이다):
//   위 목록: 홈 → 배지(identity) → activities (Madeleine: 에이전트 연결 → 페르소나 활동)
//   아래 목록: endActivities (Madeleine: 페르소나 아래 활동 → 키워드 → 지난 대화 → 세션 기록 → 휴지통) → ⓘ 메모(note) → 톱니(settings)

// 고리 항목 — 그리기 규칙은 셸 (3-2 #12): 준비 중 = 흐림 + aria-disabled · href = 새 창(↗) · to = NavLink(end · muted). lit = 제 주소가 아니어도 밝게 (어느 주소에서인지는 앱이 안다).
// to는 앱이 다 푼 주소 (Madeleine의 resolveActivity — 공통 화면 이름 · 깊이 2 홈은 앱의 주소 규칙)
export type ShellLinkActivity = { key: Key; to?: string; href?: string; label: string; icon: IconName; ready: boolean; end?: boolean; lit?: boolean; muted?: boolean }
// 제 그림을 가진 항목 — li 안을 앱이 통째로 그린다 (Madeleine: 에이전트 연결과 점 · 공통 고리 넷). itemClass = li의 클래스
export type ShellOwnActivity = { key: Key; render: () => ReactNode; itemClass?: string }
export type ShellActivity = ShellLinkActivity | ShellOwnActivity

// 배지 자리 (3-2 #10 · 4절): 페르소나 메뉴 또는 누르지 않는 앱 표지 (페르소나 없는 앱 — 같은 자리 · 같은 크기, 정할 것 4)
export type ShellMark = { kind: 'mark'; badge: ReactNode; label: string; accent?: string }
export type ShellIdentity = ShellPersonas | ShellMark

export type ShellHome = { to: string; title: string } // 맨 위 홈 — aria-label은 늘 "홈", title은 앱이 (Madeleine: "작가 홈")

export type ShellNav = {
  key?: Key // 막대를 새로 그릴 열쇠 (Madeleine은 페르소나 id — useItems의 훅 차례가 페르소나마다 달라서, 3-2 #17)
  appName?: string // 숨은 제목 h1.sr-only (화면 읽기 프로그램이 읽는 앱 이름, 3-2 #16)
  home: ShellHome
  identity?: ShellIdentity
  activities?: ShellActivity[]
  endActivities?: ShellActivity[]
  // 항목이 셸 몸 안의 문맥(앱의 데이터 Provider — ShellFrame의 wrap)을 읽어야 할 때: 막대 안에서 부르는 훅. 주면 activities · endActivities 대신 이것
  useItems?: () => { activities?: ShellActivity[]; endActivities?: ShellActivity[] }
  note?: string // ⓘ (role="note", 초점 받음, 3-2 #14)
  settings?: ShellSettings // 없으면 톱니 없음
}

export type ActivityBarProps = Omit<ShellNav, 'key'> & { inert?: boolean }

function HomeLink({ to, title }: ShellHome) {
  return (
    <Link to={to} className="nav__home-link" aria-label="홈" title={title}>
      <Icon name="home" grid={20} />
    </Link>
  )
}

// 페르소나 없는 앱의 표지 (4절 · 정할 것 4): 배지와 같은 자리 · 같은 크기, 누르지 않는다 — 초점을 받지 않고 커서도 기본(shell.css의 .persona-badge--mark). 확인 화면은 Madeleine 개발 주소 /dev/shell-bare
function IdentityMark({ badge, label, accent }: ShellMark) {
  return (
    <span className="persona-badge persona-badge--mark" role="img" style={accent ? { background: accent } : undefined} aria-label={label} title={label}>
      {badge}
    </span>
  )
}

function LinkItem({ activity }: { activity: ShellLinkActivity }) {
  const { label, icon, ready, href, to, end } = activity
  if (!ready)
    return (
      <span className="nav__off" aria-disabled="true" aria-label={`${label} (준비 중)`} title={`${label} — 준비 중`}>
        <Icon name={icon} grid={20} />
      </span>
    )
  if (href)
    return (
      <a href={href} target="_blank" rel="noreferrer" aria-label={`${label} (새 창)`} title={`${label} ↗`}>
        <Icon name={icon} grid={20} />
      </a>
    )
  return (
    <NavLink to={to ?? ''} end={end} aria-label={label} title={label} className={[activity.muted && 'nav__muted', activity.lit && 'active'].filter(Boolean).join(' ') || undefined}>
      <Icon name={icon} grid={20} />
    </NavLink>
  )
}

const isOwn = (a: ShellActivity): a is ShellOwnActivity => 'render' in a

function Item({ activity }: { activity: ShellActivity }) {
  return isOwn(activity) ? <li className={activity.itemClass}>{activity.render()}</li> : <li><LinkItem activity={activity} /></li>
}

type OwnItems = { activities?: ShellActivity[]; endActivities?: ShellActivity[] }
const NO_ITEMS = (): OwnItems => ({})

// inert: 눌러도 · 초점을 줘도 아무 일 없게 (HTML inert, 모양은 그대로) — 집중 모드 · 시안용 더미 껍데기 (ShellFrame이 건다)
export function ActivityBar({ appName, home, identity, activities, endActivities, useItems = NO_ITEMS, note, settings, inert }: ActivityBarProps) {
  const own = useItems()
  const top = own.activities ?? activities ?? []
  const end = own.endActivities ?? endActivities ?? []
  return (
    <nav className="nav" aria-label="활동" inert={inert}>
      {appName != null && <h1 className="sr-only">{appName}</h1>}
      <ul className="nav__list">
        <li className="nav__home">
          <HomeLink {...home} />
        </li>
        {identity && <li className="nav__persona">{identity.kind === 'mark' ? <IdentityMark {...identity} /> : <PersonaMenu {...identity} />}</li>}
        {top.map((a) => (
          <Item key={a.key} activity={a} />
        ))}
      </ul>
      <ul className="nav__list nav__list--end">
        {end.map((a) => (
          <Item key={a.key} activity={a} />
        ))}
        {note != null && (
          <li>
            <span className="nav__note" role="note" aria-label={note} title={note} tabIndex={0}>
              <Icon name="info-circle" grid={20} />
            </span>
          </li>
        )}
        {settings && (
          <li>
            <SettingsMenu {...settings} />
          </li>
        )}
      </ul>
    </nav>
  )
}
