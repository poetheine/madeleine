import { useCallback, useEffect, useRef, useState } from 'react'
import { listSessions } from '../api/sessions'
import type { SessionListAnswer, SessionRoot } from '../model/types'
import { backoff, LIST_MAX_MS, LIST_MS } from './follow'
import { useVisible } from './useVisible'

// 세션 목록: 화면이 보이는 동안 LIST_MS마다 조용히 다시 묻는다 (크기 · 때 · "쓰는 중"). 가려지면 쉬고 돌아오면 바로 한 번.
// 저절로 묻다 실패한 것은 알리지 않고 늦춰 다시 — 처음이거나 사람이 "새로 보기"를 눌렀을 때만 오류를 보인다

export interface SessionListState {
  roots: SessionRoot[] | null
  setup: Omit<SessionListAnswer, 'roots'> // 받은 사람의 판의 칸 (꺼짐 · 기록 폴더 없음 · 설정에서) — 이 저장소는 늘 빈 것
  error: string | null
  loading: boolean // 처음 · 사람이 누른 읽기
  now: number // "쓰는 중"을 가를 때
}

export function useSessionList() {
  const visible = useVisible()
  const [state, setState] = useState<SessionListState>({ roots: null, setup: {}, error: null, loading: true, now: Date.now() })
  const [nudge, setNudge] = useState(0)
  const inflight = useRef<ReturnType<typeof listSessions> | null>(null)
  const manual = useRef(true)

  useEffect(() => {
    if (!visible) return
    let alive = true
    let timer = 0
    let failures = 0
    const tick = async () => {
      const read = (inflight.current ??= listSessions().finally(() => {
        inflight.current = null
      }))
      try {
        const { roots, ...setup } = await read
        if (!alive) return
        failures = 0
        manual.current = false
        setState({ roots, setup, error: null, loading: false, now: Date.now() })
      } catch (e) {
        if (!alive) return
        failures++
        const tell = manual.current
        manual.current = false
        setState((s) => ({ ...s, error: tell ? String(e) : s.error, loading: false, now: Date.now() }))
      }
      timer = window.setTimeout(tick, backoff(LIST_MS, LIST_MAX_MS, failures))
    }
    void tick()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [visible, nudge])

  const reload = useCallback(() => {
    manual.current = true
    setState((s) => ({ ...s, error: null, loading: true }))
    setNudge((v) => v + 1)
  }, [])
  return { ...state, reload }
}
