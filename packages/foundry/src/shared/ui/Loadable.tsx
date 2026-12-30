import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { keyBlocked, stamp, type FailedRead, type FetchState, type Stamps } from '../api'
import { errorReason, useMock } from '../lib'
import { ServerDown } from './ServerDown'

// 한 화면이 따로 읽는 여럿 (docs/plan/plan-notice-pages.md 5절): 답한 것이 하나도 없고 닿지 못했으면 안내는 하나만.
// 하나라도 답했으면 서버는 살아 있다 → 나머지는 그대로 서고, 못 읽은 칸에만 한 줄 (Loadable · ReadFailed가 스스로 안다).
// 답 = 이 화면을 연 뒤, 또는 다시 읽기 시작한 뒤의 답. 앱을 켤 때 읽어 나눠 쓰는 책 목록처럼 전에 읽어 둔 것은 증거가 아니다
export type Read = Pick<FetchState<unknown>, 'status'> & { unreachable?: boolean } & Stamps
type Reach = 'down' | 'waiting' | 'open' // waiting = 닿지 못한 것이 있고 나머지의 답을 기다린다 — 한 줄이 섰다가 안내로 바뀌지 않게
export function reachOf(states: readonly Read[], since: number, others: readonly Read[] = []): Reach {
  if (!states.some((s) => s.unreachable) || [...states, ...others].some((s) => s.at !== undefined && s.at >= since)) return 'open'
  return states.some((s) => s.status === 'loading') ? 'waiting' : 'down'
}

type Around = { since: number; states: readonly Read[]; reach: Reach | null } // reach: null = 혼자 읽는 칸
const Among = createContext<Around | null>(null)
const NONE: readonly Read[] = []

// 화면을 연 때를 안쪽의 Reads에 알린다: 먼저 읽은 것(states)이 답해야 안쪽이 서는 화면에서. visit이 바뀌면 새로 연 것이다
export function Opened({ visit, states, children }: { visit: string; states: readonly Read[]; children: ReactNode }) {
  const outer = useContext(Among)
  const since = useMemo(() => outer?.since ?? stamp(), [visit]) // eslint-disable-line react-hooks/exhaustive-deps -- 새로 열 때만
  return <Among.Provider value={{ since, states: [...(outer?.states ?? NONE), ...states], reach: outer?.reach ?? null }}>{children}</Among.Provider>
}

// 다 답한 뒤에 새로 물은 것이 있으면 그때부터 다시 센다 (새로 보기 · 다음 주 · 저장 뒤)
function useSince(states: readonly Read[], outer: Around | null): number {
  const round = useRef<{ since: number; idle: number | null } | null>(null)
  round.current ??= { since: outer?.since ?? stamp(), idle: null }
  const r = round.current
  const { idle } = r
  if (idle !== null && states.some((s) => (s.asked ?? 0) > idle)) Object.assign(r, { since: idle, idle: null })
  useEffect(() => {
    if (r.idle === null && !states.some((s) => s.status === 'loading')) r.idle = stamp()
  })
  return r.since
}

// states에는 서버에 실제로 묻는 것만 넣는다. 안내가 서는 동안 children은 내리지 않고 감춘다 — 적던 글과 고치던 줄이 남게
export function Reads({ states, children }: { states: readonly Read[]; children: ReactNode | ((reach: Reach) => ReactNode) }) {
  const outer = useContext(Among)
  const since = useSince(states, outer)
  const reach = outer?.reach === 'down' ? 'down' : reachOf(states, since, outer?.states)
  const down = reach === 'down'
  return (
    <Among.Provider value={{ since, states: [...(outer?.states ?? NONE), ...states], reach }}>
      {down && outer?.reach !== 'down' && !keyBlocked() && <ServerDown />}
      <div className="reads" hidden={down}>
        {typeof children === 'function' ? children(reach) : children}
      </div>
    </Among.Provider>
  )
}

const Loading = () => <p className="muted">불러오는 중…</p>

// 못 읽은 칸의 한 줄. 읽지 못한 것이 없으면 아무것도 그리지 않는다. what: 무엇을 ("글 목록을")
type Failed = { state: FetchState<unknown> | FailedRead; what?: string; retry?: () => void; part?: boolean }
export function ReadFailed({ state, what, retry, part = false }: Failed) {
  const reach = useContext(Among)?.reach ?? null
  const reason = errorReason(state.status === 'error' ? state.message : '', useMock().on)
  if (state.status !== 'error' || keyBlocked()) return null
  if (state.unreachable && reach === null) return <ServerDown retry={retry} place={part ? 'part' : 'body'} />
  if (state.unreachable && reach !== 'open') return null
  return (
    <p className="error">
      {what && `${what} `}불러오지 못함{reason && `: ${reason}`}
    </p>
  )
}

// 불러오는 중 / 실패 / 준비됨을 같은 모양으로 보여 준다. 갈무리 보기에서는 실패의 까닭 글(서버 detail · 요청 주소)을 싣지 않는다.
// 열쇠가 막혔으면(401) 아무 글도 보이지 않는다 — 열쇠 판이 맡는다. 앱 서버에 닿지 못했으면 그 안내 (docs/plan/plan-notice-pages.md 정할 것 6 · 9), Reads 안이면 한 줄.
// retry: 그 안내의 "다시 닿아 보기"가 더 부를 읽기 (useFetch의 것은 스스로 다시 읽는다) · part: 화면의 한 칸이면 참 (위 여백을 줄인다)
export function Loadable<T>({ state, children, ...failed }: Omit<Failed, 'state'> & { state: FetchState<T>; children: (data: T) => ReactNode }) {
  const waiting = useContext(Among)?.reach === 'waiting'
  if (state.status === 'loading' || (waiting && state.status === 'error' && state.unreachable)) return <Loading />
  if (state.status === 'error') return <ReadFailed state={state} {...failed} />
  return <>{children(state.data)}</>
}
