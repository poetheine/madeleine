import type { HomeGo } from '@schemas/home-cards'
import type { HomeCount } from '@schemas/page-schema'
import { visible } from '@schemas/unknown-keys'

// 홈 섹션의 줄 — 순수 함수 (docs/plan/plan-persona-home.md 8절 단위 2). 표 이름은 모른다: 무엇을 보일지는 선언(source.row)이 준다

export type HomeRow = { id: number; label?: string; text: string; meta: string[]; cells?: string[]; go?: HomeGo; to?: string } // go = 링크의 줄이 갈 곳 (판정을 거친 것) · to = 누르면 가는 이 앱의 주소
export type HomeRowsState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'ready'; rows: HomeRow[]; count: number; at: Date; columns?: HomeColumn[] } // columns = 표 카드의 열 (줄의 cells와 자리가 같다) · rows는 카드에 보이는 만큼, count는 전체, at은 읽은 때

// ── 표 카드의 열 (docs/plan/plan-table-card.md 5절 · docs/security/security-home-cards.md HC54 ~ HC56) ──
// first = 이름 (늘 첫 열) · go = 링크의 갈 곳 (늘 둘째 열, 숨지 않는다) · 나머지는 값의 종류
export type ColumnKind = 'first' | 'go' | 'num' | 'date' | 'time' | 'short' | 'text' | 'long'
export type HomeColumn = { name: string; kind: ColumnKind; sort?: 'up' | 'down' }

// 칸에 싣는 글: 남의 글일 수 있다. 줄바꿈은 빈칸으로, 보이지 않는 글자는 드러내고, 길면 자른다 (화면에서만 줄이면 문서에는 통째로 남는다)
export const CELL_MAX = 200
export function cellText(s: string): string {
  const flat = [...s.slice(0, CELL_MAX * 4).replace(/\s+/g, ' ').trim()]
  return visible(flat.length > CELL_MAX || s.length > CELL_MAX * 4 ? `${flat.slice(0, CELL_MAX - 1).join('')}…` : flat.join(''))
}

// 열마다 드는 폭 (px, 칸의 여백까지). 다 들어가지 않으면 오른쪽 열부터 뺀다
const COLUMN_PX: Record<Exclude<ColumnKind, 'first'>, number> = { go: 104, num: 60, date: 88, time: 124, short: 84, text: 120, long: 200 }
const FIRST_PX = { least: 72, cosy: 148 } as const // 이름의 폭: 갈 곳만 곁에 있을 때의 끝 · 다른 열을 더 놓을 때
const SPARE: Record<ColumnKind, number> = { first: 3, go: 1, num: 0, date: 0, time: 0, short: 1, text: 2, long: 4 } // 남는 폭을 나누는 몫
// width에 들어가는 열의 폭. 돌려준 수만큼이 보이는 열이고 나머지는 숨는다. 첫 열은 늘 남고, 갈 곳은 자리가 있는 한 남는다
export function columnWidths(columns: readonly HomeColumn[], width: number): number[] {
  if (width <= 0 || !columns.length) return []
  const px = [FIRST_PX.cosy as number]
  for (const { kind } of columns.slice(1)) {
    const next = COLUMN_PX[kind as Exclude<ColumnKind, 'first'>]
    const used = px.reduce((a, b) => a + b, 0)
    if (used + next <= width) px.push(next)
    else if (kind === 'go' && FIRST_PX.least + next <= width) return [width - next, next]
    else break
  }
  const left = Math.max(0, width - px.reduce((a, b) => a + b, 0))
  const share = px.reduce((a, _, i) => a + SPARE[columns[i].kind], 0)
  return px.length === 1 ? [width] : px.map((n, i) => n + (left * SPARE[columns[i].kind]) / share)
}

type Raw = Record<string, unknown> & { id: number }

// 이 PC의 지역 날짜 YYYY-MM-DD (toISOString은 UTC라 한국의 아침 9시 전에 어제가 된다)
const pad = (n: number) => String(n).padStart(2, '0')
export const localYmd = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const fromYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// 옵션 목록이 있는 필드(끼니)는 글자 정렬이 아니라 옵션 차례로. 목록에 없는 값은 맨 뒤.
// 차례 필드에 옵션이 하나도 없으면 서버가 준 차례 그대로 둔다
export function sortByOptions<T extends Raw>(rows: T[], order: string[], options: Record<string, (string | number)[]>): T[] {
  const keys = order.map((o) => (o.startsWith('-') ? { key: o.slice(1), sign: -1 } : { key: o, sign: 1 }))
  if (!keys.some((k) => options[k.key])) return rows
  const at = (key: string, row: T) => {
    const i = options[key].findIndex((v) => String(v) === String(row[key]))
    return i < 0 ? options[key].length : i
  }
  const compare = (key: string, a: T, b: T) => {
    if (options[key]) return at(key, a) - at(key, b)
    const [x, y] = [a[key], b[key]]
    if (x === y) return 0
    if (x === null || x === undefined) return 1
    if (y === null || y === undefined) return -1
    return x < y ? -1 : 1
  }
  return [...rows].sort((a, b) => {
    for (const { key, sign } of keys) {
      const c = compare(key, a, b) * sign
      if (c) return c
    }
    return a.id - b.id
  })
}

// 딸린 줄의 수 (키워드의 링크 수). counted = 세는 표의 줄, alive = 살아 있어야 하는 상대 표의 id
export function countFor(id: number, spec: HomeCount, counted: Record<string, unknown>[], alive?: Set<number>): number {
  return counted.filter(
    (r) =>
      Number(r[spec.by]) === id &&
      !(spec.except && spec.except.values.includes(String(r[spec.except.field]))) &&
      !(spec.alive && alive && !alive.has(Number(r[spec.alive.field]))),
  ).length
}
