// 옆 패널 폭 (이슈 #198, docs/spec/spec-side-panel-width.md 정한 것 2 ~ 5) — 순수 함수 (px).
// 값은 tokens.css의 --side-panel-default-w · -min-w · -max-w · -main-min-w와 같다 (코드는 숫자로 셈하므로 같은지를 시험이 본다)
export const SIDE_DEFAULT = 240
export const SIDE_MIN = 180
export const SIDE_MAX = 480
export const SIDE_MAIN_MIN = 400
export const SIDE_STEP = 16 // 방향키 한 번

// 지금 넓힐 수 있는 끝: 480과 "본문이 SIDE_MAIN_MIN만 남을 때의 폭" 가운데 작은 것. 창이 아주 좁아도 SIDE_MIN 밑으로는 가지 않는다
// panel · main = 지금 옆 패널 · 본문 칸의 폭
export const sideMax = (panel: number, main: number) => Math.max(SIDE_MIN, Math.min(SIDE_MAX, Math.floor(panel + main - SIDE_MAIN_MIN)))

export const clampSide = (width: number, max: number) => Math.round(Math.min(max, Math.max(SIDE_MIN, width)))

// 저장한 글 → 폭. 숫자가 아니거나 범위 밖이면 없음(처음 폭)
export function readSide(raw: string | null): number | null {
  if (raw == null || !/^\d{2,4}$/.test(raw)) return null
  const n = Number(raw)
  return n >= SIDE_MIN && n <= SIDE_MAX ? n : null
}

// 글쇠 → 새 폭 (Vaadin Split Layout의 손잡이와 같은 글쇠). 손잡이가 세로 막대라 위 · 아래도 받는다. 모르는 글쇠는 null
export function sideKey(key: string, now: number, max: number): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampSide(now - SIDE_STEP, max)
    case 'ArrowRight':
    case 'ArrowUp':
      return clampSide(now + SIDE_STEP, max)
    case 'Home':
      return SIDE_MIN
    case 'End':
      return max
    default:
      return null
  }
}
