import { CARD_ID_RE, GRID_COLS, MEMO_ID, regridBox, type HiddenCard, type HomeCard, type HomeView } from '@schemas/home-cards'
import type { HomeSection } from '@schemas/page-schema'
import { isRaw, type RawCard } from './decl'
import { arrange, same, sameBox, type Box, type Grid } from './grid'

// 고치는 한 판 — 순수 함수. 시작(Start)은 읽은 것 그대로 두고, 사용자가 손댄 것(Work)만 따로 쌓는다.
// 끝낼 때 손댄 카드만 동작으로 바꿔 한 번에 보낸다 (security-home-cards.md 10-3: 모두 다시 보내면 보지 않은 카드까지 확인된다)
export type HomeRead = {
  seen: string
  writable: boolean
  why?: string
  removeOnly?: true
  ids: string[] // 어디에든 쓰인 id — 새 카드가 피할 것
  cards: unknown[]
  hidden: unknown[]
  layout: Record<string, unknown>
  base: HomeSection[] // 저장소의 기본 카드
}
export type Start = { read: HomeRead; shown: Record<string, HomeCard>; hidden: Record<string, HiddenCard>; waitingHidden: string[]; grid: Grid; cols: number } // cols = grid와 read.layout의 수가 어느 격자의 것인가
export type Edited = { raw: RawCard; card: HomeCard }
export type Work = {
  grid: Grid // 홈에 선 카드는 이것이 말한다
  edited: Record<string, Edited> // 새 카드와 고친 카드
  removed: string[] // 파일에서 뺄 내 카드. 기본과 같은 id면 기본으로 돌아간다
  hide: string[]
  show: string[]
}

export function begin(view: HomeView, sections: HomeCard[], read: HomeRead, maxRows?: (c: HomeCard) => number | undefined, memo = true): Start {
  const cols = view.cols ?? GRID_COLS
  return { read, cols, shown: Object.fromEntries(sections.map((s) => [s.id, s])), hidden: Object.fromEntries((view.hiddenCards ?? []).map((h) => [h.id, h])), waitingHidden: (view.hiddenCards ?? []).filter((h) => h.waiting).map((h) => h.id), grid: arrange(sections, view.layout, maxRows, cols, memo) }
}
export const untouched = (s: Start): Work => ({ grid: s.grid, edited: {}, removed: [], hide: [], show: [] })

const rawsOf = (s: Start) => s.read.cards.filter(isRaw)
export const rawIn = (s: Start, id: string): RawCard | undefined => rawsOf(s).find((c) => c.id === id)
const baseIn = (s: Start, id: string) => s.read.base.find((b) => b.id === id)
export const inBase = (s: Start, id: string) => !!baseIn(s, id)

// 고치기의 바탕: 손대던 것 → 파일의 날것 → 기본 카드. 화면의 카드에는 서버가 채운 칸이 섞여 있어 쓰지 않는다 (HC6)
export function rawFor(s: Start, w: Work, id: string): RawCard | undefined {
  if (w.edited[id]) return w.edited[id].raw
  const raw = w.removed.includes(id) ? undefined : rawIn(s, id)
  return raw ?? (baseIn(s, id) as unknown as RawCard | undefined)
}
// 그릴 카드. toCard = 날것을 그릴 카드로 (감췄던 내 카드)
export function cardIn(s: Start, w: Work, id: string, toCard: (raw: RawCard) => HomeCard): HomeCard | undefined {
  if (w.edited[id]) return w.edited[id].card
  if (w.removed.includes(id)) return baseIn(s, id)
  if (s.shown[id]) return s.shown[id]
  const raw = rawIn(s, id)
  if (!raw) return baseIn(s, id)
  // 감춰 둔 내 카드: 틀렸거나 감춘 사이 넓어진 것은 자료를 읽지 않고 까닭만 (V3). 이름은 서버가 다듬은 것
  const info = s.hidden[id]
  const held = (over: Partial<HomeCard>): HomeCard => ({ id, title: info?.title ?? id, weight: 'normal', source: { kind: 'file', ref: '내 카드 파일' }, empty: '', mine: true, ...over })
  if (!info || info.broken) return held({ problems: ['글이 틀려 화면에서 그리지 못한다 — 파일에서 고친다'] })
  if (info.check) return held({ empty: '감춘 사이 화면 밖에서 바뀌어 확인을 기다린다. 끝내면 앞의 모습이 보인다', check: info.check, pending: toCard(raw) })
  return toCard(raw)
}
export const hiddenTitle = (s: Start, w: Work, id: string, toCard: (raw: RawCard) => HomeCard) => (w.edited[id] ? undefined : s.hidden[id]?.title) ?? cardIn(s, w, id, toCard)?.title ?? id

// 감춘 카드: 시작할 때 감춰져 있던 것과 이번에 감춘 것. 화면 밖에서 풀려 기다리는 것은 "확인할 카드"가 맡는다
export const hiddenIn = (s: Start, w: Work): string[] => {
  const was = s.read.hidden.filter((id): id is string => typeof id === 'string' && (!!rawIn(s, id) || inBase(s, id)))
  return [...new Set([...was, ...w.hide])].filter((id) => !w.grid[id] && !w.removed.includes(id) && !s.waitingHidden.includes(id))
}

const drop = <T,>(o: Record<string, T>, id: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id))
// 같은 글인가 — 칸의 차례는 보지 않는다
const canonical = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
export const sameRaw = (a: unknown, b: unknown) => canonical(a) === canonical(b)
const origin = (s: Start, id: string): unknown => rawIn(s, id) ?? baseIn(s, id)
// 처음 글로 돌아온 카드는 손댄 것이 아니다 — 보내면 보지 않은 확인이 되고, 기본 카드는 내 카드로 굳는다
export function withEdited(s: Start, w: Work, e: Edited, grid: Grid): Work {
  const { id } = e.raw
  const back = sameRaw(e.raw, origin(s, id))
  return { ...w, grid, edited: back ? drop(w.edited, id) : { ...w.edited, [id]: e }, removed: w.removed.filter((x) => x !== id) }
}
// 지우기: 파일에 있던 것만 동작으로 남는다. 카드가 없어지면 다시 놓기(show)도 없던 일이다 — 남기면 서버가 없는 카드라고 저장을 통째로 거절한다
export const withRemoved = (s: Start, w: Work, id: string, grid: Grid): Work => ({ ...w, grid, edited: drop(w.edited, id), removed: rawIn(s, id) ? [...w.removed.filter((x) => x !== id), id] : w.removed, hide: w.hide.filter((x) => x !== id), show: inBase(s, id) ? w.show : w.show.filter((x) => x !== id) })
export const withHidden = (w: Work, id: string, grid: Grid): Work => ({ ...w, grid, ...(w.show.includes(id) ? { show: w.show.filter((x) => x !== id) } : { hide: [...w.hide, id] }) })
export const withShown = (w: Work, id: string, grid: Grid): Work => ({ ...w, grid, ...(w.hide.includes(id) ? { hide: w.hide.filter((x) => x !== id) } : { show: [...w.show, id] }) })

// ── 끝내기: 손댄 것 → 동작의 목록 ──
export type Op = { op: 'card-add' | 'card-save'; card: RawCard } | { op: 'card-remove' | 'hide' | 'show'; id: string } | { op: 'layout'; boxes: Record<string, Box> }
export function opsOf(s: Start, w: Work): Op[] {
  const ops: Op[] = [
    ...w.removed.map((id): Op => ({ op: 'card-remove', id })),
    ...Object.values(w.edited).map(({ raw }): Op => ({ op: rawIn(s, raw.id) || inBase(s, raw.id) ? 'card-save' : 'card-add', card: raw })),
    ...w.hide.map((id): Op => ({ op: 'hide', id })),
    ...w.show.map((id): Op => ({ op: 'show', id })),
  ]
  if (same(s.grid, w.grid)) return ops
  // 배치를 바꿨으면 본 그대로 남게 모두 적는다 (파일과 이미 같은 것은 빼고). 틀린 카드는 꼴을 몰라 까닭만 보이는 크기로 서 있으므로, 이미 적힌 자리가 있으면 손댔을 때만
  const boxes = Object.entries(w.grid).filter(([id, box]) => {
    if (id !== MEMO_ID && !(rawIn(s, id) || inBase(s, id) || w.edited[id])) return false // 이름표가 틀려 저장할 수 없는 카드
    if (s.shown[id]?.problems && Object.hasOwn(s.read.layout, id) && sameBox(box, s.grid[id])) return false
    return CARD_ID_RE.test(id) && !sameBox(box, s.read.layout[id] as Box | undefined)
  })
  return boxes.length ? [...ops, { op: 'layout', boxes: Object.fromEntries(boxes) }] : ops
}

// ── 그사이 파일이 바뀌었을 때: 새로 읽은 것 위에 손댄 것을 다시 얹는다 ──
// 파일의 격자가 바뀌었으면 손댄 배치를 새 격자의 수로 옮긴다
const regrid = <B,>(g: Record<string, B>, from: number, to: number): Record<string, B> => (from === to ? g : Object.fromEntries(Object.entries(g).map(([id, b]) => [id, Array.isArray(b) ? (regridBox(b as unknown as [number, number, number, number], from, to) as B) : b])))
export function rebase(old: Start, w: Work, next: Start, toCard: (raw: RawCard) => HomeCard, maxRows?: (c: HomeCard) => number | undefined): Work {
  const has = (id: string) => !!rawIn(next, id) || inBase(next, id)
  const hiddenNow = new Set(next.read.hidden)
  const work: Work = {
    grid: next.grid,
    edited: Object.fromEntries(Object.entries(w.edited).filter(([id, e]) => !sameRaw(e.raw, origin(next, id)))), // 파일이 이미 내 것과 같아졌으면 뺀다 (저장은 됐는데 답이 끊긴 때)
    removed: w.removed.filter((id) => rawIn(next, id)),
    hide: w.hide.filter((id) => (has(id) || w.edited[id]) && !hiddenNow.has(id)),
    show: w.show.filter((id) => has(id) && hiddenNow.has(id)),
  }
  const off = new Set([...work.hide, ...work.removed.filter((id) => !inBase(next, id))])
  // 고친 카드가 그사이 감춰졌으면 감춘 채로 둔다
  const ids = [...new Set([...Object.keys(next.shown), ...work.show, ...Object.keys(w.edited).filter((id) => !hiddenNow.has(id) && !next.waitingHidden.includes(id))])].filter((id) => !off.has(id))
  const cards = ids.flatMap((id) => cardIn(next, work, id, toCard) ?? [])
  // 배치를 손댔으면 내 배치가 이기고, 안 댔으면 새로 읽은 배치 그대로
  const boxes = same(old.grid, w.grid) ? next.grid : { ...Object.fromEntries(Object.entries(next.grid).filter(([id]) => Object.hasOwn(next.read.layout, id))), ...regrid(w.grid, old.cols, next.cols) }
  return { ...work, grid: arrange(cards, boxes, maxRows, next.cols, Object.hasOwn(next.grid, MEMO_ID)) }
}
// 나도 손대고 파일에서도 바뀐 것 — 끝내면 내 것이 남는다고 알린다
export type Clash = { what: '고친' | '지운' | '감춘'; id: string } | { what: '배치' }
export function clashes(old: Start, w: Work, next: Start): Clash[] {
  const moved = (id: string) => !sameRaw(rawIn(old, id), rawIn(next, id))
  const places = (s: Start) => regrid(Object.fromEntries(Object.keys(w.grid).map((id) => [id, s.read.layout[id]])), s.cols, next.cols)
  return [
    ...Object.entries(w.edited).flatMap(([id, e]): Clash[] => (moved(id) && !sameRaw(e.raw, rawIn(next, id)) ? [{ what: '고친', id }] : [])),
    ...w.removed.flatMap((id): Clash[] => (moved(id) && rawIn(next, id) ? [{ what: '지운', id }] : [])),
    ...w.hide.flatMap((id): Clash[] => (moved(id) && !w.edited[id] && rawIn(next, id) ? [{ what: '감춘', id }] : [])),
    ...(!same(old.grid, w.grid) && !sameRaw(places(old), places(next)) && !sameRaw(regrid(w.grid, old.cols, next.cols), places(next)) ? [{ what: '배치' } as const] : []),
  ]
}
