import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import { LEAVE_EVENT } from '../lib/mock'
import { onlyFolds } from '../lib/place'

// 고치던 것을 말없이 잃지 않게 (docs/plan/plan-keyword-link-ui.md 받아들이는 조건 6). 화면에 하나 (라우터가 막는 것은 한 번에 하나):
// - 화면 안의 길(줄 · 앞뒤 · 접기 · 더하기): ask(할 일) — 고치던 것이 있으면 묻고, 없으면 바로
// - 주소가 바뀌는 길(?open= · 화면 · 페르소나 · 브라우저 앞뒤): 라우터가 막고 묻는다
// - 화면 밖의 단추(새로 보기): leaveFirst(할 일)
// - 탭 닫기 · 새로 고침 · 바깥으로 나가기: 브라우저가 묻는다 (beforeunload — 글은 브라우저 것)

// 갈무리 보기를 켤 때도 같은 사건으로 묻는다 (shared/lib/mock의 toggle) — 이름은 한 곳에서
const LEAVE = LEAVE_EVENT

// 고치던 것이 있는 화면이 떠 있으면 그 화면이 묻고, 없으면 바로 한다
export function leaveFirst(go: () => void) {
  if (window.dispatchEvent(new CustomEvent(LEAVE, { cancelable: true, detail: go }))) go()
}

export type Asked = { label: string; go: () => void; stay: () => void } // 묻는 중

export type LeaveGuard = {
  mark: (key: string, dirty: boolean) => void // 저장하지 않은 것이 있는 자리마다 (폼 · 붙이기 칸)
  ask: (go: () => void, label?: string) => void
  asked: Asked | null
}

export const DISCARD = '버리고 옮기기'

// onDiscard: 버리기로 했을 때 먼저 할 일 (같은 줄에 머무는 이동이어도 고치던 것이 걷히게)
export function useLeaveGuard(onDiscard: () => void): LeaveGuard {
  const dirty = useRef(new Set<string>())
  const [own, setOwn] = useState<{ label: string; go: () => void } | null>(null)
  // 띠를 펴고 접는 이동에서는 화면이 내려가지 않고 고치던 줄도 그대로다 → 묻지 않는다. 주소가 같아도 다른 이동은 묻는다
  const blocker = useBlocker(useCallback(({ currentLocation: a, nextLocation: b }) => dirty.current.size > 0 && !onlyFolds(a, b), []))
  const blocked = useRef(blocker)
  blocked.current = blocker

  const mark = useCallback((key: string, on: boolean) => {
    if (on) return void dirty.current.add(key)
    if (!dirty.current.delete(key) || dirty.current.size) return
    // 묻는 동안 저장이 끝났거나 취소했다 — 물을 것이 없다
    setOwn(null)
    if (blocked.current.state === 'blocked') blocked.current.reset()
  }, [])
  const ask = useCallback((go: () => void, label = DISCARD) => {
    if (dirty.current.size) setOwn({ label, go })
    else go()
  }, [])

  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current.size) e.preventDefault()
    }
    const onLeave = (e: Event) => {
      if (!dirty.current.size) return
      e.preventDefault()
      setOwn({ label: DISCARD, go: (e as CustomEvent<() => void>).detail })
    }
    window.addEventListener('beforeunload', onUnload)
    window.addEventListener(LEAVE, onLeave)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      window.removeEventListener(LEAVE, onLeave)
    }
  }, [])

  const discard = (go: () => void) => {
    dirty.current.clear()
    setOwn(null)
    onDiscard()
    go()
  }
  const asked: Asked | null =
    blocker.state === 'blocked'
      ? { label: DISCARD, go: () => discard(() => blocker.proceed()), stay: () => blocker.reset() }
      : own && { label: own.label, go: () => discard(own.go), stay: () => setOwn(null) }
  return { mark, ask, asked }
}
