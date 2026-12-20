import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'

// 처음 그려질 때 한 번 자라는 막대. CSS 애니메이션으로 두면 카드를 놓을 때마다 다시 자란다:
// 놓으면 읽는 차례에 맞춰 카드의 DOM 자리를 옮기는데, 브라우저는 옮긴 요소의 CSS 애니메이션을 처음부터 튼다
export function GrowBar({ className, share, children }: { className: string; share: number; children: ReactNode }) {
  const bar = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    bar.current?.animate?.([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' })
  }, [])
  return (
    <span ref={bar} className={className} style={{ '--share': share } as CSSProperties}>
      {children}
    </span>
  )
}
