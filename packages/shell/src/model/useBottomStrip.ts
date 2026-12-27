import { useLayoutEffect, useRef, type RefObject } from 'react'

// 본문 바닥에 붙어 선 것의 높이를 html의 --strip-h로 알린다 (tokens.css). 본문은 그만큼 바닥을 비우고, 활동 막대 · 옆 패널 · 위젯 막대는 그대로다.
// 화면에 하나. on이 아니면 0 · hold인 동안은 앞서 잰 것을 둔다 (위로 덮은 동안 아래 본문이 움직이지 않게) · after = 적은 바로 뒤에 할 일
export function useBottomStrip(ref: RefObject<HTMLElement | null>, { on = () => true, hold = false, after }: { on?: () => boolean; hold?: boolean; after?: () => void } = {}) {
  const now = useRef({ on, hold, after })
  now.current = { on, hold, after }
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { style } = document.documentElement
    const put = () => {
      const { on, hold, after } = now.current
      if (hold) return
      style.setProperty('--strip-h', `${on() ? el.offsetHeight : 0}px`)
      after?.()
    }
    const sizes = new ResizeObserver(put)
    sizes.observe(el)
    put()
    return () => {
      sizes.disconnect()
      style.removeProperty('--strip-h')
    }
  }, [ref])
}
