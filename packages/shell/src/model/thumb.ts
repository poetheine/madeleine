// 떠 있는 스크롤바(ui/ScrollArea.tsx) 손잡이의 길이와 자리 — 순수 함수 (px). null = 넘치지 않아 손잡이가 없다
export const THUMB_MIN = 24
export type Sizes = { view: number; content: number; top: number } // clientHeight · scrollHeight · scrollTop
export type Thumb = { length: number; at: number; perPx: number } // perPx = 손잡이 1px에 내용이 움직이는 px

export function thumbOf({ view, content, top }: Sizes): Thumb | null {
  const range = content - view
  if (view <= 0 || range <= 1) return null // 1px = 소수 크기의 반올림
  const length = Math.min(view, Math.max(THUMB_MIN, (view * view) / content))
  const travel = view - length
  const at = travel * Math.min(1, Math.max(0, top / range))
  return { length, at, perPx: travel > 0 ? range / travel : 0 }
}
