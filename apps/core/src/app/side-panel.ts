import { browserKey } from '@madeleine/browser-keys'
import type { SideMemory } from '@madeleine/shell'
import { matchPath } from 'react-router'
import { SLOT } from '@madeleine/foundry/part'
import { ASSEMBLY, pathsOf } from './assembly'

// 옆 패널을 올리지 않는 화면 — 본문이 그 자리까지 쓴다. 선언의 noSide를 읽는다. 어느 페르소나에서도 같은 화면들이라 앞머리(base)를 채워 가른다
const WITHOUT_SIDE = ASSEMBLY.screens.flatMap((s) => (s.noSide === true ? pathsOf(s) : (s.noSide ?? [])))

export const hasSidePanel = (base: string, pathname: string) => !WITHOUT_SIDE.some((path) => matchPath({ path: path.replace(SLOT, base), caseSensitive: true }, pathname))

// 옆 패널 폭을 기억하는 곳 (#198): 이 브라우저의 localStorage, 옆 패널의 주인마다 값 하나 — 페르소나마다(이 앱), 문서 사이트는 'docs'
// (페이지마다가 아니라 옆 패널에 무엇이 들었나마다). 같은 목록을 보는 동안 폭은 그대로다.
// 처음 쓰는 주인은 옛 열쇠(모두가 함께 쓰던 값 하나)를 이어받는다. 두 번 눌러 되돌리면 그 주인만 처음 폭 — 빈 글을 적어 옛 값으로 돌아가지 않게.
// 셸은 저장소를 모르므로 읽고 적는 것을 여기서 준다 (Drawer의 MEMO_TAB과 같은 약속). 저장소를 막은 브라우저는 처음 폭
export const SIDE_WIDTH_SHARED = browserKey('side-panel.width') // 옛 열쇠: 읽기만
export const sideWidthKey = (owner: string) => browserKey(`side-panel.width.${owner}`)
const memories = new Map<string, SideMemory>() // 주인마다 같은 것을 돌려준다 — 손잡이는 이것이 바뀌면 그 주인의 값을 다시 읽는다

export function sideWidthOf(owner: string): SideMemory {
  const known = memories.get(owner)
  if (known) return known
  const key = sideWidthKey(owner)
  const memory: SideMemory = {
    read: () => {
      try {
        return window.localStorage.getItem(key) ?? window.localStorage.getItem(SIDE_WIDTH_SHARED)
      } catch {
        return null
      }
    },
    keep: (raw) => {
      try {
        window.localStorage.setItem(key, raw ?? '')
      } catch {
        // 이 탭에서만
      }
    },
  }
  memories.set(owner, memory)
  return memory
}
