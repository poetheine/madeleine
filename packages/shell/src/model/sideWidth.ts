// 옆 패널 폭 (이슈 #198, docs/spec/spec-side-panel-width.md 정한 것 2 ~ 5) — 순수 함수 (px).
// 값은 tokens.css의 --side-panel-default-w · -min-w · -max-w · -main-min-w와 같다 (코드는 숫자로 셈하므로 같은지를 시험이 본다)
export const SIDE_DEFAULT = 240
export const SIDE_MIN = 180
export const SIDE_MAX = 480
export const SIDE_MAIN_MIN = 400
export const SIDE_STEP = 16 // 방향키 한 번

// 폭의 범위. 안 주면 위의 옆 패널 값. first = 처음 폭: 숫자, 또는 두 칸을 더한 폭에서 셈하는 함수
export type SideRange = { min: number; max: number; main: number; first: number | ((total: number) => number) }
export const SIDE_RANGE: SideRange = { min: SIDE_MIN, max: SIDE_MAX, main: SIDE_MAIN_MIN, first: SIDE_DEFAULT }
export type SideEdge = 'left' | 'right' | 'top' | 'bottom' // 패널이 본문의 어느 쪽에 서나. top · bottom은 높이를 바꾼다 (손잡이는 top의 아래쪽 · bottom의 위쪽 경계)
export const isTall = (edge: SideEdge) => edge === 'top' || edge === 'bottom'
// 높이의 범위: 끝은 본문에 남길 높이까지 뺀 값을 CSS가 주고(SideResize의 limit), 처음 높이는 CSS가 맞춘 지금 높이다
export const heightRange = (min: number): SideRange => ({ min, max: Infinity, main: 0, first: (now) => now })

// 지금 넓힐 수 있는 끝: 480과 "본문이 SIDE_MAIN_MIN만 남을 때의 폭" 가운데 작은 것. 창이 아주 좁아도 SIDE_MIN 밑으로는 가지 않는다
// panel · main = 지금 옆 패널 · 본문 칸의 폭
export const sideMax = (panel: number, main: number, range = SIDE_RANGE) => Math.max(range.min, Math.min(range.max, Math.floor(panel + main - range.main)))

export const clampSide = (width: number, max: number, min = SIDE_MIN) => Math.round(Math.min(max, Math.max(min, width)))

// 처음 폭 (저장한 값이 없을 때)
export const firstSide = (total: number, { first }: SideRange) => (typeof first === 'number' ? first : first(total))

// 저장한 글 → 폭. 숫자가 아니거나 범위 밖이면 없음(처음 폭)
export function readSide(raw: string | null, range = SIDE_RANGE): number | null {
  if (raw == null || !/^\d{2,4}$/.test(raw)) return null
  const n = Number(raw)
  return n >= range.min && n <= range.max ? n : null
}

// 높이: 저절로 맞춘 높이가 끝보다 클 수 있다 (서랍은 글만큼 길어진다). 그동안 끝까지 키우는 움직임은 아무것도 바꾸지 않는다 — 키우려다 줄지 않게
export const heldBack = (now: number, next: number, max: number) => now > max && next >= max

// 글쇠 → 새 폭 (Vaadin Split Layout의 손잡이와 같은 글쇠). 손잡이가 세로 막대라 위 · 아래도 받는다. 모르는 글쇠는 null.
// 좌우 글쇠는 경계선이 움직이는 쪽이다: 오른쪽에 선 패널은 ←가 넓힌다. 높이도 같다: 아래의 패널은 ↑, 위의 패널은 ↓가 키우고 ← · →는 받지 않는다
export function sideKey(key: string, now: number, max: number, edge: SideEdge = 'left', min = SIDE_MIN): number | null {
  if (isTall(edge)) {
    if (key === 'ArrowLeft' || key === 'ArrowRight') return null
    if (edge === 'top' && key === 'ArrowDown') key = 'ArrowUp'
    else if (edge === 'top' && key === 'ArrowUp') key = 'ArrowDown'
  }
  switch (key) {
    case 'ArrowLeft':
      return clampSide(edge === 'left' ? now - SIDE_STEP : now + SIDE_STEP, max, min)
    case 'ArrowRight':
      return clampSide(edge === 'left' ? now + SIDE_STEP : now - SIDE_STEP, max, min)
    case 'ArrowDown':
      return clampSide(now - SIDE_STEP, max, min)
    case 'ArrowUp':
      return clampSide(now + SIDE_STEP, max, min)
    case 'Home':
      return min
    case 'End':
      return max
    default:
      return null
  }
}
