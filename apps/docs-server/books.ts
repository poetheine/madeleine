// 책의 사이트 (이슈 #217, docs/security/security-book-reading.md): 책의 줄(edition.ts BOOKS)을 짓기와 내주기가 쓰는 꼴로 편다. 우리 문서의 표(sites.ts SITES)와 섞지 않는다.
// 줄이 없는 판에서는 모두 빈 목록이다. 브라우저에서는 부르지 않는다 — 책의 줄이 문서의 조각에 실리지 않게
import { join } from 'node:path'
import { BOOKS_FOLDER } from '../../packages/db/src/book-places.ts'
import { BOOKS, type DocsBook, type DocsEdition } from './edition.ts'
import { BOOKS_PREFIX, DRESS, type DocsSite } from './sites.ts'

// 지은 결과의 자리: <자료 폴더>/docs-books/<책>/<자리>/. 이 폴더(와 그 아래 책 하나)를 지우면 끝이고, 언제든 다시 지을 수 있다
export const shelfOf = (data: string) => join(data, BOOKS_FOLDER)
export const distOf = (data: string, site: BookSite) => join(shelfOf(data), site.book)

// book · id(자리)는 경로와 주소가 된다 → 표에서만 오고, 꼴이 틀리면 던진다
export type BookSite = DocsSite & { book: string; dir: string; edition: DocsEdition }
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export function bookSites(books: readonly DocsBook[] = BOOKS): BookSite[] {
  return books.flatMap(({ id: book, dir, sites }) =>
    sites.map(({ place, src, edition }) => {
      if (!NAME.test(book) || !NAME.test(place)) throw new Error('책이나 자리의 이름은 소문자 · 숫자 · -만')
      if ((place === 'draft') !== (edition.draft === true)) throw new Error('원문의 자리에는 draft가 있어야 하고, 다른 자리에는 없어야 한다') // 목록을 보지 않고 폴더째 실리지 않게 (BK14)
      return { id: place, book, dir, src, edition, prefix: `${BOOKS_PREFIX}${book}/${place}/`, scope: DRESS }
    }),
  )
}
