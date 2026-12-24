// 화면을 옮긴 뒤 초점이 설 자리 하나. 옮기는 쪽이 적고, 새 화면이 한 번 읽고 비운다.
// 주소나 이력에 적지 않는다 — 새로 고치거나 뒤로 갔을 때 초점이 다시 튀지 않게
export type Landing = { at: 'badge' } | { at: 'row'; id: string } // badge = 활동 막대의 배지 · row = `모든 상황…`의 그 줄
let next: Landing | null = null
export const landOn = (l: Landing) => void (next = l)
export function takeLanding<A extends Landing['at']>(at: A): Extract<Landing, { at: A }> | null {
  if (next?.at !== at) return null
  const l = next as Extract<Landing, { at: A }>
  next = null
  return l
}
