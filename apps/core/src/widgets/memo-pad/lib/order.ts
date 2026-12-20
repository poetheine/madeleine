import type { Memo } from '@/entities/memo'

// 목록의 차례: 때(stampOf)가 최근인 것부터. 때를 무엇으로 볼지는 목록이 정한다 — 고친 때, 고치기 전의 때, 고치는 동안 붙들어 둔 때
export const inOrder = (memos: readonly Memo[], stampOf: (m: Memo) => string): Memo[] => {
  const later = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0)
  return [...memos].sort((a, b) => later(stampOf(a), stampOf(b)) || later(a.createdAt, b.createdAt) || later(a.id, b.id))
}

// 여기서 고친 줄은 고치기 전의 때(was)로 선다 — 보던 자리에서 뛰지 않고, 다음에 열 때 맨 위로 간다.
// 그 뒤에 다른 곳에서 또 고치면 푼다. 표로 옮기며 때만 달라진 것은 고친 것이 아니다
export type Held = Readonly<Record<string, { was: string; at: string; text: string }>> // 메모 id → 고치기 전의 때 · 저장할 때의 때와 글
export const isHeld = (m: Memo, held: Held) => Object.hasOwn(held, m.id) && (held[m.id].at === m.updatedAt || held[m.id].text === m.text)
export const placeAt = (m: Memo, held: Held) => (isHeld(m, held) ? held[m.id].was : m.updatedAt)
