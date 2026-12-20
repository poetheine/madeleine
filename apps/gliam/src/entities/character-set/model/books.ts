import type { SetSummary } from './types'

// 세트와 책 맞추기 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-3절). 세트는 책 id를 글자로만 안다 — 있는 책인지는 여기서 책 목록의 id와 견준다.
// 이 폴더는 책의 자료(entities/book)를 부르지 않는다: 아는 책 id를 받는다

/** 이 책을 쓴다고 적은 세트 (읽히는 것만) */
export const setsOfBook = (sets: SetSummary[], bookId: string) => sets.filter((s) => s.status === 'ready' && s.books.includes(bookId))

/** 적힌 책 id 가운데 책 목록에 없는 것 */
export const unknownBooks = (books: string[], known: readonly string[]) => books.filter((id) => !known.includes(id))

/** 어느 책에도 서지 않는 세트: 책을 적지 않음 · 모르는 책만 적음 · 읽지 못해 어느 책의 것인지 모름 */
export const unboundSets = (sets: SetSummary[], known: readonly string[]) => sets.filter((s) => unknownBooks(s.books, known).length === s.books.length)
