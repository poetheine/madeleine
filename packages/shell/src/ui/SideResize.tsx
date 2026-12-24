import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { clampSide, firstSide, readSide, SIDE_RANGE, sideKey, sideMax, type SideEdge, type SideRange } from '../model/sideWidth'

// 옆 패널 폭의 손잡이 (이슈 #198, docs/spec/spec-side-panel-width.md 정한 것 1 ~ 7). 옆 패널(aside.side-panel)의 오른쪽 경계에 선다.
// 끌기 · 글쇠(Tab으로 닿음 — 방향키 16px, Home · End = 끝)로 바꾸고, 두 번 누르면 처음 폭. 키보드는 Vaadin Split Layout의 손잡이를 본떴다 (그 부품은 쓰지 않는다 — 명세 1절).
// 폭은 html의 --side-panel-w 하나 — 셸 격자(.shell--side)와 본문 왼쪽 시작(--sidebar-w, 서랍 · 덮개가 읽음)이 함께 움직인다.
// 창이 좁아 본문이 --side-panel-main-min-w보다 줄면 CSS가 더 넓히지 않는다 (shell.css --side-panel-now). 기억할 곳(이 브라우저에 값 하나)은 쓰는 앱이 준다 (SideMemory).
// 좁은 창(셸이 옆 패널을 위로 접는 너비)에서는 CSS가 숨기고, 집중 모드 · inert에서는 옆 패널과 함께 숨고 막힌다.
// 다른 2분할에도 쓴다: edge · range · name · label을 준다 (안 주면 위의 옆 패널). 손잡이는 패널의 바로 아래 자식이고, 본문은 패널의 옆 형제다.
// 패널은 position이 있어야 하고(손잡이가 그 경계에 선다), 폭은 쓰는 쪽 CSS가 name의 변수에서 읽어 같은 범위로 자른다
function apply(name: string, width: number | null) {
  const style = document.documentElement.style
  if (width == null) style.removeProperty(name)
  else style.setProperty(name, `${width}px`)
}

// 폭을 기억할 곳: 쓰는 앱이 준다 (Drawer의 DrawerMemory와 같은 약속 — 패키지는 저장소 · 열쇠 이름을 모른다). 글 그대로 주고받고, 읽은 글은 여기서 거른다
export type SideMemory = { read: () => string | null; keep: (raw: string | null) => void }

export type SideResizeProps = {
  memory: SideMemory // 그릴 때마다 같은 것을 준다 — 바뀌면 기억한 폭을 다시 읽는다
  edge?: SideEdge // 패널이 본문의 어느 쪽에 서나
  range?: SideRange // memory와 같이 늘 같은 것
  name?: `--${string}` // 폭을 적을 CSS 변수 (html에)
  label?: string // 읽히는 이름
}

export function SideResize({ memory, edge = 'left', range = SIDE_RANGE, name = '--side-panel-w', label = '옆 패널 폭' }: SideResizeProps) {
  const handle = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null) // null = 처음 폭 (저장 없음)
  const [{ max, total }, setRoom] = useState({ max: range.max, total: 0 }) // total = 두 칸을 더한 폭
  const drag = useRef<{ x: number; from: number; max: number } | null>(null)
  const latest = useRef<number | null>(null) // 끌기를 놓을 때 적을 값 (그리기를 기다리지 않는다)

  // 옆 패널 · 본문 칸의 지금 폭으로 넓힐 수 있는 끝을 잰다
  const measure = useCallback(() => {
    const panel = handle.current?.parentElement
    const main = edge === 'left' ? panel?.nextElementSibling : panel?.previousElementSibling
    if (!panel || !main) return { max: range.max, total: 0 }
    const [a, b] = [panel.getBoundingClientRect().width, main.getBoundingClientRect().width]
    return { max: sideMax(a, b, range), total: a + b }
  }, [edge, range])

  // 처음 그릴 때 기억한 폭을 칠하기 전에 건다 · 창 크기가 바뀌면 끝을 다시 잰다
  useLayoutEffect(() => {
    const first = readSide(memory.read(), range)
    latest.current = first
    setWidth(first)
    apply(name, first)
    setRoom(measure())
    const onResize = () => setRoom(measure())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [memory, measure, name, range])

  const shown = clampSide(width ?? firstSide(total, range), max, range.min) // 화면에 선 폭 (저장한 값이 지금 끝보다 크면 끝)

  const set = (next: number | null, keep: boolean) => {
    latest.current = next
    setWidth(next)
    apply(name, next)
    if (keep) memory.keep(next == null ? null : String(next))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const m = measure()
    const next = sideKey(e.key, clampSide(width ?? firstSide(m.total, range), m.max, range.min), m.max, edge, range.min)
    if (next == null) return
    e.preventDefault() // 방향키가 쪽을 밀지 않게
    setRoom(m)
    set(next, true)
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault() // 글이 골라지지 않게 (초점은 아래에서 손잡이로)
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    const panel = e.currentTarget.parentElement!
    const m = measure()
    setRoom(m)
    drag.current = { x: e.clientX, from: panel.getBoundingClientRect().width, max: m.max }
    e.currentTarget.setAttribute('data-drag', '')
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d) set(clampSide(d.from + (e.clientX - d.x) * (edge === 'left' ? 1 : -1), d.max, range.min), false)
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
      data-edge={edge === 'left' ? undefined : edge}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={range.min}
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
