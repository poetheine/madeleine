import { failedRead, stamp, useReachAgain, type FetchState } from '@madeleine/foundry/api'
import { PUBLIC } from '@madeleine/db/user-folder'
import { useSyncExternalStore } from 'react'
import { getOpen, getWorks } from '../api/works'

// 작품이 있는 판인가. 줄 · 화면 · 옆 패널이 모두 이것 하나를 본다 (docs/security/security-gliam-works.md GW15). 표시일 뿐이고, 막는 것은 API다
export const WORKS_HERE = !PUBLIC

// 답 하나를 여러 곳이 나눠 쓴다. 처음 보는 곳이 생길 때 한 번 묻고, 그 뒤에는 load를 부를 때만 다시 묻는다.
// 셸의 줄이 화면을 여는 것보다 먼저 답을 알아야 해서 훅이 아니라 모듈에 둔다
function shared<T>(get: () => Promise<T>, ready: (data: T) => void = () => undefined) {
  let state: FetchState<T> = { status: 'loading' }
  let turn = 0
  const seers = new Set<() => void>()
  const set = (next: FetchState<T>) => {
    state = next
    if (next.status === 'ready') ready(next.data)
    seers.forEach((see) => see())
  }
  const load = () => {
    const mine = ++turn // 늦게 온 앞의 답은 버린다
    const asked = stamp()
    if (state.status !== 'loading') set({ status: 'loading' })
    get().then(
      (data) => mine === turn && set({ status: 'ready', data, asked, at: stamp() }),
      (error: unknown) => mine === turn && set(failedRead(error, asked)),
    )
  }
  const watch = (changed: () => void) => {
    seers.add(changed)
    if (turn === 0) load()
    return () => void seers.delete(changed)
  }
  const use = () => {
    const now = useSyncExternalStore(watch, () => state)
    useReachAgain(now.status === 'error' && !!now.unreachable, load)
    return now
  }
  return { load, watch, use }
}

// 열려 있는지: 셸(작업 공간의 줄)과 작품 화면. 마지막 답을 들고 있어, 다시 읽는 동안 줄이 사라졌다 나오지 않는다
let open = false
const opened = shared(getOpen, (data) => void (open = data.open))
export const watchWorks = opened.watch
export const worksOpen = () => open
export const useWorksOpen = opened.use

// 목록: 작품 화면과 옆 패널이 설 때 따로 읽는다 (GW21). when = 읽은 때 (GW22)
const list = shared(() => getWorks().then((data) => ({ ...data, when: new Date().toISOString() })))
export const loadWorks = list.load
const reload = () => {
  opened.load()
  list.load()
}
export const useWorks = () => ({ state: list.use(), reload })
