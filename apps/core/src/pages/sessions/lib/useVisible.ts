import { useSyncExternalStore } from 'react'

// 화면이 보이나 (다른 탭 · 가려진 창이면 false)
const subscribe = (fn: () => void) => {
  document.addEventListener('visibilitychange', fn)
  return () => document.removeEventListener('visibilitychange', fn)
}
export const useVisible = () => useSyncExternalStore(subscribe, () => document.visibilityState !== 'hidden')
