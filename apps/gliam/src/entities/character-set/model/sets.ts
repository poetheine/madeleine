import { useSyncExternalStore } from 'react'
import { useFetch } from '@madeleine/foundry/api'
import { getSets } from '../api/sets'

// 세트 목록을 읽는 자리(옆 패널 · 책 화면 · 세트 목록)가 여럿이라, 세트가 새로 생기거나 다시 읽으면(reload) 한꺼번에 읽는다
let version = 0
const readers = new Set<() => void>()
const subscribe = (fn: () => void) => {
  readers.add(fn)
  return () => void readers.delete(fn)
}
export function setsChanged() {
  version++
  for (const fn of readers) fn()
}
// off: 묻지 않는다 (갈무리 보기)
export function useSets(off = false) {
  const { state } = useFetch(() => (off ? new Promise<Awaited<ReturnType<typeof getSets>>>(() => undefined) : getSets()), [useSyncExternalStore(subscribe, () => version), off])
  return { state, reload: setsChanged }
}
