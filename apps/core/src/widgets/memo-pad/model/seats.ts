import { useSyncExternalStore } from 'react'
import type { Memo } from '@/entities/memo'

// 고치는 칸의 자리: 이 문서에서 메모 하나는 한 자리에서만 고친다. 메모 화면과 공통 메모 서랍이 같은 메모를 함께 보이고, 고치던 글도 하나를 같이 쓰기 때문이다.
// 자리는 고치는 칸(EditBox)이 떠 있는 동안만 있다
export type Seat = {
  at: string // 입력부의 id
  leave: (then: () => void) => boolean // 칸을 비키게 한다. 조합 중이면 끝낸 글을 지킨 뒤에 then. 저장하는 중이면 거짓
}
const seats = new Map<string, Seat>()
const watchers = new Set<() => void>()
let turn = 0
const tell = () => {
  turn++
  watchers.forEach((f) => f())
}
const keyOf = (m: Pick<Memo, 'id' | 'persona'>) => `${m.persona}.${m.id}`

export const seatOf = (m: Pick<Memo, 'id' | 'persona'>) => seats.get(keyOf(m))

// 앉으면 일어나는 함수를, 이미 다른 칸이 앉아 있으면 null을 준다
export function sit(m: Pick<Memo, 'id' | 'persona'>, seat: Seat): (() => void) | null {
  const key = keyOf(m)
  if (seats.has(key)) return null
  seats.set(key, seat)
  tell()
  return () => {
    if (seats.get(key) === seat) seats.delete(key)
    tell()
  }
}

const watch = (f: () => void) => {
  watchers.add(f)
  return () => void watchers.delete(f)
}
// 자리가 바뀔 때마다 다른 값
export const useSeats = () => useSyncExternalStore(watch, () => turn)
