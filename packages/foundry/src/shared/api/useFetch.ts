import { useCallback, useEffect, useState } from 'react'
import { isUnreachable } from './http'

export type FetchState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string; unreachable?: boolean } // unreachable = 앱 서버에 닿지 못했다 (http.ts isUnreachable)
  | { status: 'ready'; data: T }

// 한 번 불러오고, 사람이 "새로 보기"를 누를 때만 다시 불러온다.
// 자동 새로고침은 하지 않는다 (사람이 흔들리지 않게, docs/spec/spec-dashboard.md 4절)
export function useFetch<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<FetchState<T>>({ status: 'loading' })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    setState({ status: 'loading' })
    load()
      .then((data) => alive && setState({ status: 'ready', data }))
      .catch((error: unknown) => alive && setState({ status: 'error', message: String(error), unreachable: isUnreachable(error) }))
    return () => {
      alive = false
    }
  }, [...deps, tick]) // load는 deps가 같으면 같은 요청이라 의존 목록에 넣지 않는다

  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { state, reload }
}
