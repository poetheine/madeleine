import { useEffect, useRef } from 'react'
import { listenHome } from '@/shared/home-stream'

// 켜 둔 화면이 다른 창 · 파일에서 바뀐 것을 따라온다 (docs/security/security-free-pages.md FP18). 알림에는 무엇이 바뀌었는지가 없다 — 다시 읽을 뿐이다
export function useFollowPages(read: () => void, on = true) {
  const now = useRef(read)
  now.current = read
  // 붙을 때마다 알림이 온 것으로 친다: 목록은 앱이 켜질 때 읽은 것이고, 끊긴 사이의 것도 놓치지 않게
  useEffect(() => (on ? listenHome({ onEvent: (name) => name === 'home' && now.current(), onOpen: () => now.current() }) : undefined), [on])
}
