import { useEffect } from 'react'

// 뒤로 가기로 얼려 둔 화면이 되살아날 때 (bfcache — 다시 그려지지 않는다): 그 사이 같은 탭이 다른 페르소나에 들렀을 수 있다
export function useRestored(onRestored: () => void) {
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) onRestored()
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [onRestored])
}
