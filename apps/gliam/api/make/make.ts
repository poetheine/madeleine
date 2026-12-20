// 버튼 하나로 책과 세트의 파일 만들기 (이슈 #162, docs/spec/spec-first-book.md · docs/security/security-first-book.md).
// 차례: 다 본 뒤에 세트 폴더 → 책 폴더 → sets.json → books.json. 들이기는 그 뒤에 부르는 쪽이. 어디서 끊겨도 목록은 앞의 것 아니면 새것이다
import { join } from 'node:path'
import { BOOK_LIST_LIMIT, tilde, type Listed } from '@madeleine/db'
import { within } from '@madeleine/db/places'
import { guardOf } from '../sets/folder.ts'
import { makeFolder, namesIn, placeIn, readList, shelfSpot, swapFile, withRow, type Files, type Io, type ListKind, type Mine } from './files.ts'
import { folderName, sameKey } from './names.ts'
import { MakeStop } from './stop.ts'
import { emptyBook, emptySet, MANIFEST_NAME, SAMPLE_SET, SAMPLE_TITLE, sampleBook, sampleSet } from './texts.ts'

const BOOKS: ListKind = { file: 'books.json', key: 'id', limit: BOOK_LIST_LIMIT }
const SETS: ListKind = { file: 'sets.json', key: 'name', limit: { bytes: 64 * 1024, rows: 200 } }
const BOOKS_AT = ['writing', 'books']
const SETS_AT = ['sets']

// id = 책의 id 또는 세트의 이름 · made = 이번에 만든 파일의 자리 (보이는 글 — 이 글로 파일을 열지 않는다). 손으로 고칠 파일이 맨 앞
export type Made = { id: string; made: string[]; existed?: true }

// 쓰는 자리는 자료 폴더 하나다. 나머지는 읽어 둔 것과 막이뿐이고, 원고 폴더의 자리는 여기에 오지 않는다 (docs/security/security-first-book.md FB1)
//   listed = 두 자리의 책 · folders = 원고 폴더의 폴더 이름 · stored = DB에 사본이 남은 책의 id. 새 id는 셋을 모두 비켜 간다 — 치운 책의 고침이 새 책에 붙지 않게 · apart = 두 폴더가 겹치면 던진다, 쓰기 바로 앞마다 · sets = 지금 있는 세트 · roots = 세트를 둘 수 없는 자리
export type Around = { mine: Mine; listed: Pick<Listed, 'books' | 'hidden'>; folders: string[]; stored: string[]; apart: () => void; sets: { name: string; title: string; dir: string }[]; roots: string[] }

const keysOf = (rows: Record<string, unknown>[], key: string, names: string[]) => new Set([...rows.map((r) => String(r[key])), ...names].map(sameKey))
const line = (id: string, title: string, status: string) => ({ id, title, status, version: '0.1.0', path: `books/${id}`, manifest: MANIFEST_NAME })

type Want = { book?: { title: string; status: string; files: Files }; set?: { title: string; files: (bookId: string) => Files; bookId?: string } }

// 보는 것을 모두 마친 뒤에 첫 파일을 쓴다
function makeAll({ mine, listed, folders, stored, apart, sets: there, roots }: Around, { book, set }: Want, io: Io): Made {
  apart()
  const booksDir = book ? placeIn(mine, BOOKS_AT, false) : null
  const setsDir = set ? placeIn(mine, SETS_AT, false) : null
  const books = book && readList(booksDir, BOOKS)
  const sets = set && readList(placeIn(mine, [], false), SETS)
  const id = book ? folderName(book.title, 'book', keysOf(books!.rows, 'id', [...namesIn(booksDir), ...folders, ...stored, ...[...listed.books, ...listed.hidden].map((b) => String(b.row.id))])) : set!.bookId!
  const name = set ? folderName(set.title, 'set', keysOf(sets!.rows, 'name', namesIn(setsDir))) : ''
  if (set) {
    const dir = join(mine.dir, ...SETS_AT, name)
    if (guardOf(dir, roots).status === 'refused') throw new MakeStop(409, '세트를 둘 자리가 원고 자리와 겹친다. 건드리지 않았다')
    // 있는 세트의 볼트 안에 만들면 새 노트가 그 세트에 섞여 읽힌다 (FB22)
    if (there.some((s) => within(dir, s.dir))) throw new MakeStop(409, 'sets.json의 어느 세트가 자료 폴더의 sets 폴더를 통째로 쓰고 있다. 그 줄의 path를 안쪽 폴더로 바꾼 뒤 다시 누른다')
  }
  const nextSets = sets && withRow(sets, { name, path: `sets/${name}` }, SETS)
  const nextBooks = books && withRow(books, line(id, book!.title, book!.status), BOOKS)

  const undo: (() => void)[] = []
  const made: string[] = []
  const folder = (at: string[], own: string, files: Files) => {
    apart()
    const { dir, undo: back } = makeFolder(placeIn(mine, at, true)!, own, files, io)
    undo.unshift(back)
    return [...files.keys()].map((f) => join(dir, f))
  }
  try {
    const notes = set ? folder(SETS_AT, name, set.files(id)) : []
    if (book) made.push(...folder(BOOKS_AT, id, book.files))
    made.push(...notes)
    apart()
    if (sets) {
      const to = shelfSpot(mine, [], SETS.file)
      undo.unshift(swapFile(to, sets, nextSets!, SETS, io).undo)
      io.at?.('swapped', SETS.file)
      if (!sets.bytes) made.push(to.path)
    }
    if (books) {
      apart()
      const to = shelfSpot(mine, BOOKS_AT, BOOKS.file) // 처음이면 폴더가 방금 생겼다
      undo.unshift(swapFile(to, books, nextBooks!, BOOKS, io).undo)
      io.at?.('swapped', BOOKS.file)
      if (!books.bytes) made.push(to.path)
    }
  } catch (e) {
    for (const back of undo) back()
    throw e
  }
  return { id: book ? id : name, made: made.map((p) => tilde(p)) }
}

const titled = (books: Listed['books'], title: string) => books.map((b) => b.row).find((b) => typeof b.title === 'string' && sameKey(b.title.trim()) === sameKey(title))

// 예시 책이 이미 있나. 화면의 단추(GET /books의 example)도 이 판단을 쓴다
export const exampleIn = (books: Listed['books']) => titled(books, SAMPLE_TITLE)

export function makeSample(around: Around, io: Io = {}): Made {
  const there = exampleIn(around.listed.books)
  if (there) return { id: String(there.id), made: [], existed: true }
  return makeAll(around, { book: { title: SAMPLE_TITLE, status: 'drafting', files: sampleBook() }, set: { title: SAMPLE_SET, files: sampleSet } }, io)
}

export function makeBook(around: Around, title: string, io: Io = {}): Made {
  const there = titled(around.listed.books, title)
  if (there) throw new MakeStop(409, '같은 제목의 책이 이미 있다', { id: String(there.id) })
  return makeAll(around, { book: { title, status: 'seed', files: emptyBook(title) } }, io)
}

// bookId는 책 목록에서 찾은 것 (원고 폴더의 책이어도 세트는 자료 폴더에 생긴다)
export function makeSet(around: Around, bookId: string, name: string, io: Io = {}): Made {
  const same = around.sets.find((s) => [s.name, s.title].some((x) => sameKey(x) === sameKey(name)))
  if (same) throw new MakeStop(409, '같은 이름의 세트가 이미 있다', { id: same.name })
  return makeAll(around, { set: { title: name, files: (id) => emptySet(name, id), bookId } }, io)
}
