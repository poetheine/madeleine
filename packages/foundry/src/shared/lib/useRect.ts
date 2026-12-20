import { useLayoutEffect, useState, type RefObject } from 'react'

// 기준 요소의 화면 위 자리 (getBoundingClientRect). on일 때만 재고, 스크롤 · 창 크기 · 요소 크기가 바뀌면 다시 잼.
// 쓰는 곳: 탭 줄은 그 자리에 두고 Drawer만 바로 아래(위)에서 열기
export type Edge = { top: number; bottom: number }

export function useRect(ref: RefObject<HTMLElement | null>, on: boolean): Edge | null {
  const [edge, setEdge] = useState<Edge | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) {
      setEdge(null)
      return
    }
    const read = () => {
      const r = el.getBoundingClientRect()
      // 같은 값이면 그대로 (스크롤마다 다시 그리지 않게)
      setEdge((p) => (p && p.top === r.top && p.bottom === r.bottom ? p : { top: r.top, bottom: r.bottom }))
    }
    read()
    let raf = 0
    const later = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(read)
    }
    window.addEventListener('resize', later)
    window.addEventListener('scroll', later, true)
    const ro = new ResizeObserver(later)
    ro.observe(el)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', later)
      window.removeEventListener('scroll', later, true)
      ro.disconnect()
    }
  }, [ref, on])
  return on ? edge : null
}
