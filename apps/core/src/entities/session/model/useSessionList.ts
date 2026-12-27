import { useState, useSyncExternalStore } from 'react'
import { CHECK_MS, joinedNow, onSessions } from '@/shared/home-stream'
import { watched } from '@/shared/watched'
import { listSessions } from '../api/sessions'
import type { SessionListAnswer, SessionRoot } from './types'
import { backoff, LIST_MAX_MS, LIST_MS } from './follow'

// 세션 목록: 화면이 보이는 동안 LIST_MS마다 조용히 다시 묻는다 (크기 · 때 · "쓰는 중"). 가려지면 쉬고 돌아오면 바로 한 번.
// 띠가 서버의 알림을 듣는 동안에는 알림이 올 때 읽고, 되풀이는 CHECK_MS로 늦춘다 (#111 걸음 7).
// 읽는 곳은 이 탭에 하나다: 보는 부품이 몇이든 한 번 묻는다. 아무도 보지 않으면 읽은 목록은 두고 쉰다 → 돌아오면 바로 보이고 한 번 새로 읽는다.
// 저절로 묻다 실패한 것은 알리지 않고 늦춰 다시 — 보기 시작한 때이거나 사람이 "새로 보기"를 눌렀을 때만 오류를 보인다

export interface SessionListState {
  roots: SessionRoot[] | null
  setup: Omit<SessionListAnswer, 'roots'> // 받은 사람의 판의 칸 (꺼짐 · 기록 폴더 없음 · 설정에서) — 이 저장소는 늘 빈 것
  error: string | null
  loading: boolean // 보기 시작한 때 · 사람이 누른 읽기
  now: number // "쓰는 중"을 가를 때
}

let state: SessionListState = { roots: null, setup: {}, error: null, loading: true, now: Date.now() }
let inflight: ReturnType<typeof listSessions> | null = null
let manual = true

const put = (next: Partial<SessionListState>) => {
  state = { ...state, ...next, now: Date.now() }
  list.tell()
}
const ask = () => {
  manual = true
  put({ error: null, loading: true })
}

const list = watched(
  async (fresh) => {
    const read = (inflight ??= listSessions().finally(() => {
      inflight = null
    }))
    try {
      const { roots, ...setup } = await read
      if (!fresh()) return false
      manual = false
      put({ roots, setup, error: null, loading: false })
      return true
    } catch (e) {
      if (!fresh()) return false
      put({ error: manual ? String(e) : state.error, loading: false })
      manual = false
      return false
    }
  },
  (failures) => backoff(joinedNow() ? CHECK_MS : LIST_MS, LIST_MAX_MS, failures),
  ask,
)
// 알림은 기록의 마지막 줄보다 먼저 올 수 있다 → 조금 뒤에 한 번 더
const LAST_LINE_MS = 1500
let once = 0
onSessions(() => {
  list.again()
  window.clearTimeout(once)
  once = window.setTimeout(list.again, LAST_LINE_MS)
})

export const watchList = list.watch
export const listNow = () => state
export const reloadList = () => {
  ask()
  list.again()
}

export function useSessionList() {
  const got = useSyncExternalStore(watchList, listNow)
  const [opened] = useState(Date.now) // 두었던 목록의 옛 때로 "쓰는 중"을 가르지 않게
  return { ...got, now: Math.max(got.now, opened), reload: reloadList }
}
