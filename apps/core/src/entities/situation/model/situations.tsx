import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getJson, isUnreachable, stamp, useReachAgain, type Stamps } from '@madeleine/foundry/api'
import { useMock } from '@madeleine/foundry/lib'
import { baseOf, rootOf } from '@madeleine/foundry/persona'
import { situationBadge, situationTextProblem, SITUATION_APP, SITUATION_TEXT_MAX } from '@schemas/situation-schema'

// 상황의 목록 (docs/spec/spec-situations.md 5-1절). 앱이 켜질 때 GET /api/situations를 한 번 읽어 들고 있는다. 다시 읽기는 reload.
// 이름은 이 기억에만 있다 — 저장소 · 터미널에 적지 않는다 (docs/security/security-situations.md SI5)

export type Situation = { id: string; label: string; badge: string; away?: string; seen: string; held: { links: number; keywords: number } }
export type Situations = {
  status: 'off' | 'loading' | 'error' | 'ready' // off = 상황이 없는 판
  list: readonly Situation[]
  problems: readonly string[] // 읽지 못한 파일의 까닭
  why: string // error일 때
  unreachable?: boolean // 앱 서버에 닿지 못했다
  stamps?: Stamps
  reload: () => void
  edit: (change: (list: readonly Situation[]) => readonly Situation[]) => void // 만들고 치운 답으로 목록을 고친다
  making: boolean // 만드는 창이 열렸나 (widgets/situation-new)
  make: (on: boolean) => void
}

const OFF: Situations = { status: 'off', list: [], problems: [], why: '', reload: () => undefined, edit: () => undefined, making: false, make: () => undefined }
const SituationsContext = createContext<Situations>(OFF)
export const useSituations = () => useContext(SituationsContext)

type Got = Pick<Situations, 'status' | 'list' | 'problems' | 'why' | 'unreachable' | 'stamps'>
const LOADING: Got = { status: 'loading', list: [], problems: [], why: '' }

export function SituationsProvider({ children, off = false }: { children: ReactNode; off?: boolean }) {
  const [got, setGot] = useState<Got>(LOADING)
  const [making, make] = useState(false)
  const turn = useRef(0) // 나중에 부른 것의 답만 받는다
  const reload = useCallback(() => {
    const mine = ++turn.current
    const asked = stamp()
    setGot((now) => (now.status === 'ready' ? now : LOADING)) // 읽어 둔 것이 있으면 그대로 두고, 바뀐 것이 있을 때만 바꾼다 — 메뉴를 펴다 못 읽어도 보던 화면이 사라지지 않게
    getJson<{ situations: Situation[]; problems: string[] }>('/api/situations').then(
      ({ situations, problems }) => turn.current === mine && setGot((now) => (now.status === 'ready' && JSON.stringify([now.list, now.problems]) === JSON.stringify([situations, problems]) ? now : { status: 'ready', list: situations, problems, why: '', stamps: { asked, at: stamp() } })),
      (e: unknown) => turn.current === mine && setGot((now) => (now.status === 'ready' ? now : { status: 'error', list: [], problems: [], why: e instanceof Error ? e.message : String(e), unreachable: isUnreachable(e), stamps: { asked, ...(!isUnreachable(e) && { at: stamp() }) } })),
    )
  }, [])
  useReachAgain(!!got.unreachable, reload)
  const edit = useCallback<Situations['edit']>((change) => {
    turn.current++ // 앞서 부른 답이 고친 목록을 덮지 않게
    setGot((now) => ({ ...now, status: 'ready', unreachable: false, list: change(now.list) }))
  }, [])
  useEffect(() => {
    if (!off) reload()
    return () => void turn.current++
  }, [off, reload])
  const value = useMemo(() => (off ? OFF : { ...got, reload, edit, making, make }), [off, got, reload, edit, making])
  return <SituationsContext.Provider value={value}>{children}</SituationsContext.Provider>
}

// 배지 메뉴에 설 것: 쓰는 중인 것, 이름 차례
export const openSituations = (list: readonly Situation[]) => list.filter((s) => s.away === undefined).sort((a, b) => a.label.localeCompare(b.label, 'ko'))

// 주소: 모든 상황 · 상황 하나의 홈
export const ALL_SITUATIONS = `${rootOf(SITUATION_APP)}/situations`
export const homeOfSituation = (id: string) => baseOf({ id, app: SITUATION_APP })

// 막 만든 상황 (답에는 이름이 없다)
export const madeSituation = ({ id, seen }: Pick<Situation, 'id' | 'seen'>, label: string): Situation => ({ id, label, badge: situationBadge({ label }), seen, held: { links: 0, keywords: 0 } })

// 적은 이름 · 배지가 안 되는 까닭. 되면 빈 글
export const nameProblem = (name: string) => (!name ? '이름을 적는다' : [...name].length > SITUATION_TEXT_MAX.label ? `이름은 ${SITUATION_TEXT_MAX.label}자까지다` : situationTextProblem(name, 'label') ? '이름에 받지 않는 글자가 있다' : '')
export const badgeProblem = (badge: string) => (badge && situationTextProblem(badge, 'badge') ? `배지는 보이는 글자 ${SITUATION_TEXT_MAX.badge}자까지다` : '')

// 갈무리 보기에서 이름과 배지를 가린다 (docs/security/security-situations.md SI9)
export const veiled = <S extends Pick<Situation, 'label' | 'badge'>>(s: S, on: boolean): S => (on ? { ...s, label: '상황', badge: '상' } : s)

// 화면에 이름과 배지로 설 것
export function useOpenSituations(): Situation[] {
  const { list } = useSituations()
  const { on } = useMock()
  return useMemo(() => openSituations(list).map((s) => veiled(s, on)), [list, on])
}

// 그 id의 자리에 무엇이 보이나 (5-1절의 표). missing = 지운 것 · 없는 것 (답에 지운 것은 없다)
export type SituationAt = { state: 'loading' | 'error' | 'missing' } | { state: 'open' | 'away'; situation: Situation }
export function situationFrom({ status, list }: Pick<Situations, 'status' | 'list'>, id: string): SituationAt {
  if (status === 'loading' || status === 'error') return { state: status }
  const situation = list.find((s) => s.id === id)
  return situation ? { state: situation.away === undefined ? 'open' : 'away', situation } : { state: 'missing' }
}

// `/`로 들어왔을 때 마지막에 있던 상황으로 돌아가나: wait = 목록을 읽는 중 · 참 = 그 상황으로 · 거짓 = 마지막 페르소나로 (치웠거나 없다).
// 목록을 읽지 못했으면 그 상황으로 — 거기서 까닭과 다시 읽기를 보인다
export function stayOf(all: Pick<Situations, 'status' | 'list'>, id: string | null): boolean | 'wait' {
  if (id === null || all.status === 'off') return false
  const { state } = situationFrom(all, id)
  return state === 'loading' ? 'wait' : state === 'open' || state === 'error'
}
