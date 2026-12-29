import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { heightRange } from '../model/sideWidth'
import { SideResize, type SideMemory } from './SideResize'

// 페이지 서랍 (이슈 #142 걸음 3, docs/plan/plan-primeui-out.md): 단추 하나가 여닫고 본문 위에 뜨는 서랍. 라이브러리 없음.
// 본문을 막지 않는다. 공통 메모의 서랍(WidgetDrawer)과 달리 핀이 없고, 닫히면 움직임이 끝난 뒤 DOM에서 내려간다

export type PageDrawerProps = {
  open: boolean
  from: 'top' | 'right' // 붙는 가장자리
  name: string
  buttonId: string // 여닫는 단추 — 닫으면 초점이 돌아간다
  byHand?: boolean // 그 단추로 열었다 → 초점이 서랍으로. 페이지가 스스로 열었으면 false (초점을 빼앗지 않는다)
  onClose: () => void
  backdrop?: boolean // 뒤를 어둡게 하고, 누르면 닫는다
  closeLabel?: string
  closeFace?: string
  height?: SideMemory // 위에서 내려온 서랍의 높이를 아래쪽 경계로 바꾸고 여기에 기억한다. 안 주면 손잡이가 없다
  className?: string
  style?: CSSProperties // 자리 (top · height · maxHeight)
  lang?: string
  children?: ReactNode
}

const HEIGHT = heightRange(112) // tokens.css의 --top-drawer-min-h (같은지를 시험이 본다)

const TAKES_ESC = '[role="menu"], [data-takes-esc]' // Esc를 제가 쓰는 것 (WidgetDrawer와 같음)

export function PageDrawer(props: PageDrawerProps) {
  const { open, buttonId, byHand = true, onClose } = props
  const box = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  const [still, setStill] = useState(open) // 화면과 함께 저절로 열렸다 — 그때는 움직이지 않는다. 한 번 닫히면 풀린다
  if (still && !open) setStill(false)
  const shown = useRef(props) // 나가는 동안에는 열려 있던 때의 모습 그대로
  if (open) shown.current = props
  const close = useRef(onClose)
  close.current = onClose

  useLayoutEffect(() => {
    if (open && byHand) box.current?.focus({ preventScroll: true })
  }, [open, byHand, buttonId])

  useLayoutEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || (e.target instanceof Element && e.target.closest(TAKES_ESC))) return
      close.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // 닫힘: 초점이 서랍 안에 있거나, 단추로 열었는데 허공에 있을 때만 단추로 — 다른 칸을 눌렀으면 그 칸의 초점을 빼앗지 않는다
  useLayoutEffect(() => {
    if (open || !mounted) return
    const { buttonId, byHand = true } = shown.current
    const at = document.activeElement
    if (box.current?.contains(at) || (byHand && (!at || at === document.body))) document.getElementById(buttonId)?.focus({ preventScroll: true })
  }, [open, mounted])
  useEffect(() => {
    if (open || !mounted) return
    let live = true
    void Promise.allSettled((box.current?.getAnimations() ?? []).map((a) => a.finished)).then(() => live && setMounted(false))
    return () => {
      live = false // 나가는 중에 다시 열렸다
    }
  }, [open, mounted])

  if (!mounted) return null
  const { from, name, backdrop, closeLabel = '닫기', closeFace = '닫기 ✕', height, className, style, lang, children } = shown.current
  const slide = !still || undefined
  return (
    <>
      {backdrop && <div className="page-drawer__backdrop" hidden={!open} data-slide={slide} style={{ top: style?.top }} onClick={onClose} />}
      <div
        ref={box}
        role="dialog"
        aria-label={name}
        lang={lang}
        tabIndex={-1}
        className={`page-drawer${className ? ` ${className}` : ''}`}
        data-from={from}
        data-slide={slide}
        hidden={!open}
        inert={!open}
        style={from === 'top' && height ? ({ ...style, '--drawer-top': style?.top } as CSSProperties) : style}
      >
        <header className="page-drawer__head">
          <h2>{name}</h2>
          <button type="button" className="drawer__close" aria-label={closeLabel} onClick={onClose}>
            {closeFace}
          </button>
        </header>
        <div className="page-drawer__body">{children}</div>
        {from === 'top' && height && <SideResize memory={height} edge="top" range={HEIGHT} name="--top-drawer-h" label={`${name} 높이`} limit="var(--drawer-limit)" />}
      </div>
    </>
  )
}
