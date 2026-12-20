// 바로가기 카드의 갈 곳 (docs/security/security-home-cards.md HC26 ~ HC31): 그릴 때마다 저장된 링크를 다시 읽어 판정한다.
// 파일에는 번호(link:40)만 있고 주소가 없다. 화면에는 판정이 돌려준 href와 갈 곳(호스트 · 앱 이름)만 준다
import { inArray } from 'drizzle-orm'
import { GRID_COLS, growBox, minOf, shapeOf, type HomeCard, type HomeGo, type HomePendingGo, type HomeView } from '../../../schemas/home-cards.ts'
import type { Exec } from './client.ts'
import { printOf } from './home-confirm.ts'
import { goOf, linkIdOf, type LinkRow } from './home-pure.ts'
import { links } from './tables/portal/links.ts'

export { goOf, type LinkRow }
export type ReadLinks = (ids: number[]) => Promise<LinkRow[]>

export const readLinksOf =
  (db: Exec): ReadLinks =>
  (ids) =>
    db.select({ id: links.id, url: links.url, origin: links.origin, deletedAt: links.deletedAt }).from(links).where(inArray(links.id, ids))

const none = (why: string): HomeGo => ({ kind: 'none', why })

// 링크 번호 → 갈 곳. 읽지 못하면 그 까닭 (홈은 그려진다)
export async function goesOf(ids: readonly number[], read: ReadLinks): Promise<(id: number) => HomeGo> {
  if (!ids.length) return () => goOf(undefined)
  try {
    const rows = new Map((await read([...new Set(ids)])).map((r) => [r.id, r]))
    return (id) => goOf(rows.get(id))
  } catch {
    return () => none('링크를 읽지 못했다')
  }
}

// 기다리는 새 갈 곳은 글로만 (G4) — 고리(href)를 뺀다
const wordOf = (go: HomeGo): HomePendingGo => (go.kind === 'web' || go.kind === 'app' ? { kind: go.kind, place: go.place, ...(go.received && { received: true as const }) } : go)

// 갈 곳의 지문: 호스트나 앱까지만 — 같은 호스트 안에서 길만 바뀌면 같은 곳이다 (HC44). 링크가 아니거나 열 수 없으면 없음
export const goPrintOf = (go: HomeGo): string | undefined => (go.kind === 'web' || go.kind === 'app' ? printOf([go.kind, go.place]) : undefined)

// confirmed = 카드 id → 확인할 때의 갈 곳의 지문 (MyHome.goPrints)
export async function withGoes(home: HomeView, read: ReadLinks, confirmed: ReadonlyMap<string, string> = new Map()): Promise<HomeView> {
  const targets = home.sections.flatMap((s) => [s, s.pending]).flatMap((s) => (s?.source.kind === 'shortcut' ? [linkIdOf(s.source.to)] : []))
  if (!targets.length) return home
  const go = await goesOf(targets.filter((id) => id !== null), read)
  const goTo = (to: string | undefined): HomeGo => {
    const id = linkIdOf(to)
    return id === null ? { kind: 'screen', to: to ?? '' } : go(id)
  }
  const layout = { ...home.layout }
  const sections = home.sections.map((s): HomeCard => {
    const pendingGo = s.pending?.source.kind === 'shortcut' ? { pendingGo: wordOf(goTo(s.pending.source.to)) } : {}
    if (s.source.kind !== 'shortcut') return { ...s, ...pendingGo }
    const to = goTo(s.source.to)
    const [was, now] = [confirmed.get(s.id), goPrintOf(to)]
    const moved = was !== undefined && now !== undefined && was !== now ? { check: { ...(s.check ?? { state: 'same' as const, changes: [], lines: [] }), goChanged: true as const } } : {}
    if (!('received' in to)) return { ...s, go: to, ...pendingGo, ...moved }
    // 받은 링크의 최소 칸은 여기서 정해 싣는다 — 화면은 min이 있으면 그것을 쓴다
    const min = minOf(shapeOf(s), true)
    if (Object.hasOwn(layout, s.id)) layout[s.id] = growBox(layout[s.id], min, home.cols ?? GRID_COLS)
    return { ...s, go: to, min, ...pendingGo, ...moved }
  })
  return { ...home, sections, ...(home.layout ? { layout } : {}) }
}
