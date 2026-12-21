import { useLayoutEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { thumbOf } from '../model/thumb'

// 세로로 넘치는 상자에 떠 있는 스크롤바 (이슈 #148, 바탕은 docs/spec/spec-datatable-scrollbar.md 5절 (나)).
// 셸의 옆 패널도 쓰므로 #198에서 foundry(shared/ui/scroll-area)에서 셸로 옮겼다 — 구현은 이 한 벌. 모양은 shell.css "떠 있는 스크롤바"
// 스크롤은 브라우저의 것 그대로다 — 휠 · 글쇠 · 손가락. 기본 막대만 숨기고 손잡이를 같은 칸에 겹쳐 그린다 → 내용의 폭이 흔들리지 않는다.
// 손잡이는 마우스의 거들기라 화면 읽기와 Tab에서는 빠진다. 올리거나 스크롤하거나 글쇠 초점이 안에 있을 때 보인다 (CSS). 강제 색 모드는 기본 막대
const IDLE_MS = 900 // 마지막 움직임 뒤 손잡이가 사라지기까지

type Props = { children: ReactNode; className?: string; ref?: RefObject<HTMLDivElement | null> } // ref = 스크롤되는 상자

export function ScrollArea({ children, className, ref }: Props) {
  const own = useRef<HTMLDivElement>(null)
  const view = ref ?? own
  const content = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; top: number } | null>(null)

  const now = () => thumbOf({ view: view.current!.clientHeight, content: view.current!.scrollHeight, top: view.current!.scrollTop })

  useLayoutEffect(() => {
    const box = view.current!
    const bar = thumb.current!
    const area = box.parentElement!
    const draw = () => {
      const t = now()
      bar.hidden = !t
      if (!t) return
      bar.style.height = `${t.length}px`
      bar.style.transform = `translateY(${t.at}px)`
    }
    let idle = 0
    const onScroll = () => {
      draw()
      area.setAttribute('data-scrolling', '')
      window.clearTimeout(idle)
      idle = window.setTimeout(() => area.removeAttribute('data-scrolling'), IDLE_MS)
    }
    // 손잡이는 상자 밖의 형제라 휠이 상자로 가지 않는다 → 넘겨 준다. 끝에 닿았으면 놓아 두어 페이지가 잇는다
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return // 확대
      const before = box.scrollTop
      box.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1)
      if (box.scrollTop !== before) e.preventDefault()
    }
    const sizes = new ResizeObserver(draw) // 상자(카드 크기)와 내용(거르기 · 더 보기) 어느 쪽이 바뀌어도
    sizes.observe(box)
    sizes.observe(content.current!)
    box.addEventListener('scroll', onScroll, { passive: true })
    bar.addEventListener('wheel', onWheel, { passive: false })
    draw()
    return () => {
      sizes.disconnect()
      window.clearTimeout(idle)
      box.removeEventListener('scroll', onScroll)
      bar.removeEventListener('wheel', onWheel)
    }
  }, [])

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault() // 글이 골라지거나 초점이 옮겨 가지 않게
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { y: e.clientY, top: view.current!.scrollTop }
    e.currentTarget.setAttribute('data-drag', '')
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    const t = d && now()
    if (t) view.current!.scrollTop = d.top + (e.clientY - d.y) * t.perPx
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    e.currentTarget.removeAttribute('data-drag')
  }

  return (
    <div className={className ? `scroll-area ${className}` : 'scroll-area'}>
      <div className="scroll-area__view" ref={view}>
        <div ref={content}>{children}</div>
      </div>
      <div className="scroll-area__thumb" ref={thumb} aria-hidden="true" hidden onPointerDown={down} onPointerMove={move} onPointerUp={up} onLostPointerCapture={up} />
    </div>
  )
}
