// 책 목록(books.json)과 글 목록(매니페스트)을 DB에 닿기 전에 본다 (docs/security/security-first-book.md FB8 · FB12 · FB13). 순수 함수다.
// 글에는 칸의 자리(groups[2].posts[5].title)까지만 싣는다 — 파일의 값 · 경로 · 오류 글은 싣지 않는다 (FB14)
import { EditError } from './edit-error.ts'
import type { Json, JsonObject } from './writing.ts'

// edits = 이 책에 안 들어간 고침 · clash = 같은 id의 책이 두 자리에 있고 안 들어간 고침이 있음 · list = 책 목록 파일 · file = 글 목록 파일
export type StopWhy = 'edits' | 'clash' | 'list' | 'file'
// message는 화면에 보여도 되는 글이다. long은 터미널에만 (고친 값이 들어 있다)
export class ImportStop extends EditError {
  why: StopWhy
  long?: string
  after?: string // 파일에 적은 뒤에 멈췄을 때의 글: “바뀐 것은 없다”가 맞지 않는다 (security-book-drift.md BD15)
  constructor(why: StopWhy, message: string, more: { long?: string; after?: string } = {}) {
    super(409, message)
    this.why = why
    Object.assign(this, more)
  }
}

export const BOOK_LIST_LIMIT = { bytes: 256 * 1024, rows: 500 }
export const MANIFEST_MAX = 4 * 1024 * 1024
export const MANIFEST_DEPTH = 64
export const MANIFEST_GROUPS = 500
export const MANIFEST_POSTS = 5000

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v)

// Windows의 편집기는 앞에 BOM을 붙이기도 한다
export const parseJson = (text: string): Json => JSON.parse(text.replace(/^\uFEFF/, '')) as Json

// 목록 파일의 바이트 → 글과 줄. UTF-8 · JSON · 배열 · 줄마다 객체 · 겹친 이름 없음. 틀리면 까닭 한 줄을 던진다
export function parseListFile(bytes: Uint8Array, what: string, key: string, limit: { bytes: number; rows: number }): { text: string; rows: JsonObject[] } {
  const stop = (why: string) => new ImportStop('list', `${what}: ${why}`)
  if (bytes.length > limit.bytes) throw stop(`${limit.bytes / 1024}KB를 넘는다`)
  let text: string
  let json: Json
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    json = parseJson(text)
  } catch {
    throw stop('JSON으로 읽지 못했다. 쉼표와 따옴표를 보고, UTF-8로 저장했는지 본다')
  }
  if (!Array.isArray(json)) throw stop('[ … ] 꼴의 목록이 아니다')
  if (json.length > limit.rows) throw stop(`${limit.rows}줄을 넘는다`)
  const seen = new Set<string>()
  for (const [i, row] of json.entries()) {
    if (!isObject(row)) throw stop(`[${i}]이 { … } 꼴이 아니다`)
    const id = row[key]
    if (typeof id !== 'string') throw stop(`[${i}].${key}가 글자가 아니다`)
    if (seen.has(id.normalize('NFC'))) throw stop(`[${i}].${key}가 앞의 줄과 같다`)
    seen.add(id.normalize('NFC'))
  }
  return { text, rows: json as JsonObject[] }
}

// DB가 담는 날짜: 연도 1 ~ 9999
const isDay = (s: string) => {
  const year = new Date(s).getUTCFullYear() // 날짜가 아니면 NaN
  return year >= 1 && year <= 9999
}

type Kind = 'text' | 'int' | 'bool' | 'texts' | 'object'
const KINDS: Record<Kind, [says: string, ok: (v: unknown) => boolean]> = {
  text: ['글자', (v) => typeof v === 'string'],
  int: ['정수', (v) => Number.isInteger(v) && Math.abs(v as number) <= 2147483647],
  bool: ['true · false', (v) => typeof v === 'boolean'],
  texts: ['글자의 목록', (v) => Array.isArray(v) && v.every((x) => typeof x === 'string')],
  object: ['{ … } 꼴', isObject],
}
const of = (kind: Kind, ...names: string[]): [string, Kind][] => names.map((n) => [n, kind])
const BOOK = of('text', 'id', 'title', 'status', 'version', 'path', 'manifest')
const MANIFEST = [...of('text', 'title', 'credit', 'description'), ...of('object', 'source')]
const GROUP = [...of('text', 'title', 'kind', 'slug', 'url', 'description'), ...of('bool', 'include')]
const POST = [...of('text', 'key', 'title', 'file', 'authorship', 'authorshipHint', 'description'), ...of('int', 'episode'), ...of('bool', 'aiMarked'), ...of('texts', 'authorParts'), ...of('object', 'brunch', 'correction', 'checks')]

// 아는 칸은 비었거나(null) 그 형이어야 한다
function checkFields(row: JsonObject, fields: [string, Kind][], at: string, stop: (why: string) => Error) {
  for (const [name, kind] of fields) {
    const v = Object.hasOwn(row, name) ? row[name] : null
    if (v !== null && !KINDS[kind][1](v)) throw stop(`${at}${name}: ${KINDS[kind][0]}여야 한다`)
  }
}

// DB가 담지 못하거나 조용히 바꾸는 것: \u0000 · 짝 없는 반쪽 글자 · __proto__ 칸
// eslint-disable-next-line no-control-regex
const BAD_TEXT = /\u0000|[\uD800-\uDFFF]/u
function checkValues(v: Json, at: string, stop: (why: string) => Error) {
  if (typeof v === 'string' && BAD_TEXT.test(v)) throw stop(`${at}: 담을 수 없는 글자가 있다`)
  if (typeof v !== 'object' || v === null) return
  if (Array.isArray(v)) return v.forEach((x, i) => checkValues(x, `${at}[${i}]`, stop))
  for (const [k, x] of Object.entries(v)) {
    if (k === '__proto__' || BAD_TEXT.test(k)) throw stop(`${at || '맨 위'}: 쓸 수 없는 칸 이름이 있다`)
    // 모르는 칸의 이름은 파일의 값이다 → 자리에는 영문 이름만
    checkValues(x, `${at}${at && '.'}${/^[A-Za-z]{1,30}$/.test(k) ? k : '(칸)'}`, stop)
  }
}

// 푼 뒤에 세면 늦다 — 글에서 먼저 센다
function depthOf(text: string): number {
  let now = 0
  let most = 0
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '\\') i++
      else if (c === '"') quoted = false
    } else if (c === '"') quoted = true
    else if (c === '{' || c === '[') most = Math.max(most, ++now)
    else if (c === '}' || c === ']') now--
  }
  return most
}

// 들여올 때의 책 목록: 줄의 꼴에 더해 id와 아는 칸까지
export function checkBooks(bytes: Uint8Array, bookId: RegExp): JsonObject[] {
  const stop = (why: string) => new ImportStop('list', `books.json: ${why}`)
  const { text, rows } = parseListFile(bytes, 'books.json', 'id', BOOK_LIST_LIMIT)
  if (depthOf(text) > MANIFEST_DEPTH) throw stop(`겹침이 ${MANIFEST_DEPTH}단을 넘는다`)
  rows.forEach((row, i) => {
    if (!bookId.test(row.id as string)) throw stop(`[${i}].id는 글자 · 숫자 · - · _ 만 쓴다`)
    checkFields(row, BOOK, `[${i}].`, stop)
    checkValues(row, `[${i}]`, stop)
  })
  return rows
}

export function checkManifest(text: string): JsonObject {
  const stop = (why: string) => new ImportStop('file', `글 목록 파일: ${why}`)
  if (depthOf(text) > MANIFEST_DEPTH) throw stop(`겹침이 ${MANIFEST_DEPTH}단을 넘는다`)
  let json: Json
  try {
    json = parseJson(text)
  } catch {
    throw stop('JSON으로 읽지 못했다. 쉼표와 따옴표를 보고, UTF-8로 저장했는지 본다')
  }
  if (!isObject(json)) throw stop('{ … } 꼴이 아니다')
  checkFields(json, MANIFEST, '', stop)
  const groups = json.groups
  if (!Array.isArray(groups)) throw stop('groups: [ … ] 꼴의 목록이어야 한다')
  if (groups.length > MANIFEST_GROUPS) throw stop(`묶음이 ${MANIFEST_GROUPS}개를 넘는다`)
  const keys = new Set<string>()
  let count = 0
  groups.forEach((g, gi) => {
    const at = `groups[${gi}]`
    if (!isObject(g)) throw stop(`${at}: { … } 꼴이 아니다`)
    checkFields(g, GROUP, `${at}.`, stop)
    const posts = Object.hasOwn(g, 'posts') ? g.posts : []
    if (!Array.isArray(posts)) throw stop(`${at}.posts: [ … ] 꼴의 목록이어야 한다`)
    if ((count += posts.length) > MANIFEST_POSTS) throw stop(`글이 ${MANIFEST_POSTS}편을 넘는다`)
    posts.forEach((p, pi) => {
      const here = `${at}.posts[${pi}]`
      if (!isObject(p)) throw stop(`${here}: { … } 꼴이 아니다`)
      checkFields(p, POST, `${here}.`, stop)
      if (typeof p.key !== 'string' || !p.key) throw stop(`${here}.key: 글마다 다른 이름을 적는다`)
      if (keys.has(p.key)) throw stop(`${here}.key: 앞의 글과 같다`)
      keys.add(p.key)
      const brunch = isObject(p.brunch) ? p.brunch : {}
      if (typeof brunch.no === 'number' && !KINDS.int[1](brunch.no)) throw stop(`${here}.brunch.no: 정수여야 한다`)
      if (typeof brunch.published === 'string' && !isDay(brunch.published)) throw stop(`${here}.brunch.published: 날짜로 읽지 못했다`)
    })
  })
  checkValues(json, '', stop)
  return json
}
