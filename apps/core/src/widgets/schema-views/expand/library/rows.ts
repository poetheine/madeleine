import type { Label } from '@/entities/label'
import { stateText, type Book } from '../libraryRows'

// 책을 선반에 세우는 셈 (docs/plan/plan-bookshelf.md 3-3 · 4-2절의 "세팅이 없으면"): 레이블마다 선반 하나, 책이 많은 레이블부터.
// 한 책은 한 자리에만: 붙인 레이블 가운데 살아 있는 첫째의 선반에 선다 (16절). 다른 책을 더해도 건드리지 않은 책은 옮겨 가지 않는다. 선반의 규칙을 짜는 세팅은 걸음 4에서

export type Row = { label: Label | null; books: Book[] } // label null = 아직 자리 없음 (살아 있는 레이블이 없는 책)

export const NO_ROW = '아직 자리 없음'

// 붙은 살아 있는 레이블, 붙인 차례대로 (키워드 · 링크의 labelsOfRow는 설정의 차례). 첫째가 꽂을 선반이다
export const labelsInOrder = (ids: readonly number[], labels: readonly Label[]): Label[] => ids.flatMap((id) => labels.find((l) => l.id === id) ?? [])

// books = 제목 차례로 선 모든 책, labels = 살아 있는 레이블
export function rowsOf(books: readonly Book[], labels: readonly Label[]): Row[] {
  const many = new Map<number, number>()
  for (const id of books.flatMap((b) => b.labelIds)) many.set(id, (many.get(id) ?? 0) + 1)
  const count = (l: Label) => many.get(l.id) ?? 0
  const order = [...labels].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, 'ko', { numeric: true }) || a.id - b.id)
  const at = new Map<Label | null, Book[]>([...order, null].map((l) => [l, []]))
  for (const b of books) at.get(labelsInOrder(b.labelIds, labels)[0] ?? null)!.push(b)
  // 읽는 중인 책은 선반의 끝에 기대어
  return [...at].flatMap(([label, on]) => (on.length ? [{ label, books: [...on.filter((b) => !b.reading), ...on.filter((b) => b.reading)] }] : []))
}

export const booksIn = (rows: readonly Row[]): Book[] => rows.flatMap((r) => r.books)

// 남긴 것이 있나: 가리키는 노트나 메모가 있다. 노트를 열어 보지 않고 안다
export const hasLeft = (b: Pick<Book, 'note' | 'noteUrl'>) => !!(b.noteUrl || b.note)

// 책 하나의 읽히는 이름. 눈에 보이는 모습(기댐 · 가름끈 · 흐림)을 모두 글로
export function nameOf(b: Book, hit: boolean): string {
  const state = stateText(b)
  const read = b.reading ? (state === '읽는 중' ? state : `읽는 중 ${state}`) : b.finished ? `${state} 다 읽음` : state
  return [b.title, b.author, read, hasLeft(b) && '남긴 기록 있음', !hit && '찾는 책이 아님'].filter(Boolean).join(', ')
}
