import { useEffect } from 'react'

// 뒤로 가기로 얼려 둔 화면이 되살아날 때 (bfcache — 다시 그려지지 않는다): 그 사이 같은 탭의 다른 화면이 Drawer를 여닫았을 수 있다.
// 앱(apps/core shared/persona/restored.ts)의 같은 이름 훅과 같은 몸 — 패키지는 앱을 부르지 않아 따로 둔다 (이슈 #100 걸음 4)
export function useRestored(onRestored: () => void) {
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) onRestored()
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [onRestored])
}
