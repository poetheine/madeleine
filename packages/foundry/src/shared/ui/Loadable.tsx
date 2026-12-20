import type { ReactNode } from 'react'
import type { FetchState } from '../api'
import { errorReason, useMock } from '../lib'

// 불러오는 중 / 실패 / 준비됨을 같은 모양으로 보여 준다. 갈무리 보기에서는 실패의 까닭 글(서버 detail · 요청 주소)을 싣지 않는다
export function Loadable<T>({ state, children }: { state: FetchState<T>; children: (data: T) => ReactNode }) {
  const reason = errorReason(state.status === 'error' ? state.message : '', useMock().on)
  if (state.status === 'loading') return <p className="muted">불러오는 중…</p>
  if (state.status === 'error') return <p className="error">불러오지 못함{reason && `: ${reason}`}</p>
  return <>{children(state.data)}</>
}
