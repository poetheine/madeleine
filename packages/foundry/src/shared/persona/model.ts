import type { IconName } from '@madeleine/icons'
import { createContext, useCallback, useContext, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { isMyPersonaId } from '@schemas/my-persona-schema'
import { isCommonPath } from './common'
import { readPersonaId, type Area } from './tab'

// 페르소나 정의의 모양 (docs/design/design-persona-switch.md).
// 껍데기(활동 막대 · 옆 패널 · 위 탭 줄 · 상태바)가 아는 것은 이 모양뿐이다. 작가 · 트레이더라는 이름은 정의 쪽(app/personas)에만 있다

// 활동 막대의 아이콘 하나. to가 비면 "고른 깊이 2의 첫 화면", '/'로 시작하지 않으면 그 첫 화면 아래 (예: 'tasks' → /cns/worker/work/tasks),
// '/'로 시작하면 그 Lens 앞머리 뒤 (예: 작가의 '/today' → /gliam/writer/today — 이미 앞머리 아래인 주소는 그대로).
// href면 새 탭으로 나가는 고리. ready: false = 흐리게, 눌러도 안 감. end: 그 주소일 때만 밝게. also: 앞머리 뒤의 이 주소와 그 아래에서도 밝게 (예: 작가의 "책"은 /set에서도)
export type Activity = { to?: string; href?: string; label: string; icon: IconName; ready: boolean; end?: boolean; also?: string[]; muted?: boolean } // muted: 흐리게, 눌러서 갈 수는 있음

// 공통 화면의 이름(common.ts)이면 앞머리(base) 바로 뒤 (예: CEO의 'keywords' → /cns/ceo/keywords)
// Lens 데이터(정의의 활동 · 홈 선언의 activity · 홈 카드 파일의 바로가기) 속 '/'로 시작하는 주소는 그 Lens 앞머리 뒤로 읽는다 (docs/plan/plan-route-rule.md 10절)
export const lensPath = (to: string, base: string) => (to === base || to.startsWith(`${base}/`) ? to : `${base}${to}`)
export const resolveActivity = (to: string | undefined, home: string, base: string) => (!to ? home : to.startsWith('/') ? lensPath(to, base) : `${isCommonPath(to) ? base : home}/${to}`)

// 깊이 2 (작업 공간 · 거래소 …): 고르는 이름과 그 항목들. 항목의 to가 그 깊이의 첫 화면
export type ScopeItem = { id: string; label: string; note?: string; badge: string; badgeClass?: string; to: string; ready?: boolean }
export type Scope = { label: string; items: ScopeItem[]; addLabel?: string | null /* null = 더하기 줄을 그리지 않는다 */ }

// 메시지 줄의 문구: 모양 · 검사는 껍데기 스키마 쪽(gliam 루트 schemas/persona-schema.ts). 데이터는 schemas/personas/*.json
import type { PersonaMessage } from '@schemas/persona-schema'
export type { PersonaMessage }

// 위 탭 줄의 칸. 지금은 모두 막혀 있다 (칸을 붙이면 body와 ready)
export type ControlTab = { key: string; name: string; ready: boolean; body?: ReactNode }

export type PersonaDef = {
  id: string // Lens id — 주소의 둘째 자리 (글자 규칙 schemas/persona-schema.ts LENS_ID)
  app: string // 주소의 앱 (`cns` · `gliam`, 목록은 app/apps.ts)
  brand: string // 보이는 앱 이름 (예: Gliam)
  label: string // 작가 · 트레이더
  badge: string
  group?: string // 배지 메뉴의 묶음 이름 (일 · 학생 · 가정)
  accent?: string // 배지 색
  contentReady?: boolean // false = 껍데기만. 모든 주소가 빈 화면
  titleOf?: (pathname: string) => string // 빈 화면 제목 (지금 활동 이름)
  externalUrl?: string // 실제 화면이 다른 곳에 있으면
  base: string // 이 페르소나의 주소 앞머리 — 정의에 적지 않고 baseOf가 계산한다 (withBase)
  home: string // 고르면 가는 첫 주소
  homePaths?: string[] // 홈 화면(페이지 스키마 home 뷰)이 뜨는 주소들. 없으면 홈 선언이 없는 페르소나 — 집중 모드가 없다 (focus.ts)
  scope: Scope
  scopeOf: (pathname: string) => ScopeItem // 주소 → 지금 깊이 2
  // 켜진 뒤에 서는 깊이 2의 항목 (서버에 물어봐야 열렸는지 아는 작업 공간, 이슈 #117). 훅이 아니라 값과 알림이다 — 페르소나마다 훅 차례가 달라지지 않게. items는 바뀌지 않았으면 같은 배열을 준다
  lateScope?: { subscribe: (changed: () => void) => () => void; items: () => ScopeItem[] }
  activities: Activity[]
  endActivities?: Activity[] // 활동 막대 아래쪽 (문서 · 바깥 고리)
  note: string // 활동 막대 맨 아래 ⓘ
  tabs: ControlTab[]
  messages?: PersonaMessage[] // 메시지 줄 (없으면 note 한 줄)
  SideBody: ComponentType<{ pathname: string; scope: ScopeItem }>
  StatusItems: ComponentType // 상태바 왼쪽 칸들 (페르소나 칸 · 원천)
  statusEnd?: string // 상태바 오른쪽 끝. 없으면 지금 사이트의 화면 자리 localhost:<번호> (앱이 채운다 — 사이트 번호는 core의 값)
  // 이 페르소나의 데이터 (바꾸면 내려간다). paused = 아직 읽지 않는다 (집중 모드로 시작해 한 번도 펼치지 않은 동안)
  Provider?: ComponentType<{ children: ReactNode; paused?: boolean }>
  // 활동이 데이터(설정)에 따라 바뀌면 (부모: 맡지 않는 영역은 흐리게). 활동 막대는 페르소나마다 새로 그려서 훅 순서가 섞이지 않는다
  useActivities?: () => Activity[]
  // 맡지 않는 영역 (부모 설정의 areas): 영역 값과 활동 이름. 설정을 못 읽었으면 빈 목록 — 페르소나 홈이 그 섹션을 접는다 (plan-persona-home.md 3-4절)
  useOffAreas?: () => { area: string; label: string }[]
  // 페이지 스키마로 그리는 페르소나: 스키마의 persona 값과, 주소 → route(깊이 2 아래 꼬리)
  pages?: { persona: string; routeOf: (pathname: string) => string }
  // 홈 섹션이 읽는 표 가운데 /api/data에 없는 것 (schemas/home-reads.ts): 표 이름 → 이 페르소나의 읽기 끝점으로 줄을 읽는 함수. seed = 목업 표시 중이면 그 씨
  homeReads?: Record<string, (seed: number | null) => Promise<(Record<string, unknown> & { id: number })[]>>
  // 정의가 있는 곳 (페르소나 관리 화면에 보임): 코드 폴더 · JSON 파일
  source?: string
  // 상황의 자리에만 있다: 이 앞머리 뒤에서 여는 공통 화면의 이름. 상황 id는 페르소나 자리(메모의 주인 · 렌즈 · 고름 · 세션)에 넣지 않는다 — 그런 자리는 useOwnPersona (security-situations.md SI8)
  situation?: { screens: readonly string[] }
}

// 메뉴 · 관리 화면에 보이는 이름 (Gliam 안의 페르소나는 이름만, 다른 앱은 "앱 · 이름")
export const personaName = (p: PersonaDef) => (p.brand === 'Gliam' && p.id !== 'writer' ? p.label : `${p.brand} · ${p.label}`)

// ── 앞머리 (docs/plan/plan-route-rule.md 5-4절) ── 정의는 앱과 id만 적고, 앞머리는 여기서 계산한다. 규칙 /<앱>/<Lens>/<Page>/…
// 앱의 Lens 없는 자리의 앞 (선언의 <앱>/memo에서 <앱>)
export const rootOf = (app: string) => `/${app}`
// Lens의 앞머리 (선언의 <앱>/<Lens>)
export const baseOf = (lens: Pick<PersonaDef, 'id' | 'app'>) => `${rootOf(lens.app)}/${lens.id}`
// 메모 화면 (app/always.tsx의 <앱>/<Lens>/memo) — 홈과 서랍의 "모두 보기"가 가는 곳
export const memoTo = (base: string) => `${base}/memo`
// 앞머리를 뺀 정의 → 앞머리를 채운 정의
export type LensDef = Omit<PersonaDef, 'base'>
export const withBase = (def: LensDef): PersonaDef => ({ ...def, base: baseOf(def) })
// 껍데기만 (데이터가 붙은 화면이 하나도 없음): 작가처럼 contentReady거나, 부모처럼 페이지 스키마가 있으면 아니다
export const isShellOnly = (p: PersonaDef) => p.contentReady === false && !p.pages

const PersonaListContext = createContext<PersonaDef[]>([])
export const PersonaListProvider = PersonaListContext.Provider

// 사용자가 만든 페르소나까지 목록을 다 읽었나 (이슈 #21) — 앱이 준다. loading · error인 동안 목록에 없는 id는 "없는 페르소나"가 아니라 아직 모르는 것이다
export type PersonaListState = 'loading' | 'error' | 'ready'
const PersonaListStateContext = createContext<PersonaListState>('ready')
export const PersonaListStateProvider = PersonaListStateContext.Provider
export const usePersonaListState = () => useContext(PersonaListStateContext)

// 문서에 남기는 표지(data-persona). 갈무리 보기에서는 만든 페르소나의 id를 적지 않는다 (docs/security/security-persona-create.md PC9)
export const personaMark = (id: string, covered: boolean) => (covered && isMyPersonaId(id) ? 'mine' : id)

export function usePersonas() {
  return useContext(PersonaListContext)
}

// 주소가 페르소나를 정한다: 앞 두 칸이 /<앱>/<Lens id>와 맞는 Lens. 맞는 것이 없으면(/ · /cns/memo · /cns/dev/… · /docs) 없음 — 부르는 쪽이 지금 페르소나를 쓴다
export function personaOf(list: readonly PersonaDef[], pathname: string): PersonaDef | undefined {
  return list.find((p) => pathname === p.base || pathname.startsWith(`${p.base}/`))
}

// Lens 없는 주소에서 빌릴 페르소나를 정해 두는 자리 — 시안용 더미 껍데기(apps/dev/src/plan-shell.tsx)가 작가로 둔다. 없으면 이 탭의 지금 페르소나
const LensHoldContext = createContext<string | null>(null)
export const LensHold = LensHoldContext.Provider

// 페르소나가 아닌 Lens(상황)를 주소로 찾는 길 — 앱이 준다 (apps/core/src/app/situation.tsx). 목록(usePersonas)에는 섞이지 않는다
const LensAtContext = createContext<(pathname: string) => PersonaDef | undefined>(() => undefined)
export const LensAtProvider = LensAtContext.Provider

// 깊이 2에 보일 항목 모두: 정의에 적힌 것 + 켜진 뒤에 선 것 (lateScope). off = 묻지 않는다 (시안용 더미 껍데기)
const NONE: ScopeItem[] = []
const never = () => () => undefined
const none = () => NONE
export function useScopeItems({ scope, lateScope }: PersonaDef, off = false): ScopeItem[] {
  const late = useSyncExternalStore((!off && lateScope?.subscribe) || never, (!off && lateScope?.items) || none)
  return late.length ? [...scope.items, ...late] : scope.items
}

// 지금 있는 곳(Lens): 페르소나이거나 상황.
// 주소가 Lens를 가리키지 않으면 정해 둔 Lens(LensHold) → 이 탭의 지금 페르소나(tab.ts — 탭의 값 → 마지막에 고른 값) → 첫 정의.
// 이 값을 기억에 다시 적지 않는다 (current.ts useRememberPersona)
export function usePersona(): PersonaDef {
  const own = useOwnPersona()
  const lensAt = useContext(LensAtContext)
  const { pathname } = useLocation()
  return lensAt(pathname) ?? own
}

// 지금 페르소나: 상황 안에서는 마지막 페르소나
export function useOwnPersona(): PersonaDef {
  const list = usePersonas()
  const hold = useContext(LensHoldContext)
  const { pathname } = useLocation()
  return personaOf(list, pathname) ?? list.find((p) => p.id === hold) ?? heldPersona(list)
}

// 돌아갈 페르소나가 만든 페르소나인데 그 목록을 아직(또는 끝내) 못 읽었나. 이 동안 useOwnPersona는 다른 페르소나를 빌려 준다 → 그 id를 적거나 그 홈으로 보내지 않는다 (docs/security/security-persona-create.md PC10)
export function useOwnUnread(): boolean {
  const list = usePersonas()
  const state = usePersonaListState()
  const hold = useContext(LensHoldContext)
  const { pathname } = useLocation()
  if (state === 'ready' || hold !== null || personaOf(list, pathname)) return false
  const id = readPersonaId(storage('sessionStorage'), storage('localStorage'))
  return isMyPersonaId(id) && !list.some((p) => p.id === id)
}

// 상황 안에서 마지막 페르소나의 화면(설정 · 키워드 …)으로 가는 주소. 그 페르소나를 아직 모르면 빌린 페르소나의 주소 대신 `/?go=<화면>` — 들어오는 자리가 목록을 기다렸다가 보내고, 기억이 바뀌지 않는다
// tail = 화면 뒤에 붙는 것: ?open=<번호> · #<절>. 들어오는 자리(EntrancePage)가 그대로 옮긴다
export function useOwnTo(): (screen: string, tail?: string) => string {
  const { base } = useOwnPersona()
  const unread = useOwnUnread()
  return useCallback((screen, tail = '') => (unread ? `/?go=${screen}${tail.replace('?', '&')}` : `${base}/${screen}${tail}`), [base, unread])
}

const storage = (name: 'sessionStorage' | 'localStorage'): Area => () => window[name]
const heldPersona = (list: readonly PersonaDef[]) => {
  const id = readPersonaId(storage('sessionStorage'), storage('localStorage'))
  return list.find((p) => p.id === id) ?? list[0]
}
