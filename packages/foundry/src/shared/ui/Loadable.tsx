import type { ReactNode } from 'react'
import { keyBlocked, type FetchState } from '../api'
import { errorReason, useMock } from '../lib'
import { ServerDown } from './ServerDown'

// 불러오는 중 / 실패 / 준비됨을 같은 모양으로 보여 준다. 갈무리 보기에서는 실패의 까닭 글(서버 detail · 요청 주소)을 싣지 않는다.
// 열쇠가 막혔으면(401) 아무 글도 보이지 않는다 — 열쇠 판이 맡는다. 앱 서버에 닿지 못했으면 그 안내 (docs/plan/plan-notice-pages.md 정할 것 6 · 9).
// retry: 그 안내의 "다시 닿아 보기"가 부를 읽기 (없으면 쪽을 새로 읽는다) · part: 화면의 한 칸이면 참 (위 여백을 줄인다)
export function Loadable<T>({ state, children, retry, part = false }: { state: FetchState<T>; children: (data: T) => ReactNode; retry?: () => void; part?: boolean }) {
  const reason = errorReason(state.status === 'error' ? state.message : '', useMock().on)
  if (state.status === 'loading') return <p className="muted">불러오는 중…</p>
  if (state.status === 'error') {
    if (keyBlocked()) return null
    if (state.unreachable) return <ServerDown retry={retry} place={part ? 'part' : 'body'} />
    return <p className="error">불러오지 못함{reason && `: ${reason}`}</p>
  }
  return <>{children(state.data)}</>
}
