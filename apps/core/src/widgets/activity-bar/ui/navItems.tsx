import { Icon, type IconName } from '@madeleine/icons'
import { SITUATION_APP } from '@schemas/situation-schema'
import type { ShellActivity, ShellMenuEntry, ShellNav, ShellPersona } from '@madeleine/shell'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { useMyPersonas } from '@/entities/my-persona'
import { ALL_SITUATIONS, useOpenSituations, useSituations } from '@/entities/situation'
import { PRODUCT_NAME } from '@/shared/config'
import { useMock } from '@madeleine/foundry/lib'
import type { BarItem, GearMore } from '@madeleine/foundry/part'
import { baseOf, isShellOnly, lensPath, personaName, resolveActivity, useMenuPersonas, useOwnTo, useOwnUnread, usePersona, usePersonaNavigate, type Activity, type PersonaDef } from '@madeleine/foundry/persona'

// 활동 막대의 Madeleine 내용 (docs/plan/plan-shell-package.md 3-2 · 5-1, 이슈 #100 걸음 3). 막대의 틀 · 그리기 규칙은 @madeleine/shell의 ActivityBar, 여기는 무엇을 그릴지만:
// 페르소나 배지의 목록과 바꾸기 · 홈 주소 · 페르소나 활동(주소 풀이는 resolveActivity) · 어느 페르소나에나 있는 공통 고리 · ⓘ 메모 · 톱니 항목.
// 어떤 공통 화면이 있는지는 모른다: app이 묶음의 선언을 모아 준다 (usePersonaNav의 인자 — app/assembly.ts NAV)
// 페르소나를 모른다: 지금 페르소나 정의(usePersona)의 것만 넘긴다 (docs/design/design-persona-switch.md 2절 1)

// 막대의 공통 항목(BarItem) · 톱니 항목(GearItem)의 꼴은 선언의 꼴과 함께 foundry에 (@madeleine/foundry/part)
// 톱니의 켜고 끄는 항목 (화면이 아니다): 그 기능의 묶음이 준다 (app/parts — 집중 모드 배경 영상). useOn은 훅 — 목록은 빌드마다 정해져 있어 차례가 바뀌지 않는다
export type GearCheck = { key: string; icon: IconName; label: string; useOn: () => boolean; set: (on: boolean) => void }
// path = 앞머리 바로 뒤의 이름
export type NavScreens = { bar: ({ path: string; label: string } & BarItem)[]; gear: { path: string; icon: IconName; label: string; more?: GearMore }[]; checks: readonly GearCheck[] }

function CommonLink({ base, path, label, icon, title, also = [] }: { base: string; path: string; label: string; icon: IconName; title: string; also?: string[] }) {
  const { pathname } = useLocation()
  const lit = also.some((p) => pathname === `${base}/${p}`)
  return (
    <NavLink to={`${base}/${path}`} aria-label={label} title={title} className={also.length ? ({ isActive }) => (isActive || lit ? 'active' : '') : undefined}>
      <Icon name={icon} grid={20} />
    </NavLink>
  )
}

// 다른 앱의 주소 (문서): 라우터가 아니라 브라우저가 옮긴다
const OtherAppLink = ({ href, label, icon, title }: { href: string; label: string; icon: IconName; title: string }) => (
  <a href={href} aria-label={label} title={title}>
    <Icon name={icon} grid={20} />
  </a>
)

const staticActivities = (list: Activity[]) => () => list
const itemKey = (a: Activity) => a.to || a.href || a.label // 고치기 전과 같은 key

// 페르소나 활동 → 셸의 고리 항목. 주소는 여기서 다 푼다 (공통 화면 이름 · 깊이 2 홈 — Madeleine 주소 규칙)
const under = (pathname: string, at: string) => pathname === at || pathname.startsWith(`${at}/`)
const toLink = (a: Activity, home: string, base: string, pathname: string): ShellActivity => ({ key: itemKey(a), to: resolveActivity(a.to, home, base), href: a.href, label: a.label, icon: a.icon, ready: a.ready, end: a.end, lit: a.also?.some((p) => under(pathname, lensPath(p, base))), muted: a.muted })

// 막대 안에서 부르는 훅 (셸 ActivityBar의 useItems): 페르소나의 useActivities가 그 페르소나의 데이터(셸 몸을 감싼 Provider)를 읽고,
// 훅 차례가 페르소나마다 달라서 막대는 페르소나마다 새로 그린다 (key = persona.id)
function usePersonaItems(persona: PersonaDef, bar: NavScreens['bar']) {
  const { pathname } = useLocation()
  const scope = persona.scopeOf(pathname)
  const activities = (persona.useActivities ?? staticActivities(persona.activities))()
  const shown = bar.map((b) => !('useShown' in b) || !b.useShown || b.useShown())
  // 어느 페르소나에서도 같은 화면이라 페르소나 정의가 아니라 껍데기가 늘 둔다. 제 활동에 있으면 (CEO의 키워드) 겹치지 않게 뺀다
  const commons = (at: BarItem['at']) =>
    bar
      .filter((b, i) => b.at === at && shown[i] && !activities.some((a) => a.ready && resolveActivity(a.to, scope.to, persona.base) === `${persona.base}/${b.path}`))
      .map((b): ShellActivity =>
        'Link' in b
          ? { key: `@${b.path}`, itemClass: b.itemClass, render: () => <b.Link to={`${persona.base}/${b.path}`} /> }
          : 'href' in b
            ? { key: `@${b.path}`, render: () => <OtherAppLink href={b.href} label={b.label} icon={b.icon} title={b.title} /> }
            : { key: `@${b.path}`, render: () => <CommonLink base={persona.base} path={b.path} label={b.label} icon={b.icon} title={b.title} also={b.also} /> },
      )
  return {
    activities: [...commons('top'), ...activities.map((a) => toLink(a, scope.to, persona.base, pathname))],
    endActivities: [...(persona.endActivities ?? []).map((a) => toLink(a, scope.to, persona.base, pathname)), ...commons('end')],
  }
}

// 페르소나 → 셸이 아는 작은 모양 (3-7 #39). 이름은 끝 단 이름 (personaName)
const shellPersona = (p: PersonaDef, marks: { hidden?: boolean; isDefault?: boolean } = {}): ShellPersona => ({ id: p.id, name: personaName(p), badge: p.badge, accent: p.accent, isDefault: marks.isDefault, shellOnly: isShellOnly(p), hidden: marks.hidden, outline: !!p.situation })

// 페르소나 틀(App.tsx PersonaFrame)이 셸 ShellFrame의 nav로 넘기는 값
// onlyWorking = 아직 눌러도 안 되는 톱니 항목을 감춘다 (app/edition.ts)
export function usePersonaNav({ bar, gear, checks }: NavScreens, onlyWorking = false): ShellNav {
  const persona = usePersona()
  const ownTo = useOwnTo() // 상황에는 없는 화면(설정 · 페르소나 관리 …)은 마지막 페르소나의 것으로
  const unread = useOwnUnread()
  // 보이는 것은 "내 페르소나"만 — 페르소나 관리 화면에서 켠 것, 정한 순서 (docs/spec/spec-persona-admin.md 2절). 지금 페르소나는 꺼져 있어도 남는다 ("숨김")
  const list = useMenuPersonas()
  const switchTo = usePersonaNavigate() // 페르소나를 바꾸는 이동: 짧은 전환 (페르소나 관리는 이 메뉴에서 빠지고 설정 메뉴로)
  const navigate = useNavigate()
  const ons = checks.map((c) => c.useOn())
  const capture = useMock()
  const mores = gear.map((g) => g.more?.useShown() ?? false) // 목록은 빌드마다 정해져 있어 훅의 차례가 바뀌지 않는다
  // 쓰는 중인 상황 (docs/spec/spec-situations.md 5-2절). 하나도 없으면 묶음 없이 `새 상황…`과 `모든 상황…`만 선다 — 지운 것을 되돌리는 자리가 `모든 상황…`이다 (#248). 갈무리 보기에서는 이름과 배지를 가린다 (security-situations.md SI9)
  const { status, list: known, problems, reload, make } = useSituations()
  const { reload: reloadMine } = useMyPersonas()
  const situations = useOpenSituations()
  const failed = status === 'error'
  const some = known.length > 0 || problems.length > 0
  const acts = failed
    ? [{ key: 'why', label: '읽지 못했다', disabled: true }, { key: 'again', label: '다시 읽기', onSelect: reload }]
    : status === 'ready'
      ? [{ key: 'new', label: '새 상황…', disabled: unread, onSelect: () => make(true) }, { key: 'all', label: '모든 상황…', onSelect: () => navigate(ALL_SITUATIONS) }]
      : []
  // 설정 메뉴: 이어진 것은 선언된 화면들(gear)과 켜고 끄는 항목(checks — 집중 모드 배경 영상, docs/spec/spec-focus-background.md 정한 것 6, 이 브라우저에 기억), 나머지 둘은 자리만 (이름만, 눌러도 안 감)
  const settings: ShellMenuEntry[] = [
    ...gear.flatMap(({ path, icon, label, more }, i): ShellMenuEntry[] => [
      { kind: 'item', key: path, icon, label, onSelect: () => navigate(ownTo(path)) },
      // 갈무리 보기에서는 그 화면이 덮여 물음을 보일 수 없다 → 이 줄을 내지 않는다
      ...(more && mores[i] && !capture.on ? [{ kind: 'item', key: more.key, icon: more.icon, label: more.label, onSelect: () => navigate(ownTo(path), { state: more.mark() }) } satisfies ShellMenuEntry] : []),
    ]),
    ...checks.map(({ key, icon, label, set }, i): ShellMenuEntry => ({ kind: 'check', key, icon, label, checked: ons[i], onSelect: () => set(!ons[i]), note: ons[i] ? '켬' : '끔' })),
    // 갈무리 보기 (plan-capture-safe 정한 것 2 — 머리 단추 · 단축키와 같은 값, 앱 전체에 하나 · 이 브라우저에 기억)
    ...(capture.available ? [{ kind: 'check', key: 'capture-view', icon: 'camera', label: '갈무리 보기', checked: capture.on, onSelect: capture.toggle, note: capture.on ? '켬' : '끔' } satisfies ShellMenuEntry] : []),
    ...(onlyWorking
      ? []
      : ([
          { kind: 'separator', key: 'sep' },
          { kind: 'item', key: 'theme', icon: 'palette', label: '화면 · 테마', disabled: true },
          { kind: 'item', key: 'data', icon: 'database', label: '데이터 · 백업', disabled: true },
        ] satisfies ShellMenuEntry[])),
  ]
  return {
    key: persona.id,
    appName: PRODUCT_NAME,
    // 홈 (이슈 #19): 활동 막대 맨 위, 지금 페르소나의 홈을 펼친 채로 (spec-entrance-modeling 9절 정할 것 6 — `/`가 아니라 그 홈 주소)
    home: { to: persona.home, title: `${persona.label} 홈` },
    identity: {
      kind: 'personas',
      list: list.map(({ persona: p, hidden, isDefault }) => shellPersona(p, { hidden, isDefault })),
      current: shellPersona(persona),
      ...(persona.situation && { currentLabel: '상황' }),
      more: acts,
      ...((some || failed) && { groups: [{ label: '상황', list: situations.map((s): ShellPersona => ({ id: s.id, name: s.label, badge: s.badge, outline: true })) }] }),
      onOpen: () => (reload(), reloadMine()), // 다른 탭이나 에이전트가 바꾼 것 — 상황도 만든 페르소나도
      onSwitch: (id) => {
        if (situations.some((s) => s.id === id)) return switchTo(baseOf({ id, app: SITUATION_APP }))
        const p = list.find((x) => x.persona.id === id)?.persona
        if (p) switchTo(p.home)
      },
    },
    useItems: () => usePersonaItems(persona, persona.situation ? bar.filter((b) => 'href' in b || persona.situation!.screens.includes(b.path)) : bar),
    note: persona.note,
    settings: { items: settings, onOpen: () => gear.forEach((g) => g.more?.read()), activePaths: gear.map(({ path }) => ownTo(path)) },
  }
}
