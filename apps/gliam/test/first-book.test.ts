// 책과 세트의 파일 만들기 (이슈 #162, docs/security/security-first-book.md FB1 · FB2 · FB4 ~ FB10 · FB15 · FB16). 늘 임시 폴더의 지어낸 자료 폴더에서만 쓴다.
// 켠 API로 이어서 보는 것은 apps/core/test/first-book-api.test.ts
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BOOK_ID } from '@madeleine/db'
import { bookPlacesOf, manuscriptRoots } from '@madeleine/db/book-places'
import { USER_MARK } from '@madeleine/db/user-dir'
import { afterAll, describe, expect, it } from 'vitest'
import { readSetFolder } from '../api/sets/folder'
import { getSet, listSets, patchSetNote, postInterview, readSetList, SET_NAME_RE } from '../api/sets'
import { buildSet, parseNote } from '../api/sets/read'
import { readList, shelfSpot, swapFile, withRow, type Io, type ListKind } from '../api/make/files'
import * as make from '../api/make/make'
import { bodyOf, folderName, sameKey } from '../api/make/names'
import { aroundOf, inLine } from '../api/make/mount'
import { MakeStop } from '../api/make/stop'
import { emptySet, SAMPLE_TITLE, sampleSet } from '../api/make/texts'

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'first-book-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const posix = process.platform !== 'win32'
let n = 0
const fresh = (files: Record<string, string> = {}) => {
  const top = join(TMP, `t${n++}`)
  const dir = join(top, 'mine')
  mkdirSync(join(top, 'outside'), { recursive: true })
  mkdirSync(dir, { mode: 0o700 })
  writeFileSync(join(dir, USER_MARK), '표지')
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true, mode: 0o755 })
    writeFileSync(join(dir, f), text)
  }
  return dir
}
// 폴더 전체: 이름 → 바이트
const all = (dir: string) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => [join(e.parentPath, e.name).slice(dir.length + 1), readFileSync(join(e.parentPath, e.name), 'latin1')]))
const stop = (go: () => unknown): MakeStop => {
  try {
    go()
  } catch (e) {
    if (e instanceof Error && 'status' in e) return e as MakeStop
    throw e
  }
  throw new Error('멈추지 않았다')
}
const books = (dir: string) => JSON.parse(readFileSync(join(dir, 'writing/books/books.json'), 'utf8')) as Record<string, string>[]
const ID = '유리병-속의-항구'
type At = { given?: string | null; own?: boolean }
const around = (dir: string, { given = null, own = true }: At = {}) => aroundOf({ dir, own }, { shelf: join(dir, 'writing'), given, from: given ? 'env' : null }, [])
const makeSample = (dir: string, io?: Io, at?: At) => make.makeSample(around(dir, at), io)
const makeBook = (dir: string, title: string, at?: At) => make.makeBook(around(dir, at), title)
const makeSet = (dir: string, id: string, name: string, at?: At) => make.makeSet(around(dir, at), id, name)

describe('FB1 쓰는 자리는 Spring 하나', () => {
  const given = (top: string) => {
    const dir = join(top, 'writing')
    mkdirSync(join(dir, 'books/g'), { recursive: true })
    writeFileSync(join(dir, 'books/books.json'), '[{ "id": "g" }]')
    writeFileSync(join(dir, 'books/g/원고.md'), '내 글')
    return dir
  }
  const overlapping: [string, (dir: string, top: string) => string][] = [
    ['Spring과 같음', (dir) => (mkdirSync(join(dir, 'writing/books'), { recursive: true }), writeFileSync(join(dir, 'writing/books/books.json'), '[]'), join(dir, 'writing'))],
    ['Spring 안', (dir) => given(join(dir, 'writing/in'))],
    ['자료 폴더를 품음', (_, top) => (mkdirSync(join(top, 'books')), writeFileSync(join(top, 'books/books.json'), '[]'), top)],
    ['Spring으로 가는 고리', (dir, top) => (given(dir), symlinkSync(join(dir, 'writing'), join(top, 'link')), join(top, 'link'))],
    ['원고 폴더로 가는 Spring의 고리', (dir, top) => { const g = given(join(top, 'outside')); symlinkSync(g, join(dir, 'writing')); return g }],
  ]
  it.each(overlapping)('%s: 409, 바뀐 파일 0', (_, lay) => {
    const dir = fresh()
    const top = dirname(dir)
    const at = { given: lay(dir, top) }
    const before = all(top)
    for (const go of [() => makeSample(dir, {}, at), () => makeBook(dir, '새 책', at), () => makeSet(dir, 'g', '세트', at)]) expect([stop(go).status, all(top)]).toEqual([409, before])
  })
  it('만드는 사이에 겹치게 되어도 멈춘다', () => {
    const dir = fresh()
    const link = join(dirname(dir), 'given')
    symlinkSync(given(join(dirname(dir), 'a')), link)
    const io: Io = { at: (s, x) => { if (s === 'folder' && x === ID) (rmSync(link), symlinkSync(dir, link)) } }
    expect([stop(() => makeSample(dir, io, { given: link })).status, existsSync(join(dir, 'writing/books/books.json')), existsSync(join(dir, 'sets.json'))]).toEqual([409, false, false])
  })
  it('원고 폴더에 쓰는 함수는 API 어디에서도 부르지 않고, 파일을 쓰는 코드는 원고 폴더의 자리를 모른다', () => {
    const api = join(dirname(fileURLToPath(import.meta.url)), '../api')
    const walk = (d: string) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.ts')).map((e) => join(e.parentPath, e.name))
    const code = (f: string) => readFileSync(f, 'utf8').replace(/(^|\s)\/\/.*$/gm, '$1')
    expect([...walk(api), ...walk(join(api, '../../core-api/src'))].filter((f) => /exportCandidate/.test(code(f)))).toEqual([])
    for (const f of ['make/files.ts', 'make/make.ts', 'make/texts.ts', '../../../packages/db/src/safe-files.ts', '../../core-api/src/documents/store.ts']) expect([f, /\bgiven\b|bookPlaces|WRITING_ROOT/.test(code(join(api, f)))]).toEqual([f, false])
  })
})

describe('FB2 세트의 막이는 두 자리를 다 본다', () => {
  it('Spring 안 · 원고 폴더 안 · 둘을 품은 폴더 · 그리로 가는 고리: 읽기 · 인터뷰 · 고치기가 403. Spring이 아직 없어도. sets/<이름>은 지난다', () => {
    const dir = fresh()
    const top = dirname(dir)
    const roots = manuscriptRoots(bookPlacesOf(join(top, 'no-home'), { MADELEINE_DATA_DIR: dir, MADELEINE_WRITING_ROOT: join(top, 'given') }, { own: true }))
    expect(roots).toEqual([join(top, 'given'), join(dir, 'writing')])
    const file = join(dir, 'sets.json')
    const try3 = (path: string) => {
      writeFileSync(file, JSON.stringify([{ name: 's', path }]))
      const json = 'application/json'
      return [getSet(file, roots, 's').status, postInterview(file, roots, 's', JSON.stringify({ character: 'a', scene: 1, entries: [{ question: 'q', answer: 'a' }] }), json, true).status, patchSetNote(file, roots, 's', JSON.stringify({ path: '세트.md', base: { mtimeMs: 1, size: 1 }, fields: { title: 'x' } }), json, true).status]
    }
    expect(try3(join(dir, 'writing/books/x'))).toEqual([403, 403, 403]) // Spring이 없을 때
    mkdirSync(join(dir, 'writing/books/x'), { recursive: true })
    mkdirSync(join(top, 'given/x'), { recursive: true })
    symlinkSync(join(dir, 'writing/books/x'), join(top, 'to-shelf'))
    for (const p of [join(dir, 'writing'), join(dir, 'writing/books/x'), join(top, 'given/x'), top, dir, join(top, 'to-shelf')]) expect([p, try3(p)]).toEqual([p, [403, 403, 403]])
    mkdirSync(join(dir, 'sets/ok'), { recursive: true })
    expect(try3('sets/ok')[0]).toBe(200)
  })
})

describe('FB21 표지가 없는 자료 폴더 (작업하는 저장소)', () => {
  const bare = () => { const d = join(TMP, `t${n++}`, '.gliam'); mkdirSync(d, { recursive: true, mode: 0o755 }); writeFileSync(join(d, '내 파일'), 'x'); return d }
  it('보통 폴더면 만들고, 권한과 앞의 파일은 그대로이며 표지를 만들지 않는다. 공개판에서는 표지가 없으면 멈춘다', () => {
    const dir = bare()
    expect(stop(() => makeSample(dir)).status).toBe(409)
    const mode = statSync(dir).mode
    expect(makeSample(dir, {}, { own: false }).id).toBe(ID)
    expect([statSync(dir).mode, readFileSync(join(dir, '내 파일'), 'utf8'), existsSync(join(dir, USER_MARK))]).toEqual([mode, 'x', false])
  })
  it('없음 · 고리 · 파일 · 남이 고칠 수 있음: 409, 바뀐 것 0', () => {
    const none = join(TMP, `t${n++}`)
    const link = join(TMP, `t${n++}`)
    symlinkSync(bare(), link)
    const file = join(TMP, `t${n++}`)
    writeFileSync(file, '')
    const open = bare()
    chmodSync(open, 0o777)
    for (const d of [none, link, file, ...(posix ? [open] : [])]) expect([stop(() => makeSample(d, {}, { own: false })).status]).toEqual([409])
    expect([existsSync(none), readdirSync(link), readdirSync(open), posix ? statSync(open).mode & 0o777 : 0o777]).toEqual([false, ['내 파일'], ['내 파일'], 0o777])
  })
})

it('FB22 있는 세트의 볼트 안에는 만들지 않는다 (그리로 가는 고리도)', () => {
  for (const how of ['바로', '고리', '같은 자리']) {
    const dir = fresh()
    makeBook(dir, '책')
    const sets = join(dir, 'sets')
    mkdirSync(sets, { mode: 0o700 })
    const link = join(dirname(dir), 'link')
    symlinkSync(sets, link)
    const path = how === '바로' ? sets : how === '고리' ? link : join(sets, '새-세트')
    writeFileSync(join(dir, 'sets.json'), JSON.stringify([{ name: 'mine', path }]))
    const before = all(dir)
    expect([how, stop(() => makeSet(dir, '책', '새 세트')).status, all(dir), readdirSync(sets)]).toEqual([how, 409, before, []])
    if (how !== '같은 자리') expect([stop(() => makeSample(dir)).status, all(dir)]).toEqual([409, before])
  }
})

describe('예시 책 (FB7 · FB10)', () => {
  it('빈 폴더에서 한 번: 책 · 세트 · 목록 둘. 권한은 나만, 두 번째는 있는 것을 알린다', () => {
    const dir = fresh()
    const made = makeSample(dir)
    expect([made.id, made.existed, made.made[0].endsWith(`${ID}/manifest.json`), made.made.length]).toEqual([ID, undefined, true, 12])
    expect(books(dir)).toEqual([{ id: ID, title: SAMPLE_TITLE, status: 'drafting', version: '0.1.0', path: `books/${ID}`, manifest: 'manifest.json' }])
    expect(JSON.parse(readFileSync(join(dir, 'sets.json'), 'utf8'))).toEqual([{ name: '유리-항구-사람들', path: 'sets/유리-항구-사람들' }])
    const [set] = listSets(join(dir, 'sets.json'), [join(dir, 'writing')]).sets
    expect([set.status, set.books, set.counts]).toEqual(['ready', [ID], { characters: 2, places: 1, scenes: 2, facts: 2, sources: 1 }])
    if (posix) for (const f of made.made) expect([f, statSync(f).mode & 0o777, statSync(dirname(f)).mode & 0o777]).toEqual([f, 0o600, 0o700])
    const before = all(dir)
    expect([makeSample(dir), all(dir)]).toEqual([{ id: ID, made: [], existed: true }, before])
  })
  it('세트의 노트에 읽다 건너뛴 것이 없다', () => {
    for (const files of [sampleSet('b'), emptySet('세트', 'b')]) {
      const built = buildSet('t', [...files].map(([path, text]) => ({ path, text })))
      expect([built.warnings, built.set.books, built.set.scenes.length > 0, built.set.scenes.every((s) => s.place && s.present.length)]).toEqual([[], ['b'], true, true])
    }
  })
  const STEPS = [['write', '세트.md'], ['write', '사실/깨진 병.md'], ['folder', '유리-항구-사람들'], ['write', 'manifest.json'], ['folder', ID], ['swap', 'sets.json'], ['swapped', 'sets.json'], ['swap', 'books.json'], ['swapped', 'books.json']] as const
  const mine = { 'writing/books/books.json': '[{"id":"old","title":"옛 책","x":12345678901234567890}]\n', 'writing/books/old/원고.md': '내 글', 'sets.json': '[]' }
  it.each(STEPS)('%s %s에서 던지면: 이번에 만든 것만 사라지고 있던 파일은 그대로. 다시 누르면 된다', (step, name) => {
    for (const files of [{}, mine]) {
      const dir = fresh(files)
      const before = all(dir)
      const io: Io = { at: (s, x) => { if (s === step && x === name) throw Object.assign(new Error('/secret'), { code: 'ENOSPC' }) } }
      expect(() => makeSample(dir, io)).toThrow()
      expect(all(dir)).toEqual(before)
      expect(makeSample(dir).id).toBe(ID)
    }
  })
  it.each(STEPS)('%s %s에서 강제로 끊기면: 목록은 앞의 것 아니면 새것이고, 다시 누르면 된다', (step, name) => {
    const dir = fresh(mine)
    const child = join(dirname(fileURLToPath(import.meta.url)), 'make-child.mjs')
    expect(() => execFileSync(process.execPath, ['--no-warnings', child, dir, step, name], { stdio: 'pipe', timeout: 20_000 })).toThrow()
    const now = all(dir)
    expect([books(dir).length === 1 || books(dir).length === 2, now['writing/books/old/원고.md']]).toEqual([true, all(fresh(mine))['writing/books/old/원고.md']])
    if (books(dir).length === 1) expect(now['writing/books/books.json']).toBe(all(fresh(mine))['writing/books/books.json'])
    const again = makeSample(dir)
    expect([books(dir).filter((b) => b.title === SAMPLE_TITLE).length, again.id.startsWith(ID)]).toEqual([1, true])
    const { set } = buildSet('t', readSetFolder(readSetList(join(dir, 'sets.json')).entries.at(-1)!.dir).notes)
    expect(set.books).toEqual([again.id])
    if (existsSync(join(dir, 'writing/books', again.id, 'manifest.json'))) expect(JSON.parse(readFileSync(join(dir, 'writing/books', again.id, 'manifest.json'), 'utf8')).groups.length).toBe(2)
  }, 30_000)
  it('폴더 이름이 그사이 생기면 갈아 치우지 않는다 (빈 폴더도)', () => {
    const dir = fresh()
    const io: Io = { at: (s, x) => { if (s === 'folder' && x === ID) mkdirSync(join(dir, 'writing/books', ID)) } }
    expect(stop(() => makeSample(dir, io)).status).toBe(409)
    expect([readdirSync(join(dir, 'writing/books', ID)), existsSync(join(dir, 'sets.json')), readdirSync(join(dir, 'sets'))]).toEqual([[], false, []])
  })
})

describe('FB4 자료 폴더 안에서만', () => {
  const ways: [string, (p: string, out: string) => void][] = [
    ['밖으로 가는 고리', (p, out) => symlinkSync(out, p)],
    ['없는 곳으로 가는 고리', (p, out) => symlinkSync(join(out, 'none'), p)],
    ['보통 파일', (p) => writeFileSync(p, 'x')],
    ...(posix ? [['남이 고칠 수 있는 폴더', (p: string) => (mkdirSync(p), chmodSync(p, 0o777))] as [string, (p: string) => void]] : []),
  ]
  for (const at of ['writing', 'writing/books', 'sets'])
    it.each(ways)(`${at}가 %s: 409, 밖의 파일 변화 0`, (_, make) => {
      const dir = fresh()
      const out = join(dir, '../outside')
      writeFileSync(join(out, 'keep'), '남의 것')
      if (at === 'writing/books') mkdirSync(join(dir, 'writing'), { mode: 0o700 })
      make(join(dir, at), out)
      const before = [all(dir), all(out)]
      const e = stop(() => makeSample(dir))
      expect([e.status, e.message.includes(TMP), [all(dir), all(out)]]).toEqual([409, false, before])
    })
  it('표지가 없는 폴더 · 고리로 된 자료 폴더에는 쓰지 않는다. 옮긴 자리에는 쓴다', () => {
    const bare = join(TMP, `t${n++}`)
    mkdirSync(bare)
    writeFileSync(join(bare, 'x.txt'), '')
    expect([stop(() => makeSample(bare)).status, readdirSync(bare)]).toEqual([409, ['x.txt']])
    const link = join(TMP, `t${n++}`)
    symlinkSync(fresh(), link)
    expect([stop(() => makeSample(link)).status, readdirSync(link)]).toEqual([409, [USER_MARK]])
  })
  it('만드는 사이에 폴더가 밖으로 가는 고리로 바뀌면 멈춘다', () => {
    const dir = fresh()
    const out = join(dir, '../outside')
    const io: Io = { at: (s, x) => { if (s === 'swap' && x === 'books.json') (rmSync(join(dir, 'writing/books'), { recursive: true }), symlinkSync(out, join(dir, 'writing/books'))) } }
    expect([stop(() => makeSample(dir, io)).status, readdirSync(out)]).toEqual([409, []])
  })
})

describe('FB5 · FB6 이름', () => {
  const body = (v: unknown, type = 'application/json') => bodyOf(typeof v === 'string' ? v : JSON.stringify(v), type, 'title')
  it('한 줄 · 1 ~ 100자 · NFC. 모르는 칸과 나쁜 글자는 거절한다', () => {
    expect([body({ title: '  바람 ' }), body({ title: '바람'.normalize('NFD') }), body({ title: '가'.repeat(100) }).length, bodyOf('{}', 'application/json; charset=utf-8', null)]).toEqual(['바람', '바람', 100, ''])
    for (const v of [{}, { title: '' }, { title: '  ' }, { title: 3 }, { title: '가'.repeat(101) }, { title: 'a', path: '/x' }, { title: 'a', id: 'x' }, { title: 'a\u202Eb' }, { title: 'a\u200Bb' }, { title: '\u3164' }, { title: 'a\nb' }, { title: 'a\u0007' }, { title: 'a\u2028b' }, '{"title":"a\\ud800"}', '{"__proto__":1,"title":"a"}', '[]', 'null', '{']) expect([v, stop(() => body(v)).status]).toEqual([v, 400])
    expect([stop(() => body({ title: 'a' }, 'text/plain')).status, stop(() => bodyOf('{"title":"a"}', 'application/json', null)).status]).toEqual([400, 400])
  })
  it('id는 허락한 글자로만, 폴더 이름으로도 세트 이름으로도 선다', () => {
    const of = (t: string, used: string[] = []) => folderName(t, 'book', new Set(used.map(sameKey)))
    const cases: [string, string][] = [['바람의 지도', '바람의-지도'], ['🌊🌊', 'book'], ['CON', 'book-con'], ['nul.txt', 'nul-txt'], ['끝. ', '끝'], ['../x', 'x'], ['ㅋㅋㅋ', 'book'], ['Constructor', 'book-constructor'], ['COM0', 'book-com0'], ['lpt9', 'book-lpt9'], ['-_-', 'book'], ['바람'.normalize('NFD'), '바람']]
    for (const [t, id] of cases) expect([t, of(t)]).toEqual([t, id])
    expect(of('가'.repeat(100)).length).toBe(32)
    expect(of(`${'a'.repeat(31)} b`)).toBe('a'.repeat(31))
    expect([of('abc', ['Abc']), of('바람', ['바람'.normalize('NFD')]), of('a', ['a', 'a-2'])]).toEqual(['abc-2', '바람-2', 'a-3'])
    for (const t of [...cases.map(([t]) => t), '가'.repeat(100)]) expect([BOOK_ID.test(of(t)), SET_NAME_RE.test(of(t, [of(t)]))]).toEqual([true, true])
    expect(stop(() => of('a', ['a', ...Array.from({ length: 98 }, (_, i) => `a-${i + 2}`)])).status).toBe(409)
  })
  it('목록에 없는 폴더도 피하고, 있던 폴더는 그대로다', () => {
    const dir = fresh({ [`writing/books/${'바람'.normalize('NFD')}/원고.md`]: '내 글', 'writing/books/ABC/x.md': '' })
    expect([makeBook(dir, '바람').id, makeBook(dir, 'abc').id]).toEqual(['바람-2', 'abc-2'])
    expect(readdirSync(join(dir, 'writing/books/ABC'))).toEqual(['x.md'])
  })
  it('같은 제목의 책 · 같은 이름의 세트는 있는 것을 알린다', () => {
    const dir = fresh()
    makeBook(dir, '바람')
    makeSet(dir, '바람', '모래톱')
    const before = all(dir)
    const e = stop(() => makeBook(dir, '바람'))
    const s = stop(() => makeSet(dir, '바람', '모래톱'))
    expect([e.status, e.there, s.status, s.there, all(dir)]).toEqual([409, { id: '바람' }, 409, { id: '모래톱' }, before])
  })
})

describe('FB8 · FB9 목록 파일', () => {
  const KIND: ListKind = { file: 'books.json', key: 'id', limit: { bytes: 256 * 1024, rows: 500 } }
  const ROW = { id: 'new', title: '새 책' }
  const pretty = (indent: string, eol: string) => `[${eol}${indent}{${eol}${indent}${indent}"id": "new",${eol}${indent}${indent}"title": "새 책"${eol}${indent}}`
  const GOOD: [string, string, string][] = [
    ['두 칸 · 모르는 칸 · 큰 수 · 두 번 적은 칸', '[\n  { "id": "a", "n": 12345678901234567890, "x": 1.0, "x": 1e400 }\n]\n', '[\n  { "id": "a", "n": 12345678901234567890, "x": 1.0, "x": 1e400 },\n  {\n    "id": "new",\n    "title": "새 책"\n  }\n]\n'],
    ['빈 배열', '[]', `${pretty('  ', '\n')}\n]`],
    ['한 줄짜리', '[{"id":"a"}]\n', '[{"id":"a"}, {"id":"new","title":"새 책"}]\n'],
    ['CRLF', '[\r\n  {"id":"a"}\r\n]\r\n', '[\r\n  {"id":"a"},\r\n  {\r\n    "id": "new",\r\n    "title": "새 책"\r\n  }\r\n]\r\n'],
    ['BOM', '\uFEFF[\n  {"id":"a"}\n]', '\uFEFF[\n  {"id":"a"},\n  {\n    "id": "new",\n    "title": "새 책"\n  }\n]'],
    ['탭', '[\n\t{"id":"a"}\n]', '[\n\t{"id":"a"},\n\t{\n\t\t"id": "new",\n\t\t"title": "새 책"\n\t}\n]'],
    ['글자 속의 ]', '[\n  {"id":"a","t":"]"}\n]', '[\n  {"id":"a","t":"]"},\n  {\n    "id": "new",\n    "title": "새 책"\n  }\n]'],
  ]
  it.each(GOOD)('%s: 새 줄 말고는 바이트가 같다', (_, was, next) => expect(withRow({ bytes: Buffer.from(was) }, ROW, KIND).toString('utf8')).toBe(next))
  const rows = (k: number) => JSON.stringify(Array.from({ length: k }, (_, i) => ({ id: `b${i}` })))
  const BAD: [string, string | Uint8Array][] = [['쉼표가 틀림', '[{"id":"a"},]'], ['객체 하나', '{"id":"a"}'], ['깨진 UTF-8', Uint8Array.from([0x5b, 0xff, 0x5d])], ['빈 파일', ''], ['줄이 글자', '["a"]'], ['겹친 id', '[{"id":"a"},{"id":"a"}]'], ['500줄', rows(500)], ['256KB + 1', '[]'.padEnd(256 * 1024 + 1)]]
  it.each(BAD)('%s: 409, 바이트 그대로이고 새 폴더 0', (_, text) => {
    const dir = fresh()
    makeBook(dir, '첫 책')
    writeFileSync(join(dir, 'writing/books/books.json'), text)
    const before = all(dir)
    expect([stop(() => makeBook(dir, '둘째')).status, all(dir), readdirSync(join(dir, 'writing/books')).length]).toEqual([409, before, 2])
  })
  it('한도까지는 된다: 499줄에 하나 더', () => expect(JSON.parse(withRow({ bytes: Buffer.from(rows(499)) }, ROW, KIND).toString()).length).toBe(500))
  it('그사이 바뀌었거나 생겼으면 덮지 않는다. 있던 권한은 그대로, 되돌리기는 우리가 쓴 그대로일 때만', () => {
    const dir = realpathSync(join(fresh({ 'books.json': '[]' })))
    const to = shelfSpot({ dir, own: true }, [], 'books.json')
    const file = join(dir, 'books.json')
    chmodSync(file, 0o640)
    const was = readList(dir, KIND)
    const next = withRow(was, ROW, KIND)
    expect(stop(() => swapFile(to, was, next, KIND, { at: () => writeFileSync(file, '[ ]') })).status).toBe(409)
    expect(readFileSync(file, 'utf8')).toBe('[ ]')
    writeFileSync(file, '[]')
    const { undo } = swapFile(to, was, next, KIND)
    if (posix) expect(statSync(file).mode & 0o777).toBe(0o640)
    writeFileSync(file, '[  ]')
    undo()
    expect(readFileSync(file, 'utf8')).toBe('[  ]')
    rmSync(file)
    const none = readList(dir, KIND)
    expect(stop(() => swapFile(to, none, next, KIND, { at: () => writeFileSync(file, '내 것') })).status).toBe(409)
    expect([readFileSync(file, 'utf8'), readdirSync(dir).sort()]).toEqual(['내 것', ['books.json', USER_MARK]])
  })
  it('읽은 뒤에 폴더가 밖으로 가는 고리로 바뀌면 밖에 쓰지 않는다', () => {
    const dir = join(realpathSync(fresh()), 'books')
    const out = join(dir, '../../outside')
    mkdirSync(dir, { mode: 0o755 })
    const was = readList(dir, KIND)
    const to = shelfSpot({ dir: dirname(dir), own: true }, ['books'], 'books.json')
    rmSync(dir, { recursive: true })
    symlinkSync(out, dir)
    expect([stop(() => swapFile(to, was, withRow(was, ROW, KIND), KIND)).status, readdirSync(out)]).toEqual([409, []])
  })
  it('확인을 지난 자리가 아니면 바꾸지 않는다. 매니페스트의 자리를 만드는 함수는 write-back.ts만 부른다', () => {
    const dir = fresh({ 'books.json': '[]' })
    const was = readList(dir, KIND)
    const forged = { ...shelfSpot({ dir, own: true }, [], 'books.json') }
    expect([stop(() => swapFile(forged as never, was, Buffer.from('x'), KIND)).status, readFileSync(join(dir, 'books.json'), 'utf8')]).toEqual([409, '[]'])
    const api = join(dirname(fileURLToPath(import.meta.url)), '../api')
    const top = join(api, '../../..')
    const uses = ['apps/gliam/api', 'apps/core-api/src', 'packages/db/src', 'packages/gate/src'].flatMap((at) => readdirSync(join(top, at), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.ts') && /\bmanifestSpot\b/.test(readFileSync(join(e.parentPath, e.name), 'utf8'))).map((e) => relative(top, join(e.parentPath, e.name)).replaceAll('\\', '/')))
    expect(uses.sort()).toEqual(['apps/gliam/api/make/files.ts', 'apps/gliam/api/make/write-back.ts', 'packages/db/src/safe-files.ts']) // 뜻 · 부르는 곳 · 이름만 넘기는 곳
  })
  it('목록이 고리면 쓰지 않는다', () => {
    for (const at of ['writing/books/books.json', 'sets.json']) {
      const dir = fresh({ 'writing/books/x/y.md': '' })
      const out = join(dir, '../outside/list.json')
      writeFileSync(out, '[]')
      symlinkSync(out, join(dir, at))
      expect([stop(() => makeSample(dir)).status, readFileSync(out, 'utf8'), existsSync(join(dir, 'sets'))]).toEqual([409, '[]', false])
    }
  })
})

it('FB9 만들기와 들이기는 한 줄로 선다: 앞의 것이 끝난 뒤에 시작하고, 앞이 실패해도 이어 간다', async () => {
  const seen: string[] = []
  const job = (name: string, fail = false) => inLine(async () => {
    seen.push(`${name} 시작`)
    await new Promise((r) => setTimeout(r, 5))
    seen.push(`${name} 끝`)
    if (fail) throw new Error(name)
  })
  await Promise.allSettled([job('하나', true), job('둘')])
  expect(seen).toEqual(['하나 시작', '하나 끝', '둘 시작', '둘 끝'])
})

describe('FB15 · FB16 세트의 글과 자리', () => {
  it.each(['a"', '---', 'x: y #z', '[[노트]]', '![](http://example.invalid/a.png)', '[가, 나]', "'a", '\\'])('이름 %s: 되읽은 값이 같고 본문에는 없다', (name) => {
    for (const id of ['123', 'true', 'null']) {
      const dir = fresh()
      const made = makeSet(dir, id, name)
      const text = readFileSync(join(dir, 'sets', made.id, '세트.md'), 'utf8')
      const { fm, body, bad } = parseNote(text)
      expect([fm, bad, text.includes(`- "${id}"`)]).toEqual([{ type: 'set', title: name, books: [id] }, 0, true])
      if (name.length > 3) expect(body).not.toContain(name)
      expect(readdirSync(join(dir, 'sets', made.id)).sort()).toEqual(['세트.md', '인물', '장소', '장면'].sort())
    }
  })
  it('폴더를 통째로 베끼면 새 자리의 세트를 읽는다. sets/<이름> 밖의 상대 경로는 버린다', () => {
    const dir = fresh()
    makeSample(dir)
    const moved = join(dir, '../moved')
    cpSync(dir, moved, { recursive: true })
    expect(readSetList(join(moved, 'sets.json')).entries.map((e) => e.dir)).toEqual([join(moved, 'sets/유리-항구-사람들')])
    const file = join(dir, 'sets.json')
    writeFileSync(file, JSON.stringify([`sets/../${'writing'}`, '../x', 'sets/a/b', 'sets/', 'sets/.x', 'a', 'sets\\a', join(dir, 'abs'), 'sets/ok'].map((path, i) => ({ name: `s${i}`, path }))))
    expect(readSetList(file)).toEqual({ from: 'file', dropped: 7, entries: [{ name: 's7', dir: join(dir, 'abs') }, { name: 's8', dir: join(dir, 'sets/ok') }] })
  })
})
