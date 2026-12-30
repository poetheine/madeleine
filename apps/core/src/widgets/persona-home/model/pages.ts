import { pageIdOf } from '@madeleine/db/home'
import type { HomeCard, HomeGo } from '@schemas/home-cards'

// 자유 페이지로 가는 바로가기 (docs/security/security-free-pages.md FP20): 카드에는 id만 있다. 이름과 "있는가"는 그릴 때 목록에서 본다.
// 여기서 얹은 이름은 그리는 데만 쓴다 — 저장할 때 보내는 것은 날것이다

// 목록을 주는 것은 그 기능의 묶음이다 (app/parts/free-pages.tsx). 그 묶음이 없는 판은 off
export type PageList = { status: 'off' | 'loading' | 'error' | 'ready'; list: readonly { id: string; owner: string; label: string }[]; reload: () => void }
const OFF: PageList = { status: 'off', list: [], reload: () => undefined }
export const noPages = (_follow: boolean): PageList => OFF

export const PAGE_TITLE = '페이지' // 화면이 놓는 카드의 이름. 이대로면 지금의 페이지 이름을 보이고, 손으로 바꾼 이름은 그대로 보인다
const NO_GO: Record<Exclude<PageList['status'], 'ready'>, string> = { off: '이 판에는 자유 페이지가 없다', loading: '페이지를 읽는 중', error: '페이지의 목록을 읽지 못했다' }

const pageAt = (to: string | undefined, owner: string, pages: PageList) => pages.list.find((p) => p.id === pageIdOf(to) && p.owner === owner)
// 페이지가 아니면 null. 치운 것 · 없는 것 · 다른 페르소나의 것은 같은 말이다
export function pageGo(to: string | undefined, owner: string, pages: PageList): HomeGo | null {
  if (pageIdOf(to) === null) return null
  if (pages.status !== 'ready') return { kind: 'none', why: NO_GO[pages.status] }
  return pageAt(to, owner, pages) ? { kind: 'screen', to: to! } : { kind: 'none', why: '없는 페이지다 — 치웠거나 이 페르소나의 것이 아니다' }
}
export const pageLabel = (to: string | undefined, owner: string, pages: PageList) => pageAt(to, owner, pages)?.label

export function withPage(c: HomeCard, owner: string, pages: PageList): HomeCard {
  const go = pageGo(c.source.to, owner, pages)
  const next = c.pendingGo && pageGo(c.pending?.source.to, owner, pages)
  if (!go && !next) return c
  const label = c.title === PAGE_TITLE ? pageLabel(c.source.to, owner, pages) : undefined
  return { ...c, ...(go && { go }), ...(label !== undefined && { title: label }), ...(next && next.kind !== 'web' && next.kind !== 'app' && { pendingGo: next }) }
}
