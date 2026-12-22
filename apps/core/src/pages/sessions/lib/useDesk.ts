import type { DeskAction, DeskAnswer, DeskBodies, SessionDesk } from '@madeleine/db/session-desk'
import { useCallback, useEffect, useRef, useState } from 'react'
import { postDesk, getDesk } from '../api/desk'
import { backoff, LIST_MAX_MS, LIST_MS } from './follow'
import { useVisible } from './useVisible'

// 세션 폴더: 목록과 같은 간격으로 조용히 다시 읽는다 — 다른 창에서 만든 폴더도 저절로 보이게.
// paused = 갈무리 보기의 관리 탭 (부르지 않는다 — security-session-folders SF13)

export type DeskState =
  | { status: 'loading' }
  | { status: 'ok'; desk: SessionDesk; stale: boolean } // stale: 다시 읽기가 안 돼 앞서 읽은 것을 보인다
  | { status: 'down'; why: string } // 한 번도 읽지 못함

export type Change = <K extends DeskAction>(action: K, body: DeskBodies[K]) => Promise<DeskAnswer>

const whyOf = (e: unknown) => (e instanceof DOMException && e.name === 'TimeoutError' ? '제때 답이 없다' : e instanceof Error ? e.message : String(e))

export function useDesk(paused: boolean) {
  const visible = useVisible()
  const [state, setState] = useState<DeskState>({ status: 'loading' })
  const [nudge, setNudge] = useState(0)
  const writes = useRef(0) // 쓰기의 앞뒤로 오른다 — 쓰기 전에 떠난 읽기의 답은 버린다
  const line = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    if (paused || !visible) return
    let alive = true
    let timer = 0
    let failures = 0
    const tick = async () => {
      const at = writes.current
      try {
        const desk = await getDesk()
        if (!alive) return
        failures = 0
        if (at === writes.current) setState({ status: 'ok', desk, stale: false })
      } catch (e) {
        if (!alive) return
        failures++
        if (at === writes.current) setState((s) => (s.status === 'ok' ? { ...s, stale: true } : { status: 'down', why: whyOf(e) }))
      }
      timer = window.setTimeout(tick, backoff(LIST_MS, LIST_MAX_MS, failures))
    }
    void tick()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [paused, visible, nudge])

  const reload = useCallback(() => setNudge((v) => v + 1), [])

  // 누른 차례대로 하나씩 보낸다. 답에 쓴 뒤의 전부가 실려 있어 다시 읽지 않는다
  const change = useCallback<Change>((action, body) => {
    const sent = line.current.then(async () => {
      writes.current++
      try {
        const answer = await postDesk(action, body)
        setState({ status: 'ok', desk: answer.desk, stale: false })
        return answer
      } catch (e) {
        setNudge((v) => v + 1) // 거절되면 보던 것이 낡았을 수 있다 — 바로 다시 읽는다
        throw e
      } finally {
        writes.current++
      }
    })
    line.current = sent.catch(() => undefined)
    return sent
  }, [])

  return { state, reload, change }
}
