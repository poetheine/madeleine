import { browserKey } from '@madeleine/browser-keys'
import type { SideMemory } from '@madeleine/shell'

// 손잡이(셸의 SideResize)로 바꾼 크기를 기억하는 곳 (#111): 이 브라우저의 localStorage에 종류마다 값 하나.
// 부품 밖에서 한 번만 짓는다 — 손잡이는 이것이 바뀌면 값을 다시 읽는다. 저장소를 막은 브라우저는 이 탭에서만
export function sizeMemory(name: string): SideMemory {
  const key = browserKey(name)
  return {
    read: () => {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    },
    keep: (raw) => {
      try {
        if (raw === null) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, raw)
      } catch {
        // 이 탭에서만
      }
    },
  }
}
