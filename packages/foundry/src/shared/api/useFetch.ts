import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { isUnreachable } from './http'

// 물은 때와 답한 때의 차례 (시계가 아니라 번호): 앱 서버가 살아 있다는 증거는 화면을 연 뒤에 답한 것만이다 (ui/Loadable.tsx reachOf). at = 서버가 답했다 — 거절도 답이다
export type Stamps = { asked?: number; at?: number }
let now = 0
export const stamp = () => ++now

export type FailedRead = { status: 'error'; message: string; unreachable?: boolean } & Stamps // unreachable = 앱 서버에 닿지 못했다 (http.ts isUnreachable)
export type FetchState<T> = { status: 'loading' } | FailedRead | ({ status: 'ready'; data: T } & Stamps)
export const failedRead = (error: unknown, asked: number): FailedRead => (isUnreachable(error) ? { status: 'error', message: String(error), unreachable: true, asked } : { status: 'error', message: String(error), asked, at: stamp() })

// 닿지 못한 채 서 있는 읽기들. "다시 닿아 보기"는 이것만 다시 읽는다 — 누른 화면 밖(옆 패널 · 상태바)의 것도, 이미 답한 것은 빼고
const cut = new Set<() => void>()
export function reachAgain(): number {
  const lost = [...cut]
  lost.forEach((reload) => reload())
  return lost.length
}
export function useReachAgain(lost: boolean, reload: () => void) {
  // 안내와 한 번에 선다: 누를 수 있게 된 때에는 이미 적혀 있게
  useLayoutEffect(() => {
    if (!lost) return
    cut.add(reload)
    return () => void cut.delete(reload)
  }, [lost, reload])
}

// 한 번 불러오고, 사람이 "새로 보기"를 누를 때만 다시 불러온다.
// 자동 새로고침은 하지 않는다 (사람이 흔들리지 않게, docs/spec/spec-dashboard.md 4절)
// follows: 함께 닿지 못한 다른 읽기가 돌아오면 deps가 바뀌어 저절로 다시 읽는다 → "다시 닿아 보기"에서 두 번 묻지 않게
export function useFetch<T>(load: () => Promise<T>, deps: unknown[], follows = false) {
  const [state, setState] = useState<FetchState<T>>({ status: 'loading' })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    const asked = stamp()
    setState({ status: 'loading' })
    load()
      .then((data) => alive && setState({ status: 'ready', data, asked, at: stamp() }))
      .catch((error: unknown) => alive && setState(failedRead(error, asked)))
    return () => {
      alive = false
    }
  }, [...deps, tick]) // load는 deps가 같으면 같은 요청이라 의존 목록에 넣지 않는다

  const reload = useCallback(() => setTick((n) => n + 1), [])
  useReachAgain(state.status === 'error' && !!state.unreachable && !follows, reload)
  return { state, reload }
}
