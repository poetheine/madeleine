import type { HomeReadRow, HomeReadTable } from '@schemas/home-reads'
import { getBooks, mockBookList, STATUS_LABELS, type Book } from '../../../entities/book'
import { getEdits, getManifest, mockManifest } from '../../../entities/manifest'
import { formatKst } from '@madeleine/foundry/lib'
import { bookRows, editRows, publishedRows, type BookManifest } from './home-rows'

// 작가 홈이 읽는 길 = 책 화면들이 쓰는 읽기 끝점 그대로 (GET /api/books · /manifest · /edits). 쓰기 없음.
// 섹션마다 따로 부르지만, 같은 때에 같은 것을 묻는 요청은 하나로 (끝나면 잊는다 — 다시 읽기는 새로 묻는다)
const flying = new Map<string, Promise<unknown>>()
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = flying.get(key) as Promise<T> | undefined
  if (now) return now
  const next = load().finally(() => flying.delete(key))
  flying.set(key, next)
  return next
}

async function readBooks(seed: number | null): Promise<Book[]> {
  const list = await once('books', getBooks)
  return (seed !== null ? mockBookList(list, seed) : list).books
}

async function readManifest(book: Book, seed: number | null) {
  const real = await once(`manifest:${book.id}`, () => getManifest(book.id))
  return seed !== null ? mockManifest(real, seed) : real
}

const readManifests = (books: Book[], seed: number | null): Promise<BookManifest[]> =>
  Promise.all(books.filter((b) => b.hasManifest).map(async (book) => ({ book, manifest: await readManifest(book, seed) })))

export const writerHomeReads: { [T in HomeReadTable]: (seed: number | null) => Promise<HomeReadRow<T>[]> } = {
  'writer.books': async (seed) => {
    const books = await readBooks(seed)
    return bookRows(books, await readManifests(books, seed), { status: (s) => STATUS_LABELS[s] ?? s, when: formatKst })
  },
  'writer.edits': async (seed) => {
    const waiting = (await readBooks(seed)).filter((b) => b.pendingEdits > 0)
    return editRows(
      await Promise.all(
        waiting.map(async (book) => {
          const [edits, manifest] = await Promise.all([getEdits(book.id), book.hasManifest ? readManifest(book, seed) : undefined])
          return { book, edits, manifest }
        }),
      ),
      seed !== null,
    )
  },
  'writer.posts': async (seed) => publishedRows(await readManifests(await readBooks(seed), seed)),
}
