import { useCallback, useRef, useState, type MouseEvent } from 'react'

// 잇단 누름이 뜻하지 않은 것에 닿지 않게 (이슈 #138 — 지운 줄 자리에 다음 줄이 올라와 그 폴더까지 지워지던 일).
// - lock: 보내는 동안 만들기 · 지우기 · 되돌리기를 잠근다. 두 번째 누름은 보내지 않는다 (된 일을 못 했다고 말하지 않게)
// - settle: 창이 열리고 닫힐 때와 답이 온 때. 그 뒤 SETTLE_MS 안의 "같은 자리 누름"(글쇠면 같은 단추)은 버린다. 다른 자리는 막지 않는다
// onClickCapture는 화면을 감싼 칸에 단다 (그 안의 dialog까지)
export const SETTLE_MS = 500 // 두 번 누르기로 치는 사이
const NEAR_PX = 10

export function useSteady() {
  const [sending, setSending] = useState(false)
  const busy = useRef(false)
  const quiet = useRef(0)
  const last = useRef<{ x: number; y: number; target: EventTarget | null }>({ x: 0, y: 0, target: null })

  const settle = useCallback(() => {
    quiet.current = performance.now() + SETTLE_MS
  }, [])
  const lock = useCallback(
    async (fn: () => Promise<void>) => {
      if (busy.current) return
      busy.current = true
      setSending(true)
      try {
        await fn()
      } finally {
        busy.current = false
        setSending(false)
        settle()
      }
    },
    [settle],
  )
  const onClickCapture = useCallback(
    (e: MouseEvent) => {
      const byKey = e.detail === 0
      const same = byKey ? e.target === last.current.target : Math.abs(e.clientX - last.current.x) < NEAR_PX && Math.abs(e.clientY - last.current.y) < NEAR_PX
      if (same && performance.now() < quiet.current) {
        e.preventDefault()
        e.stopPropagation()
        settle() // 이어 누르는 동안은 계속 버린다
        return
      }
      last.current = { x: e.clientX, y: e.clientY, target: e.target }
    },
    [settle],
  )
  return { sending, lock, settle, onClickCapture }
}
