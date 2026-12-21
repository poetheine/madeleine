import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { clampSide, readSide, SIDE_DEFAULT, SIDE_MAX, SIDE_MIN, sideKey, sideMax } from '../model/sideWidth'

// 옆 패널 폭의 손잡이 (이슈 #198, docs/spec/spec-side-panel-width.md 정한 것 1 ~ 7). 옆 패널(aside.side-panel)의 오른쪽 경계에 선다.
// 끌기 · 글쇠(Tab으로 닿음 — 방향키 16px, Home · End = 끝)로 바꾸고, 두 번 누르면 처음 폭. 키보드는 Vaadin Split Layout의 손잡이를 본떴다 (그 부품은 쓰지 않는다 — 명세 1절).
// 폭은 html의 --side-panel-w 하나 — 셸 격자(.shell--side)와 본문 왼쪽 시작(--sidebar-w, 서랍 · 덮개가 읽음)이 함께 움직인다.
// 창이 좁아 본문이 --side-panel-main-min-w보다 줄면 CSS가 더 넓히지 않는다 (shell.css --side-panel-now). 기억할 곳(이 브라우저에 값 하나)은 쓰는 앱이 준다 (SideMemory).
// 좁은 창(셸이 옆 패널을 위로 접는 너비)에서는 CSS가 숨기고, 집중 모드 · inert에서는 옆 패널과 함께 숨고 막힌다
const VAR = '--side-panel-w'

function apply(width: number | null) {
  const style = document.documentElement.style
  if (width == null) style.removeProperty(VAR)
  else style.setProperty(VAR, `${width}px`)
}

// 폭을 기억할 곳: 쓰는 앱이 준다 (Drawer의 DrawerMemory와 같은 약속 — 패키지는 저장소 · 열쇠 이름을 모른다). 글 그대로 주고받고, 읽은 글은 여기서 거른다
export type SideMemory = { read: () => string | null; keep: (raw: string | null) => void }

export function SideResize({ memory }: { memory: SideMemory }) {
  const handle = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null) // null = 처음 폭 (저장 없음)
  const [max, setMax] = useState(SIDE_MAX)
  const drag = useRef<{ x: number; from: number; max: number } | null>(null)
  const latest = useRef<number | null>(null) // 끌기를 놓을 때 적을 값 (그리기를 기다리지 않는다)

  // 옆 패널 · 본문 칸의 지금 폭으로 넓힐 수 있는 끝을 잰다
  const measure = useCallback(() => {
    const panel = handle.current?.parentElement
    const main = panel?.nextElementSibling
    if (!panel || !main) return SIDE_MAX
    return sideMax(panel.getBoundingClientRect().width, main.getBoundingClientRect().width)
  }, [])

  // 처음 그릴 때 기억한 폭을 칠하기 전에 건다 · 창 크기가 바뀌면 끝을 다시 잰다
  useLayoutEffect(() => {
    const first = readSide(memory.read())
    latest.current = first
    setWidth(first)
    apply(first)
    setMax(measure())
    const onResize = () => setMax(measure())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [memory, measure])

  const shown = clampSide(width ?? SIDE_DEFAULT, max) // 화면에 선 폭 (저장한 값이 지금 끝보다 크면 끝)

  const set = (next: number | null, keep: boolean) => {
    latest.current = next
    setWidth(next)
    apply(next)
    if (keep) memory.keep(next == null ? null : String(next))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const m = measure()
    const next = sideKey(e.key, clampSide(width ?? SIDE_DEFAULT, m), m)
    if (next == null) return
    e.preventDefault() // 방향키가 쪽을 밀지 않게
    setMax(m)
    set(next, true)
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault() // 글이 골라지지 않게 (초점은 아래에서 손잡이로)
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    const panel = e.currentTarget.parentElement!
    const m = measure()
    setMax(m)
    drag.current = { x: e.clientX, from: panel.getBoundingClientRect().width, max: m }
    e.currentTarget.setAttribute('data-drag', '')
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d) set(clampSide(d.from + e.clientX - d.x, d.max), false)
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current = null
    e.currentTarget.removeAttribute('data-drag')
    memory.keep(latest.current == null ? null : String(latest.current))
  }

  return (
    <div
      ref={handle}
      className="side-panel__resize"
      role="separator"
      aria-orientation="vertical"
      aria-label="옆 패널 폭"
      aria-valuemin={SIDE_MIN}
      aria-valuemax={max}
      aria-valuenow={shown}
      aria-valuetext={`${shown}px`}
      tabIndex={0}
      title="끌어서 폭 바꾸기 · 두 번 누르면 처음 폭"
      onKeyDown={onKeyDown}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onLostPointerCapture={up}
      onDoubleClick={() => set(null, true)}
    />
  )
}
