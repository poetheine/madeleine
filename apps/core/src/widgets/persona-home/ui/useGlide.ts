import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import { GLIDE } from '@madeleine/foundry/persona'

// 칸은 곧바로 바꾸고, 앞 자리와 새 자리의 차이를 transform으로 되돌렸다가 0으로 보낸다 (FLIP).
// grid-column · grid-row는 transition으로 미끄러지지 않는다. 크기는 scale이 아니라 폭 · 높이로 — 글이 찌그러지지 않는다.
// 쓰는 법: 배치를 바꾸기 바로 앞에 snap(움직인 카드). 지금 눈에 보이는 자리를 재므로 움직이는 도중에 또 바뀌어도 그 자리에서 이어진다.
// 길이와 가속은 홈의 집중 모드와 같은 값
type Seen = { at: Map<string, DOMRect>; board: DOMRect; top?: string }
const cardsOf = (board: HTMLElement) => board.querySelectorAll<HTMLElement>('[data-card]')

export function useGlide(board: RefObject<HTMLDivElement | null>, held?: string) {
  const seen = useRef<Seen | null>(null)
  const running = useRef(new Map<string, Animation>())

  const snap = useCallback(
    (top?: string) => {
      if (!board.current || seen.current) return // 한 번의 바뀜에 처음 잰 것만
      seen.current = { at: new Map([...cardsOf(board.current)].map((el) => [el.dataset.card!, el.getBoundingClientRect()])), board: board.current.getBoundingClientRect(), top }
    },
    [board],
  )

  // 그릴 때마다 보지만 snap이 없었으면 아무것도 하지 않는다
  useLayoutEffect(() => {
    const before = seen.current
    seen.current = null
    if (!before || !board.current) return
    for (const a of running.current.values()) a.cancel()
    running.current.clear()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const now = board.current.getBoundingClientRect()
    // 먼저 모두 재고 나서 움직인다 (재기와 쓰기를 섞지 않음)
    const moves = [...cardsOf(board.current)].map((el) => [el, el.getBoundingClientRect()] as const)
    for (const [el, to] of moves) {
      const id = el.dataset.card!
      const from = before.at.get(id)
      if (!from || id === held) continue // 손에 쥔 카드는 손끝이 움직인다
      const dx = from.left - before.board.left - (to.left - now.left)
      const dy = from.top - before.board.top - (to.top - now.top)
      const sized = Math.abs(from.width - to.width) > 0.5 || Math.abs(from.height - to.height) > 0.5
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && !sized) continue
      const z = id === before.top ? { zIndex: 2 } : {}
      const size = (r: DOMRect) => (sized ? { width: `${r.width}px`, height: `${r.height}px` } : {})
      const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)`, ...size(from), ...z }, { transform: 'none', ...size(to), ...z }], { duration: GLIDE.ms, easing: GLIDE.easing })
      running.current.set(id, a)
    }
  })

  return snap
}
