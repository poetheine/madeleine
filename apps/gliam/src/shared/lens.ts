import { baseOf } from '@madeleine/foundry/persona'
import { matchPath } from 'react-router'

// 작가 Lens (Gliam)의 앞머리 — 작가 화면(책 · 글 · 브런치 · 세트)이 고리를 만들 때 쓴다. 정의는 선언 part.tsx (id · 앱을 여기서 받는다).
// 앞머리를 손으로 적지 않는다: Lens의 앱이나 id가 바뀌면 고리가 함께 따라온다 (docs/plan/plan-route-rule.md 6절 "작가 화면 속 고리")
export const WRITER_LENS = { id: 'writer', app: 'gliam' } as const
export const writerPath = (tail = '') => `${baseOf(WRITER_LENS)}${tail}`

// ── 책 하나의 주소 (docs/plan/plan-writing-environment.md 4-1절) ── 책별 메인 = /books/<책> · 글 목록 = /books/<책>/posts (글 하나의 주소는 entities/manifest postPath)
export const bookPath = (bookId: string) => writerPath(`/books/${encodeURIComponent(bookId)}`)
export const postsPath = (bookId: string) => `${bookPath(bookId)}/posts`
export const postCardsPath = (bookId: string) => `${postsPath(bookId)}/cards` // 같은 글 목록을 카드로 (이슈 #177)

// 책의 문서 (이슈 #217, docs/spec/spec-book-reading.md): 앱의 화면이 아니라 문서 서버의 것 — 통째로 옮긴다
export const bookDocsPath = (bookId: string, place: 'desk' | 'draft') => `/docs/books/${encodeURIComponent(bookId)}/${place}/`

// ── 작품의 주소 (이슈 #117, docs/plan/plan-gliam-works.md) ── 작품 = /works/<폴더 이름> · 나란히 보기 = /works/<폴더 이름>/look/<순간의 차례>?take=<시안>
export const workPath = (work: string) => writerPath(`/works/${encodeURIComponent(work)}`)
export const lookPath = (work: string, moment: string, take?: string) => `${workPath(work)}/look/${encodeURIComponent(moment)}${take === undefined ? '' : `?take=${encodeURIComponent(take)}`}`

// ── 세트의 주소 둘 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-1절) ──
// 책 안 = /books/<책>/set/<세트>/<보기>, 책 밖 = /set/<세트>/<보기>. 같은 화면이고, 화면 안의 고리는 들어온 쪽을 지킨다 (bookId를 그대로 넘긴다)
export const setPath = (bookId?: string, name?: string, view?: string) =>
  writerPath([...(bookId === undefined ? [] : ['books', bookId]), 'set', ...(name ? [name] : []), ...(name && view ? [view] : [])].map((s) => `/${encodeURIComponent(s)}`).join(''))

// 주소 → 지금 어느 책 안인가 · 그 안의 어느 자리인가(메인 · 글 · 세트). 라우터와 같게 대소문자를 가리지 않고, 퍼센트를 푼다
export type WriterPlace = { bookId?: string; at?: 'main' | 'posts'; set?: { name?: string; view: string } }
const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
export function writerPlace(pathname: string): WriterPlace {
  const rest = (path: string) => matchPath(writerPath(path), pathname)?.params
  const book = rest('/books/:bookId/*')
  const at = rest('/books/:bookId') ? 'main' : rest('/books/:bookId/posts/*') ? 'posts' : undefined
  const set = (book ? rest('/books/:bookId/set/*') : rest('/set/*'))?.['*']
  const [name, view] = (set ?? '').split('/').map(decode)
  return { ...(book?.bookId && { bookId: decode(book.bookId) }), ...(at && { at }), ...(set !== undefined && { set: { ...(name && { name }), view: view ?? '' } }) }
}
