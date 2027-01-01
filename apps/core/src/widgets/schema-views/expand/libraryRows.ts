import { linkVerdict, normalize, rankOf } from '@/entities/keyword'
import type { Label } from '@/entities/label'
import type { Row } from '@/entities/page-data'

// 책장 목록의 셈 (docs/spec/spec-bookshelf.md 5-4절): 찾기 · 차례 · 줄에 적을 글. 순수 함수 — 화면 · 요청은 모른다

export type Book = {
  id: number
  title: string
  author: string
  translator: string
  publisher: string
  reading: boolean
  labelIds: number[]
  place: string
  pages: number | null
  page: number | null
  finished: string // '' · 2026 · 2026-05 · 2026-05-16
  note: string
  noteUrl: string
  exampleUrls: string[]
  coverColor: string // '#rrggbb'. '' = 저절로
  inkColor: string // 바탕색을 고른 책에만 있다
  isbn: string // 화면의 칸이 아니다. 책 정보의 조각이 고친다
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' ? v : null)

// 화면의 스타일에 들어가는 값이라 꼴이 다르면 저절로의 색으로 본다. 글자색은 함께 고른 바탕 위에서만 뜻이 있다
export function colorsIn(r: Record<string, unknown>): Pick<Book, 'coverColor' | 'inkColor'> {
  const [coverColor, inkColor] = [r.coverColor, r.inkColor].map((v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v) ? v : ''))
  return { coverColor, inkColor: coverColor && inkColor }
}

export const toBook = (r: Row, labelIds: number[]): Book => ({
  id: r.id,
  title: str(r.title),
  author: str(r.author),
  translator: str(r.translator),
  publisher: str(r.publisher),
  reading: r.status === 'reading',
  labelIds,
  place: str(r.place),
  pages: num(r.pages),
  page: num(r.page),
  finished: str(r.finished),
  note: str(r.note),
  noteUrl: str(r.noteUrl),
  exampleUrls: Array.isArray(r.exampleUrls) ? r.exampleUrls.filter((u) => typeof u === 'string') : [],
  ...colorsIn(r),
  isbn: str(r.isbn),
})

// 제목의 한국어 차례(숫자는 수로), 같으면 번호
export const byTitle = (books: readonly Book[]): Book[] => [...books].sort((a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true }) || a.id - b.id)

// 제목 → 지은이 → 번역가 → 출판사 → 레이블의 이름. 한 줄은 먼저 맞은 하나로, 같은 칸 안에서는 더 잘 맞은 것부터, 그다음은 들어온 차례. 메모 · 꽂힌 곳 · 주소는 찾지 않는다
export function findBooks(query: string, books: readonly Book[], labelsOf: (b: Book) => readonly Pick<Label, 'name'>[]): Book[] {
  const q = normalize(query)
  if (!q) return [...books]
  return books
    .flatMap((book) => {
      const texts = [[book.title], [book.author], [book.translator], [book.publisher], labelsOf(book).map((l) => l.name)]
      const ranks = texts.map((of) => Math.min(...of.map((t) => (t.trim() ? rankOf(q, t) : null) ?? Infinity)))
      const via = ranks.findIndex(Number.isFinite)
      return via < 0 ? [] : [{ book, via, rank: ranks[via] }]
    })
    .sort((a, b) => a.via - b.via || a.rank - b.rank)
    .map((m) => m.book)
}

// '2026-03-14' → '2026년 3월 14일'. 해나 달까지만 적었으면 거기까지
export const dayText = (day: string) =>
  day
    .split('-')
    .map((n, i) => `${Number(n)}${'년월일'[i]}`)
    .join(' ')

// 읽은 때, 읽는 중이면 어디까지 (소수는 버린다)
export function stateText(b: Pick<Book, 'reading' | 'pages' | 'page' | 'finished'>): string {
  if (!b.reading) return b.finished ? dayText(b.finished) : '다 읽음'
  return b.pages && b.page !== null ? `${Math.floor((b.page * 100) / b.pages)}%` : '읽는 중'
}

// 둘째 줄의 글 (레이블 뒤)
export const metaText = (b: Book) => [stateText(b), b.place, b.noteUrl ? '노트' : b.note && '메모'].filter(Boolean).join(' · ')

// 가리키는 노트. 여는 주소는 저장된 글이 아니라 그릴 때마다 다시 판정한 href — 책이 받는 주소(https · Obsidian의 주소 복사)가 아니면 열지 않는다
export type NoteLink = { kind: 'none' } | { kind: 'web' | 'obsidian'; href: string; place: string } | { kind: 'blocked' }
export function noteLinkOf(noteUrl: string): NoteLink {
  if (!noteUrl) return { kind: 'none' }
  const v = linkVerdict(noteUrl)
  if (v.kind === 'web') return { kind: 'web', href: v.href, place: '' }
  if (v.kind === 'app' && v.id === 'obsidian.open') return { kind: 'obsidian', href: v.href, place: v.place }
  return { kind: 'blocked' }
}

// 예제 파일의 주소. 노트와 같이 그릴 때마다 다시 판정한 href로만 연다. 보이는 이름은 웹이면 사이트, 앱이면 앱과 파일의 이름 — 컴퓨터의 폴더는 고칠 때만 보인다
export type ExampleLink = { href: string; app: string | null; appName: string; name: string } | null // null = 열 수 없는 주소
export const exampleLinksOf = (urls: readonly string[]): ExampleLink[] =>
  urls.map((url) => {
    const v = linkVerdict(url)
    if (v.kind === 'blocked') return null
    return v.kind === 'web' ? { href: v.href, app: null, appName: '', name: new URL(v.href).host } : { href: v.href, app: v.app, appName: v.appName, name: `${v.appName} · ${v.name}` }
  })
export const CLOSED_LINK = '열 수 없는 주소'
