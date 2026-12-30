import { browserKey } from '@madeleine/browser-keys'
import type { SideMemory } from '@madeleine/shell'
import type { ComponentType } from 'react'
import { matchPath } from 'react-router'
import { SLOT, type SideLinkTo } from '@madeleine/foundry/part'
import { resolveActivity } from '@madeleine/foundry/persona'
import { ASSEMBLY, pathsOf } from './assembly'
import { EDITION, type Edition } from './edition'

// 옆 패널을 올리지 않는 화면 — 본문이 그 자리까지 쓴다. 선언의 noSide를 읽는다. 어느 페르소나에서도 같은 화면들이라 앞머리(base)를 채워 가른다
const WITHOUT_SIDE = ASSEMBLY.screens.flatMap((s) => (s.noSide === true ? pathsOf(s) : (s.noSide ?? [])))

export const hasSidePanel = (base: string, pathname: string) => !WITHOUT_SIDE.some((path) => matchPath({ path: path.replace(SLOT, base), caseSensitive: true }, pathname))

// ── 화면이 주는 옆 패널의 몸 (#201) ── 선언의 side를 읽는다. 키워드 · 링크처럼 어느 페르소나에서도 같은 화면은 몸도 같아야 한다 —
// 페르소나의 몸(SideBody)은 그 페르소나의 화면들 것이라, 이 화면에 있는 동안은 화면의 묶음이 먼저다. 머리 · 폭은 페르소나의 것 그대로 (App.tsx)
export type SideGroupTo = { label: string; items: SideLinkTo[] }
const OWN_SIDE = ASSEMBLY.screens.flatMap((s) => (s.side ? pathsOf(s).map((path) => ({ path, groups: s.side! })) : []))
// 누르면 되는 주소 — 이 판에 선 화면의 주소 (넘기기 규칙은 빼고)
const OPENS = ASSEMBLY.screens.filter((s) => !s.hop).flatMap(pathsOf)
const matches = (path: string, base: string, pathname: string) => matchPath({ path: path.replace(SLOT, base), caseSensitive: true }, pathname) !== null

// 페르소나의 앞머리(base) · 지금 깊이 2의 주소(home) · 지금 주소 → 화면의 묶음(고리는 그 페르소나의 앞머리로). 그 화면이 아니면 null = 페르소나의 몸.
// 되는 것만 내놓는 판(edition.onlyWorking)에서는 감춘 주소와 이 판에 선 화면이 없는 고리를 뺀다 (personas/only-working.ts와 같은 기준: 누르면 되는가). 남는 것이 없으면 페르소나의 몸
export function screenSideOf(base: string, home: string, pathname: string, edition: Pick<Edition, 'onlyWorking' | 'hide'> = EDITION, own = OWN_SIDE, opens = OPENS): SideGroupTo[] | null {
  const hit = own.find((o) => matches(o.path, base, pathname))
  if (!hit) return null
  const works = (to: string) => !edition.onlyWorking || (!edition.hide.includes(to) && opens.some((path) => matches(path, base, to)))
  const groups = hit.groups
    .map((g) => ({ label: g.label, items: g.items.map((i) => ({ label: i.label, to: resolveActivity(i.path, home, base) })).filter((i) => works(i.to)) }))
    .filter((g) => g.items.length > 0)
  return groups.length ? groups : null
}

// ── 자료로 그리는 몸 (#252) ── 선언의 SideBody를 읽는다. 지금 주소에서만 고른다 (ST6): 주소가 바뀐 바로 그 그림부터 앞 화면의 몸이 없다. 그 화면이 아니면 null
type Bodied = { path: string; Body: ComponentType<{ pathname: string }> }
const OWN_BODY: Bodied[] = ASSEMBLY.screens.flatMap((s) => (s.SideBody ? pathsOf(s).map((path) => ({ path, Body: s.SideBody! })) : []))
export const screenBodyOf = (base: string, pathname: string, own: readonly Bodied[] = OWN_BODY) => own.find((o) => matches(o.path, base, pathname))?.Body ?? null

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
