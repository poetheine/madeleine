import { useCallback, useEffect, useRef, useState } from 'react'
import { backoff, canFollow, LIVE_MS, TAIL_MAX_MS, TAIL_MS } from './follow'
import type { QuietResult } from './useSessionWindow'
import { useVisible } from './useVisible'

// 저절로 잇기: 쓰는 중인 세션의 끝을 TAIL_MS마다 조용히 이어 읽는다 (앞 읽기가 끝난 뒤에 다음을 잡아 겹치지 않는다).
// 쓰는 중이 아니면 쉬고, 목록의 때 · 크기(stamp)가 바뀌면 한 번 읽어 다시 살아난다

export type FollowState = 'on' | 'rest' | 'retry' | 'off'

export function useFollowTail({ live, stamp, next, end, readQuiet }: { live: boolean; stamp: string; next: number | null; end: number | null; readQuiet: () => Promise<QuietResult> }) {
  const visible = useVisible()
  const [auto, setAuto] = useState(true)
  const [recent, setRecent] = useState(false) // 방금 새 줄을 받았다 (목록을 못 읽는 동안에도 쓰는 중임을 안다)
  const [failing, setFailing] = useState(false)
  const recentTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(recentTimer.current), [])

  const ready = canFollow({ auto, visible, next, end })
  const writing = live || recent

  // 새 줄이 온다고 보고 읽기 시작한다: 새 줄을 받았을 때 · 여기서 글을 보냈을 때 (쉬던 세션은 목록이 알려 줄 때까지 기다리지 않는다)
  const expect = useCallback(() => {
    setRecent(true)
    window.clearTimeout(recentTimer.current)
    recentTimer.current = window.setTimeout(() => setRecent(false), LIVE_MS)
  }, [])

  const read = useCallback(async () => {
    const r = await readQuiet()
    if (r === 'new') expect()
    if (r !== 'skip') setFailing(r === 'fail')
    return r
  }, [readQuiet, expect])

  // 쓰는 중이면 되풀이. 아니면 때 · 크기가 바뀌었거나 화면이 돌아왔을 때 한 번 (실패하면 늦춰 다시)
  const wake = writing ? '' : stamp
  useEffect(() => {
    if (!ready) return
    let alive = true
    let timer = 0
    let failures = 0
    const tick = async () => {
      const r = await read()
      if (!alive) return
      if (r === 'fail') failures++
      else if (r !== 'skip') failures = 0
      if (writing || failures > 0 || r === 'skip') timer = window.setTimeout(tick, backoff(TAIL_MS, TAIL_MAX_MS, failures))
    }
    void tick()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [ready, writing, wake, read])

  const state: FollowState = !auto ? 'off' : failing ? 'retry' : writing ? 'on' : 'rest'
  return { auto, setAuto, writing, state, expect }
}
