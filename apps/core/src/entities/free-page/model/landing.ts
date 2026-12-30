import type { GonePage } from '../api/keep'

// 화면을 옮긴 뒤 새 화면이 한 번 할 일. 옮기는 쪽이 적고, 새 화면이 보고 지운다. 주소나 이력에 적지 않는다 — 새로 고치거나 뒤로 갔을 때 되풀이하지 않게
//   made = 막 만든 페이지: 고치기를 켠 채로 연다 · away = 페이지에서 바로 치웠다: `모든 페이지`의 제목 곁에 되돌리기를 보인다
type Landing = { made: string } | { away: GonePage }
let next: Landing | null = null
export const landPage = (l: Landing) => void (next = l)
export const madeNow = (id: string) => next !== null && 'made' in next && next.made === id
export const awayNow = (owner: string) => (next !== null && 'away' in next && next.away.owner === owner ? next.away : null)
export const landed = () => void (next = null)
