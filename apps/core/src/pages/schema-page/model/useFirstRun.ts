import { useEffect, useState } from 'react'
import { useHasMemos } from '@/entities/memo'
import { DATA_CHANGED, getStarted } from '@/entities/page-data'

// 처음인가: 내 것(링크 · 키워드 · 남긴 메모 — 다른 브라우저에서 남긴 것까지)이 하나도 없다 (docs/plan/plan-first-run.md 4절). 따로 적어 두지 않고 자료로 안다.
// 읽는 동안과 읽지 못한 때는 거짓 — 자료가 있는 사람에게 안내가 비치지 않게. on = 안내가 설 자리가 있다 (갈무리 보기가 아니다)
export function useFirstRun(on: boolean): boolean {
  const memos = useHasMemos()
  const [empty, setEmpty] = useState(false)
  const asks = on && !memos
  useEffect(() => {
    if (!asks) return
    let alive = true
    const read = () => void getStarted().then((r) => alive && setEmpty(r.started === false), () => alive && setEmpty(false))
    read()
    // 표 여럿이 잇달아 바뀌었다고 와도 한 번만 읽는다
    let told = false
    const onChange = () => {
      if (told) return
      told = true
      queueMicrotask(() => (told = false))
      read()
    }
    window.addEventListener(DATA_CHANGED, onChange)
    return () => {
      alive = false
      window.removeEventListener(DATA_CHANGED, onChange)
    }
  }, [asks])
  return asks && empty
}
