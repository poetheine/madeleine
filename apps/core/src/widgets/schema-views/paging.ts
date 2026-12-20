// 쪽 나누기의 셈 (docs/plan/plan-keyword-link-ui.md 6절, 걸음 1). 순수 함수 — 찾기 · 차례 뒤의 결과 배열만 받고, 쪽은 맨 끝에 자른다
import { browserKey } from '@madeleine/browser-keys'

export const PAGE_SIZES = [30, 50, 100] as const

export type Page<T> = { items: T[]; page: number; pages: number; from: number; to: number; total: number } // from · to: 1부터, 비면 0

// 쪽 번호가 끝을 넘으면 (줄을 지워 쪽이 비면) 마지막 쪽으로
export function pageOf<T>(all: T[], page: number, size: number): Page<T> {
  const pages = Math.max(1, Math.ceil(all.length / size))
  const p = Math.min(Math.max(1, page), pages)
  const start = (p - 1) * size
  const items = all.slice(start, start + size)
  return { items, page: p, pages, from: items.length ? start + 1 : 0, to: start + items.length, total: all.length }
}

// 그 줄이 있는 쪽. 없으면 null
export function pageHolding(ids: number[], id: number, size: number): number | null {
  const i = ids.indexOf(id)
  return i < 0 ? null : Math.floor(i / size) + 1
}

// 크기를 바꿀 때 갈 쪽: 펼친 줄이 남게, 없으면 (목록 밖이면) 지금 보던 첫 줄이 남게
export function pageAfterResize(ids: number[], shown: Page<unknown>, openId: number | null, size: number): number {
  const open = openId === null ? null : pageHolding(ids, openId, size)
  return open ?? Math.floor(Math.max(0, shown.from - 1) / size) + 1
}

// 쪽 단추: 처음 · 끝 · 지금의 앞뒤 하나. 0 = 사이가 빔 (하나만 비면 그 쪽을 그대로)
export function pageButtons(page: number, pages: number): number[] {
  const keep = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  return keep.flatMap((n, i) => {
    const gap = i > 0 ? n - keep[i - 1] - 1 : 0
    return gap === 0 ? [n] : [gap === 1 ? n - 1 : 0, n]
  })
}

// 다시 읽은 줄을 보던 차례로: 저장해서 고친 때가 바뀌어도 줄이 자리를 옮기지 않는다 (차례는 다음에 열 때). 새 줄은 맨 앞
export function keepOrder<T extends { id: number }>(before: T[], now: T[]): T[] {
  const at = new Map(before.map((r, i) => [r.id, i]))
  return [...now].sort((a, b) => (at.get(a.id) ?? -1) - (at.get(b.id) ?? -1))
}

// ── 컨베이어 목록 (docs/plan/plan-conveyor-list.md 11-1절 정한 것, 걸음 1 키워드). 시안 plan/conveyor-list/model/conveyor.ts에서 고른 답만 끌어올림
// 고른 줄이 늘 목록 칸 맨 위: 한 쪽을 [맨 위 줄 … 쪽 끝] + 띠 + [쪽 처음 … 맨 위 줄 앞]으로 돌려 그린다. 쪽 끝에서 ↓는 다음 쪽 (정한 것 2), 움직임 없음 (정한 것 6)

// ahead = 맨 위 줄부터 쪽 끝까지 · passed = 쪽의 처음부터 맨 위 줄 앞까지 (띠 아래로 돌아 들어간 지나온 줄). inPage 0인 줄이 "쪽의 처음"
export type ConveyorRow<T> = { item: T; inPage: number }
export type Conveyor<T> = { ahead: ConveyorRow<T>[]; passed: ConveyorRow<T>[] }

// 맨 위에 둘 줄(쪽 안 몇째, 0부터)이 끝을 넘으면 안으로 당긴다
export function rotate<T>(items: T[], top: number): Conveyor<T> {
  const s = Math.min(Math.max(0, top), Math.max(0, items.length - 1))
  const rows = items.map((item, inPage) => ({ item, inPage }))
  return { ahead: rows.slice(s), passed: rows.slice(0, s) }
}

// 누르기 (정한 것 5): 줄을 누르면 그 자리에서 고르고 맨 위 줄은 그대로 — 누르기 전의 맨 위 줄을 붙들어 둔다 (이미 붙들었으면 그것).
// 다음 키에서 붙든 것을 놓으면 (null) 고른 줄이 맨 위로 굴러 온다
export const holdOnClick = (held: string | null, top: string | undefined): string | null => held ?? top ?? null
// 맨 위에 둘 줄 (쪽 안 몇째): 붙든 줄이 이 쪽에 있으면 그 줄, 아니면 고른 줄
export function topOf(keys: string[], active: number, held: string | null): number {
  const i = held === null ? -1 : keys.indexOf(held)
  return i >= 0 ? i : active
}

export type MoveKey = 'down' | 'up' | 'pageDown' | 'pageUp' | 'home' | 'end'
// 키 하나가 갈 곳: 몇 쪽의 몇째 (쪽 안 0부터, last = 그 쪽의 마지막 줄). 쪽 줄 수는 쪽마다 다를 수 있어 (1쪽의 새 줄) 지금 쪽의 수만 받는다
export type Step = { page: number; index: number | 'last' }

// 쪽 끝에서 ↓ → 다음 쪽 첫 줄, 쪽 처음에서 ↑ → 앞 쪽 마지막 줄, 마지막 쪽 끝 · 1쪽 처음에서는 그대로 (기획안 6절)
export function move(key: MoveKey, index: number, count: number, page: number, pages: number): Step {
  const i = Math.min(Math.max(0, index), Math.max(0, count - 1))
  const stay = { page, index: i }
  switch (key) {
    case 'down':
      return i < count - 1 ? { page, index: i + 1 } : page < pages ? { page: page + 1, index: 0 } : stay
    case 'up':
      return i > 0 ? { page, index: i - 1 } : page > 1 ? { page: page - 1, index: 'last' } : stay
    case 'pageDown':
      return page < pages ? { page: page + 1, index: 0 } : stay
    case 'pageUp':
      return page > 1 ? { page: page - 1, index: 0 } : stay
    case 'home':
      return { page, index: 0 }
    case 'end':
      return { page, index: Math.max(0, count - 1) }
  }
}

// 쪽 끝 띠의 글: 쪽 끝에서 ↓가 무엇을 하는지 미리 말한다 (화면 읽기는 건너뜀 — 같은 말을 알림 글이)
export function bandText(page: Page<unknown>, passed: number): string {
  const next = page.page >= page.pages ? '↓ 마지막 쪽 — 더 없음' : `↓ 다음은 ${page.page + 1}쪽 ${page.to + 1}번부터`
  return `${page.page}쪽 끝 · ${next}${passed ? ` · 아래는 지나온 줄 ${passed}개` : ''}`
}

// 고를 때마다 읽어 줄 글: 줄 이름 — 쪽 안 자리, 쪽 (넘어갔으면 그 말). 전체 자리 (걸러진 전체에서)
export function pickText(name: string, inPage: number, pageCount: number, page: number, turned: boolean, at: number, total: number): string {
  return `${name} — ${inPage + 1} / ${pageCount}, ${page}쪽${turned ? '으로 넘어감' : ''}. 전체 ${at + 1} / ${total}`
}

// 한 쪽의 크기를 이 브라우저에 — 게시판(표)마다, 값은 수 하나. 찾는 말 · 줄 · 쪽 번호는 담지 않는다. 저장소를 못 쓰면 처음 값
type Area = () => Pick<Storage, 'getItem' | 'setItem'>
export const pageSizeKey = (table: string) => browserKey(`page-size.${table}`)

export function readPageSize(area: Area, table: string): number {
  try {
    const n = Number(area().getItem(pageSizeKey(table)))
    if ((PAGE_SIZES as readonly number[]).includes(n)) return n
  } catch {
    // 막혔으면 처음 값
  }
  return PAGE_SIZES[0]
}

export function keepPageSize(area: Area, table: string, size: number) {
  try {
    area().setItem(pageSizeKey(table), String(size))
  } catch {
    // 기억 못 해도 화면은 그대로
  }
}
