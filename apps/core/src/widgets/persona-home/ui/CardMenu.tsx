import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { Button } from '@madeleine/foundry/ui'
import type { Box } from '../model/grid'

// 고른 카드의 도구 — 카드 곁에 뜬다 (docs/plan/plan-persona-home-next.md 새 9-19, 이슈 #56).
// 격자의 첫 칸에 놓고 transform으로만 옮긴다 → 칸 셈 · 줄 높이 · 카드의 움직임에 끼지 않는다. 카드의 자리는 배치의 수로 셈한다(미끄러지는 동안에도 갈 자리)
const TOOLS = [
  ['←', '왼쪽으로', [-1, 0, 0, 0]],
  ['→', '오른쪽으로', [1, 0, 0, 0]],
  ['↑', '위로', [0, -1, 0, 0]],
  ['↓', '아래로', [0, 1, 0, 0]],
  ['좁게', '좁게', [0, 0, -1, 0]],
  ['넓게', '넓게', [0, 0, 1, 0]],
  ['낮게', '낮게', [0, 0, 0, -1]],
  ['높게', '높게', [0, 0, 0, 1]],
] as const
const SIZES = TOOLS.slice(4)
const SPACE = 8 // px. 카드와 메뉴의 사이

type Props = {
  name: string
  named: boolean // 이름도 적는다 — 바로가기는 한 칸이면 카드에 이름이 없다. 폭을 바꾸는 동안 단추가 밀리지 않게 폭과 상관없이
  fixed: boolean // 메모: 크기만
  mine: boolean // 내 카드는 지우고, 기본 카드는 감춘다
  busy: boolean
  box: Box
  cols: number // 격자의 칸 수
  cell: () => [number, number] // 한 칸의 px (사이 포함)
  bar: RefObject<HTMLElement | null> // 위에 붙어 따라오는 머리 (없으면 도구 줄)
  onStep: (d: readonly [number, number, number, number]) => void
  onFix: (opener: HTMLElement) => void
  onRemove: () => void
}

export function CardMenu({ name, named, fixed, mine, busy, box, cols, cell, bar, onStep, onFix, onRemove }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const at = useRef<[number, number]>([0, 0])
  const inside = useRef(false) // 포인터가 메뉴 안 → 그 자리에 선다 (거듭 누르는 단추가 달아나지 않게)
  const pressed = useRef<DOMRect | null>(null) // 누를 때 창에서의 자리. 격자가 짧아져 화면이 밀려도 손끝에 남긴다

  const to = (x: number, y: number) => {
    at.current = [x, y]
    ref.current!.style.transform = `translate(${x}px, ${y}px)`
  }
  // 카드 위, 오른쪽 끝을 맞춤 → 위가 모자라면 아래 → 카드가 화면을 다 덮으면 보이는 맨 아래
  const place = () => {
    const el = ref.current!
    const board = el.parentElement!
    const [w, h] = cell()
    const gap = w * cols - board.clientWidth
    const [x, y, cw, ch] = box
    const top = board.getBoundingClientRect().top
    const from = Math.max(0, (bar.current?.getBoundingClientRect().bottom ?? 0) - top)
    const until = window.innerHeight - parseFloat(getComputedStyle(el).scrollMarginBottom) - top
    const above = y * h - SPACE - el.offsetHeight
    const below = (y + ch) * h - gap + SPACE
    to(
      Math.max(0, Math.min((x + cw) * w - gap, board.clientWidth) - el.offsetWidth),
      above >= from ? above : below + el.offsetHeight <= until ? below : Math.max(from, until - el.offsetHeight),
    )
  }
  const again = useRef(place)
  useLayoutEffect(() => {
    again.current = place
    const was = pressed.current
    pressed.current = null
    if (!inside.current) return place()
    if (!was) return
    const now = ref.current!.getBoundingClientRect()
    to(at.current[0] + was.left - now.left, at.current[1] + was.top - now.top)
  })
  // 키보드로 옮기면 메뉴도 따라가므로 초점이 화면 밖으로 나가지 않게
  useLayoutEffect(() => {
    if (!inside.current && ref.current!.contains(document.activeElement)) ref.current!.scrollIntoView({ block: 'nearest' })
  }, [box.join()])
  useEffect(() => {
    const read = () => {
      if (!ref.current) return // 메뉴가 사라진 뒤에 한 번 더 불릴 때가 있다
      pressed.current = null
      if (!inside.current) again.current()
    }
    const watch = new ResizeObserver(read)
    watch.observe(ref.current!.parentElement!)
    window.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)
    return () => {
      watch.disconnect()
      window.removeEventListener('scroll', read)
      window.removeEventListener('resize', read)
    }
  }, [])

  return (
    <div
      ref={ref}
      className="home-menu"
      role="group"
      aria-label={`${name} 자리와 크기`}
      data-menu
      onPointerEnter={() => {
        inside.current = true
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'touch') return // 손가락은 뗄 때마다 나간다 — 다른 곳을 누르면 메뉴가 사라진다
        inside.current = false
        place()
      }}
    >
      {named && <small className="home-menu__name">{name}</small>}
      {(fixed ? SIZES : TOOLS).map(([mark, word, d]) => (
        <Button
          key={word}
          label={`${name} ${word}`}
          size="lg"
          data-tool={word}
          disabled={busy}
          onClick={() => {
            pressed.current = ref.current!.getBoundingClientRect()
            onStep(d)
          }}
        >
          {mark}
        </Button>
      ))}
      {!fixed && (
        <>
          <Button label={`${name} 카드 고치기`} size="lg" data-fix disabled={busy} onClick={(e) => onFix(e.currentTarget)}>
            카드 고치기
          </Button>
          <Button label={`${name} ${mine ? '지우기' : '감추기'}`} kind={mine ? 'danger' : 'plain'} size="lg" data-remove disabled={busy} onClick={onRemove}>
            {mine ? '지우기' : '감추기'}
          </Button>
        </>
      )}
    </div>
  )
}
