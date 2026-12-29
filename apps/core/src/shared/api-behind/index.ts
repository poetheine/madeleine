// API가 화면보다 뒤처졌나 (이슈 #251, docs/spec/spec-api-behind.md). 서버가 /api의 답마다 머리 하나로 말한다 (apps/core-api/src/api-behind.ts):
// '0' = 같거나 모른다 · 그 밖 = 다르다(또 달라지면 바뀌는 무작위 글자). 머리가 없는 답(화면 서버가 API에 닿지 못함 · 옛 API)은 아무것도 바꾸지 않는다.
// 뜨기 전에는 요청을 더하지 않는다. 떠 있는 동안만 늘 부르던 길 하나를 다시 묻는다 — 다시 켠 것을 새로고침 없이 알게
import { browserKey } from '@madeleine/browser-keys'
import { useEffect, useSyncExternalStore } from 'react'

export const BEHIND_HEADER = 'x-madeleine-behind' // 서버와 같은 이름
export const LATER_STORE = browserKey('api-behind.later')
export const ASK_PATH = '/api/portal/personas'
export const ASK_MS = 5000

let behind = '0'
let later: string | null = null // `나중에`를 누른 일. 처음 읽을 때 저장소에서
let read = false
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((f) => f())

const laterNow = () => {
  if (!read) {
    read = true
    try {
      later = window.localStorage.getItem(LATER_STORE)
    } catch {
      // 저장소를 못 쓰면 이 화면에서만 기억한다
    }
  }
  return later
}

export function heardBehind(value: string | null) {
  if (value === null || value === behind) return
  behind = value
  tell()
}

// 앱의 맨 처음에 한 번 (main.tsx, 열쇠를 건 뒤): 이 창의 답에서 머리를 읽는다. 답은 그대로 넘긴다
export function listenAnswers(win: { fetch: typeof fetch } = window) {
  const real = win.fetch
  win.fetch = async (...args) => {
    const answer = await real(...args)
    heardBehind(answer.headers.get(BEHIND_HEADER))
    return answer
  }
}

export function putOff() {
  read = true
  later = behind
  try {
    window.localStorage.setItem(LATER_STORE, behind)
  } catch {
    // 이 화면에서는 듣는다
  }
  tell()
}

const onStorage = (e: StorageEvent) => {
  if (e.key !== LATER_STORE) return
  later = e.newValue // 다른 탭에서 눌렀다
  tell()
}
const subscribe = (f: () => void) => {
  if (!listeners.size) window.addEventListener('storage', onStorage)
  listeners.add(f)
  return () => {
    listeners.delete(f)
    if (!listeners.size) window.removeEventListener('storage', onStorage)
  }
}
const showing = () => behind !== '0' && behind !== laterNow()

export function useApiBehind(): boolean {
  const on = useSyncExternalStore(subscribe, showing)
  useEffect(() => {
    if (!on) return
    let asking = false
    const ask = () => {
      if (asking || document.hidden) return
      asking = true
      void window
        .fetch(ASK_PATH, { headers: { Accept: 'application/json' }, cache: 'no-store' })
        .catch(() => undefined) // 꺼져 있는 동안 — 다음에 다시 묻는다
        .finally(() => (asking = false))
    }
    const timer = setInterval(ask, ASK_MS)
    document.addEventListener('visibilitychange', ask)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [on])
  return on
}
