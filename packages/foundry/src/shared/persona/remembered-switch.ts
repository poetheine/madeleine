import { useSyncExternalStore } from 'react'

// 이 브라우저에 기억하는 켬 · 끔 하나 (톱니 메뉴의 켜고 끄는 항목). 'on' · 'off'가 아닌 값과 값 없음은 처음 값으로 읽는다
export type SwitchArea = () => Pick<Storage, 'getItem' | 'setItem'>

export function rememberedSwitch(key: string, initial: boolean) {
  const local: SwitchArea = () => window.localStorage
  const listeners = new Set<() => void>()
  let now: boolean | null = null // 이 화면에서 쓰는 값 — 다른 탭에서 바꾼 것은 새로 열 때 따른다

  const read = (area: SwitchArea): boolean => {
    try {
      const value = area().getItem(key)
      return value === 'on' || (value !== 'off' && initial)
    } catch {
      return initial
    }
  }
  const keep = (area: SwitchArea, on: boolean) => {
    try {
      area().setItem(key, on ? 'on' : 'off')
    } catch {
      // 기억 못 해도 이 화면에서는 듣는다
    }
  }
  const isOn = () => (now ??= read(local))
  const subscribe = (cb: () => void) => {
    listeners.add(cb)
    return () => void listeners.delete(cb)
  }
  const set = (on: boolean) => {
    now = on
    keep(local, on)
    for (const cb of listeners) cb()
  }
  const useOn = () => useSyncExternalStore(subscribe, isOn)
  return { read, keep, isOn, set, useOn }
}
