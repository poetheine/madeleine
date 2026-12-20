import { useEffect, useSyncExternalStore } from 'react'
import type { Scene } from './types'

// 지금 본문에 그려진 세트. 옆 패널의 장면 줄이 세트를 다시 묻지 않고 본문과 같은 것을 보게 — 장면을 고치거나 "새로 보기"를 누르면 함께 바뀐다
export type ShownSet = { name: string; scenes: Scene[] }
let shown: ShownSet | null = null
const ears = new Set<() => void>()
const put = (next: ShownSet | null) => {
  shown = next
  ears.forEach((f) => f())
}
const listen = (f: () => void) => {
  ears.add(f)
  return () => void ears.delete(f)
}

export const useShownSet = () => useSyncExternalStore(listen, () => shown)
export function useShowSet(name: string, scenes: Scene[]) {
  useEffect(() => {
    put({ name, scenes })
    return () => put(null)
  }, [name, scenes])
}
