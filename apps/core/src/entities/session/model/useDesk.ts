import type { DeskAction, DeskAnswer, DeskBodies, SessionDesk } from '@madeleine/db/session-desk'
import { useSyncExternalStore } from 'react'
import { unwatched, watched } from '@/shared/watched'
import { postDesk, getDesk } from '../api/desk'
import { backoff, LIST_MAX_MS, LIST_MS } from './follow'

// 세션 폴더: 목록과 같은 간격으로 조용히 다시 읽는다 — 다른 창에서 만든 폴더도 저절로 보이게.
// 목록처럼 읽는 곳은 이 탭에 하나이고, 아무도 보지 않으면 읽은 것은 두고 쉰다.
// paused = 갈무리 보기의 관리 탭 (부르지 않는다 — security-session-folders SF13). 그 부품만 쉬고, 보고 있는 다른 부품의 읽기는 멈추지 않는다

export type DeskState =
  | { status: 'loading' }
  | { status: 'ok'; desk: SessionDesk; stale: boolean } // stale: 다시 읽기가 안 돼 앞서 읽은 것을 보인다
  | { status: 'down'; why: string } // 한 번도 읽지 못함

export type Change = <K extends DeskAction>(action: K, body: DeskBodies[K]) => Promise<DeskAnswer>

const whyOf = (e: unknown) => (e instanceof DOMException && e.name === 'TimeoutError' ? '제때 답이 없다' : e instanceof Error ? e.message : String(e))

let state: DeskState = { status: 'loading' }
let writes = 0 // 쓰기의 앞뒤로 오른다 — 쓰기 전에 떠난 읽기의 답은 버린다
let line: Promise<unknown> = Promise.resolve()

const put = (next: DeskState) => {
  state = next
  desk.tell()
}

const desk = watched(
  async (fresh) => {
    const at = writes
    try {
      const got = await getDesk()
      if (fresh() && at === writes) put({ status: 'ok', desk: got, stale: false })
      return true
    } catch (e) {
      if (fresh() && at === writes) put(state.status === 'ok' ? { ...state, stale: true } : { status: 'down', why: whyOf(e) })
      return false
    }
  },
  (failures) => backoff(LIST_MS, LIST_MAX_MS, failures),
  () => {
    if (state.status === 'down') state = { status: 'loading' }
  },
)

export const watchDesk = desk.watch
export const deskNow = () => state

// 누른 차례대로 하나씩 보낸다. 답에 쓴 뒤의 전부가 실려 있어 다시 읽지 않는다
export const changeDesk: Change = (action, body) => {
  const sent = line.then(async () => {
    writes++
    try {
      const answer = await postDesk(action, body)
      put({ status: 'ok', desk: answer.desk, stale: false })
      writes++
      return answer
    } catch (e) {
      writes++
      desk.again() // 거절되면 보던 것이 낡았을 수 있다 — 바로 다시 읽는다
      throw e
    }
  })
  line = sent.catch(() => undefined)
  return sent
}

export function useDesk(paused: boolean) {
  return { state: useSyncExternalStore(paused ? unwatched : watchDesk, deskNow), reload: desk.again, change: changeDesk }
}
