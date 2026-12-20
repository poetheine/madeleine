import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { MoveKey } from '../paging'

// 컨베이어 목록의 화면 쪽 공용 (docs/plan/plan-conveyor-list.md 11-1절 정한 것). 키워드(걸음 1) · 링크(걸음 2)가 함께 쓴다 — 셈은 paging.ts

// 목록이 받는 키 → 갈 곳 (Home · End를 받을지는 화면이 가른다 — 찾기 칸에서는 글자 사이)
export const CONVEYOR_KEYS: Record<string, MoveKey> = { ArrowDown: 'down', ArrowUp: 'up', PageDown: 'pageDown', PageUp: 'pageUp', Home: 'home', End: 'end' }

// 목록 칸의 높이: 몸(.kb-body)의 위부터 화면 바닥까지 (정한 것 8) — 문서는 스크롤하지 않는다. 줄 수는 칸 높이에서 나온다.
// 위 머리 높이가 알림에 따라 바뀌어 CSS 하나로 못 정해 JS로 잰다 (걸음 1 해석 ⑤)
export function useConveyorBox() {
  const bodyRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [bodyH, setBodyH] = useState<number | null>(null)
  const fit = useCallback(() => {
    const el = bodyRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const main = el.closest('.main') ?? document.body
    const last = main.lastElementChild
    // 칸 아래에 남는 것: 같은 본문 안 뒤의 것 · 본문 바닥 여백 · 상태바 자리 (body 바닥 여백)
    const tail = (last ? Math.max(0, last.getBoundingClientRect().bottom - r.bottom) : 0) + parseFloat(getComputedStyle(main).paddingBottom || '0') + parseFloat(getComputedStyle(document.body).paddingBottom || '0')
    const h = Math.max(240, Math.floor(window.innerHeight - (r.top + window.scrollY) - tail))
    setBodyH((was) => (was === h ? was : h))
  }, [])
  useLayoutEffect(fit)
  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fit])
  // 목록 칸이 제 안에서 스크롤하나 (좁아서 옆 칸이 아래로 쌓이면 아니다 — 그때는 문서가 스크롤)
  const boxed = () => !!boxRef.current && getComputedStyle(boxRef.current).overflowY !== 'visible'
  const rollTop = () => {
    if (boxRef.current) boxRef.current.scrollTop = 0
  }
  // 몸에 달 것: 잰 뒤에만 칸을 가둔다
  const bodyProps = {
    ref: bodyRef,
    'data-boxed': bodyH === null ? undefined : '',
    style: bodyH === null ? undefined : ({ '--kb-body-h': `${bodyH}px` } as CSSProperties),
  }
  return { bodyRef, boxRef, bodyH, boxed, rollTop, bodyProps }
}
