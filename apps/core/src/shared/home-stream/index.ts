// 서버가 "다시 읽어라"만 알리는 연결 하나 (apps/core-api/src/home/live.ts). 켜 둔 홈(#234)과 커맨드 센터의 띠(#111 걸음 7)가 같이 듣는다:
// 탭이 몇이든 연결은 하나다(foundry의 sharedEventSource). 같은 흐름은 처음 들은 쪽의 사건 목록으로 열리므로 이름을 여기 한 곳에 둔다
import { sharedEventSource, type SharedStreamHandlers } from '@madeleine/foundry/api'
import { useEffect } from 'react'

export const listenHome = (handlers: SharedStreamHandlers) => sharedEventSource('/api/home/stream', { channel: 'home', events: ['home', 'rows', 'sessions'] }, handlers)

// ── 세션의 알림 ── 띠가 듣는 동안에는 되풀이를 늦추고, 알림이 오면 바로 읽는다. 끊기면 전처럼 저마다의 간격으로 돌아간다
export const CHECK_MS = 27_000 // 알림이 없어도 묻는 간격. 답이 오기까지를 더해도 30초 안이게
const heard = new Set<() => void>()
let joined = false
export const joinedNow = () => joined
// 읽는 곳(목록 · 열린 터미널 · 상태)이 한 번씩 걸어 둔다. 가려졌거나 보는 부품이 없으면 그쪽에서 읽지 않는다
export const onSessions = (f: () => void) => void heard.add(f)
const ring = () => heard.forEach((f) => f())

// 띠가 선 동안만. on = 이 서버가 알려 주나 (웹 터미널이 닫혀 있으면 알리지 않는다)
export function useSessionsStream(on: boolean) {
  useEffect(() => {
    if (!on) return
    const put = (next: boolean) => {
      if (!next && !joined) return
      joined = next
      ring() // 붙을 때마다 알림이 온 것으로 친다: 끊긴 사이의 것을 놓치지 않게. 끊기면 간격을 되돌린다
    }
    const stop = listenHome({ onEvent: (name) => name === 'sessions' && ring(), onOpen: () => put(true), onError: () => put(false) })
    return () => {
      stop()
      if (!joined) return
      joined = false
      queueMicrotask(ring) // 남아서 보는 부품의 간격을 되돌린다. 함께 떠나는 부품이 그만 본 뒤에
    }
  }, [on])
}
