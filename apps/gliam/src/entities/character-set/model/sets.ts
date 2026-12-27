import { useRef, useSyncExternalStore } from 'react'
import { useFetch } from '@madeleine/foundry/api'
import { getSets } from '../api/sets'
import { setsOfBook } from './books'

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

// 세트를 쓰지 않는다고 적은 책(noSet)의 빈 세트 자리를 세우지 않나 (이슈 #218). 묶인 세트가 있거나 목록을 읽지 못했으면 세운다 — 있는 것을 말없이 감추지 않는다.
// 책(noSet = undefined)이나 세트를 다시 읽는 동안은 앞의 답 그대로 — 자리가 사라졌다 서면 그 안의 결과 글을 잃는다
export function useHidesSets(noSet: boolean | undefined, state: ReturnType<typeof useSets>['state'], bookId: string) {
  const last = useRef({ noSet: false, empty: true })
  if (noSet !== undefined) last.current.noSet = noSet
  if (state.status !== 'loading') last.current.empty = state.status === 'ready' && !setsOfBook(state.data.sets, bookId).length
  return last.current.noSet && last.current.empty
}
