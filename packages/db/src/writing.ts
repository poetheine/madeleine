// Spring과 원고 폴더를 읽는다. 자리는 book-places.ts가 짓고, 파일을 여는 함수는 어느 자리인지를 꼭 받는다 — 기본값을 두면 Spring의 책을 원고 폴더에서 찾는다 (docs/security/security-first-book.md FB18)
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { BOOK_LIST_LIMIT, checkBooks, ImportStop, parseJson } from './book-check.ts'
import { SHELF_NAME, type BookPlaces, type PlaceName } from './book-places.ts'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type JsonObject = { [key: string]: Json }

export type SourceFile = { file: string; text: string; json: Json; hash: string }

export function readSource(file: string): SourceFile {
  const text = readFileSync(file, 'utf8')
  return { file, text, json: parseJson(text), hash: hashOf(text) }
}

// 줄 끝(CRLF · LF)이 달라도 같은 해시가 나오게 (git이 작업 폴더에서 줄 끝을 바꿀 수 있다)
export function hashOf(text: string): string {
  return createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex')
}

// ── 두 자리의 책 목록 ──
// 줄과 자리를 한 벌로 들고 다닌다. dir = 그 자리의 books 폴더 · clash = 같은 id가 Spring에도 있다 (원고 폴더의 것이 이긴다, FB19)
export type BookAt = { place: PlaceName; dir: string; row: JsonObject; clash: boolean }
// none = 목록이 아직 없다(Spring의 첫날) · bad = 읽지 못했다
export type PlaceState = { name: PlaceName; root: string; state: 'ok' | 'none' | 'bad' }
// books = 보이는 책 · hidden = 가려진 Spring의 책
export type Listed = { books: BookAt[]; hidden: BookAt[]; places: PlaceState[] }

const PLACE_TEXT: Record<PlaceName, string> = { shelf: SHELF_NAME, given: '원고 폴더' }
const idOf = (row: JsonObject) => String(row.id).normalize('NFC')

function rowsIn(dir: string, strict: boolean): JsonObject[] {
  const file = path.join(dir, 'books.json')
  const st = statSync(file)
  if (!st.isFile()) throw new ImportStop('list', 'books.json이 보통 파일이 아니다')
  if (st.size > BOOK_LIST_LIMIT.bytes) throw new ImportStop('list', `books.json: ${BOOK_LIST_LIMIT.bytes / 1024}KB를 넘는다`)
  const bytes = readFileSync(file)
  if (strict) return checkBooks(bytes, BOOK_ID)
  const list = parseJson(bytes.toString('utf8'))
  if (!Array.isArray(list) || !list.every((b) => typeof b === 'object' && b !== null && !Array.isArray(b))) throw new ImportStop('list', 'books.json이 목록의 꼴이 아니다')
  return list as JsonObject[]
}

function listed(places: BookPlaces, strict: boolean): Listed {
  const all: BookAt[] = []
  const states: PlaceState[] = []
  for (const name of ['given', 'shelf'] as const) {
    const root = places[name]
    if (root === null) continue
    const dir = path.join(root, 'books')
    try {
      all.push(...rowsIn(dir, strict).map((row) => ({ place: name, dir, row, clash: false })))
      states.push({ name, root, state: 'ok' })
    } catch (e) {
      // Spring에 목록이 없으면 첫날이다. 원고 폴더에 없으면 못 읽은 것이다 — 외장 디스크를 빼면 그렇게 보인다
      const first = name === 'shelf' && (e as NodeJS.ErrnoException).code === 'ENOENT'
      if (strict && !first) {
        const [what, why] = [`${PLACE_TEXT[name]}의 책 목록을 읽지 못`, e instanceof ImportStop ? e.message : 'books.json을 열지 못했다']
        throw new ImportStop('list', `${what}해 아무것도 바꾸지 않았다. ${why}`, { after: `${what}했다. ${why}` })
      }
      states.push({ name, root, state: first ? 'none' : 'bad' })
    }
  }
  const given = new Set(all.filter((b) => b.place === 'given').map((b) => idOf(b.row)))
  const shelf = new Set(all.filter((b) => b.place === 'shelf').map((b) => idOf(b.row)))
  const isHidden = (b: BookAt) => b.place === 'shelf' && given.has(idOf(b.row))
  return { books: all.filter((b) => !isHidden(b)).map((b) => ({ ...b, clash: b.place === 'given' && shelf.has(idOf(b.row)) })), hidden: all.filter(isHidden), places: states }
}

// 보이기: 한쪽을 못 읽어도 다른 쪽은 선다
export const readBooks = (places: BookPlaces): Listed => listed(places, false)
// 들이기 · 만들기: 하나라도 못 읽으면 멈춘다 — 못 읽은 쪽에 같은 id가 있는지 모른다 (FB11)
export const readBooksToChange = (places: BookPlaces): Listed => listed(places, true)

// ── 책 폴더 안의 파일 하나 (docs/security/security-book-dashboard.md BD1 ~ BD3) ──
// books.json의 칸(manifest · dashboard)은 믿지 않는 글이다: 책 id와 칸 값의 꼴을 보고, 고리를 모두 푼 실제 경로로도 그 책 폴더 안일 때만 연다

// 세트 노트의 books 칸(apps/gliam/api/sets/read.ts)과 같은 꼴 — 세트 코드는 이 파일을 부르지 않는다
export const BOOK_ID = /^[A-Za-z0-9_가-힣][A-Za-z0-9_가-힣-]{0,80}$/

export type BookFileRefusal = 'path' | 'missing' | 'outside' | 'open' | 'large' // 칸의 꼴 · 파일이 없음 · 책 폴더 밖 · 열 수 없음(폴더 · 권한 …) · 너무 큼
type Found = { ok: true; file: string } | { ok: false; why: BookFileRefusal }

// 책 폴더 기준 상대 경로, /로 나눔, .json으로 끝남. 빈 칸 · 점으로 시작하는 칸(.. · .claude) · 드라이브 글자(:) · 제어 글자는 없다
const isInnerPath = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 500 && v.endsWith('.json') && !/[\\:\u0000-\u001f\u007f]/.test(v) && v.split('/').every((part) => part !== '' && !part.startsWith('.'))

const refusalOf = (e: unknown): BookFileRefusal => (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException)?.code ?? '') ? 'missing' : 'open')

export function bookFile(id: unknown, value: unknown, booksDir: string): Found {
  if (typeof id !== 'string' || !BOOK_ID.test(id) || !isInnerPath(value)) return { ok: false, why: 'path' }
  try {
    const own = path.join(realpathSync.native(booksDir), id)
    if (!lstatSync(own).isDirectory()) return { ok: false, why: 'outside' } // 고리로 된 책 폴더도 여기
    const dir = realpathSync.native(own)
    const file = realpathSync.native(path.join(dir, value))
    if (!file.startsWith(dir + path.sep)) return { ok: false, why: 'outside' }
    // 폴더 안의 고리가 가리킨 곳도 같은 꼴이어야 한다 (x.json → 원고.md · .claude/…)
    return isInnerPath(file.slice(dir.length + 1).split(path.sep).join('/')) ? { ok: true, file } : { ok: false, why: 'path' }
  } catch (e) {
    return { ok: false, why: refusalOf(e) }
  }
}

// 열고 나서 연 것을 잰다: 고리를 따라가지 않고 열고, 보통 파일 · 크기를 보고, 실제 경로를 한 번 더 풀어 같은지 본 다음 연 것에서 읽는다. file = 실제 경로 (답에 싣지 않는다)
export function readBookFile(id: unknown, value: unknown, max: number, booksDir: string): { ok: true; text: string; file: string } | { ok: false; why: BookFileRefusal } {
  const found = bookFile(id, value, booksDir)
  if (!found.ok) return found
  let fd: number | undefined
  try {
    fd = openSync(found.file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const opened = fstatSync(fd)
    if (!opened.isFile()) return { ok: false, why: 'open' }
    if (opened.size > max) return { ok: false, why: 'large' }
    const again = bookFile(id, value, booksDir)
    if (!again.ok || again.file !== found.file) return { ok: false, why: 'outside' }
    const bytes = readFileSync(fd)
    return bytes.length > max ? { ok: false, why: 'large' } : { ok: true, text: bytes.toString('utf8'), file: found.file }
  } catch (e) {
    return { ok: false, why: refusalOf(e) }
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

// 책 폴더 안의 매니페스트 파일만 (books.json의 manifest 값이 폴더 밖을 가리키거나 파일이 아니면 null)
export function manifestPath(book: JsonObject, booksDir: string): string | null {
  const found = bookFile(book.id, book.manifest, booksDir)
  return found.ok && statSync(found.file, { throwIfNoEntry: false })?.isFile() ? found.file : null
}

// JSON 파일로 쓸 때의 모양 (manifest-apply.mjs · 원래 파일과 같은 2칸 들여쓰기 + 끝 줄바꿈)
export const toFileText = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
