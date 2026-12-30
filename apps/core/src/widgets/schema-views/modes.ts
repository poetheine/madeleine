import { browserKey } from '@madeleine/browser-keys'
import type { ListMode, PageSchema } from '@schemas/page-schema'
import { leaveFirst } from '@madeleine/foundry/ui'
import { usePlaceKey } from '@madeleine/foundry/lib'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'

// 페이지의 보기 (이슈 #254, docs/plan/plan-view-switch.md 3 · 4절): 같은 목록을 다른 모습으로. 가진 보기는 페이지 스키마의 modes가 말한다.
// 여는 차례: 주소의 ?view= → 이 브라우저에서 마지막에 고른 것 → 첫째. 주소로 연 것은 고른 것이 아니라 기억하지 않는다.
// 이력을 늘리지 않는다 — 주소를 갈아 적기만 한다. 라우터를 거치지 않는 까닭은 레이블 거르기와 같다 (expand/labelFilter.ts)

type Area = () => Pick<Storage, 'getItem' | 'setItem'>
const local: Area = () => window.localStorage
const NONE: readonly ListMode[] = []

// 저장소에는 보기의 이름 하나만. 열쇠는 페이지의 id — 찾는 말도 상황의 이름도 들지 않는다
export const modeKey = (pageId: string) => browserKey(`view.${pageId}`)

export function readMode(area: Area, pageId: string): string | null {
  try {
    return area().getItem(modeKey(pageId))
  } catch {
    return null // 막혔으면 처음 보기
  }
}
export function keepMode(area: Area, pageId: string, mode: ListMode) {
  try {
    area().setItem(modeKey(pageId), mode)
  } catch {
    // 기억 못 해도 화면은 그대로
  }
}

// 모르는 이름 · 이 페이지에 없는 보기는 없는 것으로 친다. 보기를 적지 않은 페이지는 undefined
export const modeToOpen = (modes: readonly ListMode[], asked: string | null, kept: string | null): ListMode | undefined =>
  modes.find((m) => m === asked) ?? modes.find((m) => m === kept) ?? modes[0]

// 다른 값(?labels= · ?open=)은 그대로 두고 보기만 갈아 적은 주소
export function withMode(href: string, mode: ListMode): string {
  const url = new URL(href)
  url.searchParams.set('view', mode)
  return `${url.pathname}${url.search.replace(/%2C/gi, ',')}${url.hash}`
}
function writeMode(mode: ListMode) {
  const next = withMode(window.location.href, mode)
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, '', next)
}

export type PageModes = { modes: readonly ListMode[]; mode: ListMode | undefined; pick: (mode: ListMode, button: HTMLElement) => void }

export function useViewMode(page: Pick<PageSchema, 'id' | 'modes'> | undefined): PageModes {
  const at = useLocation()
  const modes = page?.modes ?? NONE
  const key = `${usePlaceKey()} ${page?.id ?? ''} ${modes.join()}`
  const open = () => (page && modes.length ? modeToOpen(modes, new URLSearchParams(window.location.search).get('view'), readMode(local, page.id)) : undefined)
  const [got, setGot] = useState(() => ({ key, mode: open() }))
  const now = got.key === key ? got : { key, mode: open() } // 주소나 페이지가 바뀌었다
  if (now !== got) setGot(now)
  const { mode } = now

  // 이 칸의 주소에 늘 지금 보기가 적혀 있다 → 앞뒤 단추로 돌아오면 떠날 때의 보기다 (그 사이 다른 칸에서 고른 것을 따라가지 않는다)
  useEffect(() => {
    if (mode && window.location.pathname === at.pathname) writeMode(mode)
  }, [mode, at.key, at.pathname])

  // 이 길에서는 라우터의 막이가 서지 않는다 → 고치던 것이 있으면 먼저 묻는다. 초점은 누른 단추에 (묻는 줄이 가져갔어도)
  const pick = (to: ListMode, button: HTMLElement) => {
    const go = () => {
      if (page) keepMode(local, page.id, to)
      setGot({ key, mode: to })
      button.focus({ preventScroll: true })
    }
    if (to === mode) go()
    else leaveFirst(go)
  }
  return { modes, mode, pick }
}
