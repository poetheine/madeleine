import type { HomeGo } from '@schemas/home-cards'
import type { HomeCount } from '@schemas/page-schema'

// 홈 섹션의 줄 — 순수 함수 (docs/plan/plan-persona-home.md 8절 단위 2). 표 이름은 모른다: 무엇을 보일지는 선언(source.row)이 준다

export type HomeRow = { id: number; label?: string; text: string; meta: string[]; go?: HomeGo; to?: string } // go = 링크의 줄이 갈 곳 (판정을 거친 것) · to = 누르면 가는 이 앱의 주소
export type HomeRowsState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'ready'; rows: HomeRow[]; count: number; at: Date } // rows는 카드에 보이는 만큼, count는 전체, at은 읽은 때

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
