import { failedRead, stamp, useReachAgain, type FetchState } from '@madeleine/foundry/api'
import { useSyncExternalStore } from 'react'
import { getWorks } from '../api/works'
import type { WorkList } from './types'

// 작품 목록 하나를 셸(작업 공간의 줄) · 옆 패널 · 화면이 나눠 쓴다. 처음 보는 곳이 생길 때 한 번 묻고, 그 뒤에는 "새로 보기"에만 다시 묻는다.
// 셸의 줄이 화면을 여는 것보다 먼저 이 답을 알아야 해서 훅이 아니라 모듈에 둔다
let state: FetchState<WorkList> = { status: 'loading' }
let open = false // 마지막 답. 다시 읽는 동안 작업 공간의 줄이 사라졌다 나오지 않게
let turn = 0
const seers = new Set<() => void>()
const set = (next: FetchState<WorkList>) => {
  state = next
  if (next.status === 'ready') open = next.data.open
  seers.forEach((see) => see())
}
export function loadWorks() {
  const mine = ++turn // 늦게 온 앞의 답은 버린다
  const asked = stamp()
  if (state.status !== 'loading') set({ status: 'loading' })
  getWorks().then(
    (data) => mine === turn && set({ status: 'ready', data, asked, at: stamp() }),
    (error: unknown) => mine === turn && set(failedRead(error, asked)),
  )
}
export function watchWorks(changed: () => void) {
  seers.add(changed)
  if (turn === 0) loadWorks()
  return () => void seers.delete(changed)
}
export const worksOpen = () => open

export function useWorks() {
  const now = useSyncExternalStore(watchWorks, () => state)
  useReachAgain(now.status === 'error' && !!now.unreachable, loadWorks)
  return { state: now, reload: loadWorks }
}
