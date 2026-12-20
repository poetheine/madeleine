// 세트를 책 아래로 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4절 · 7절 걸음 1): 세트 노트의 books 칸 · 응답에 원고 경로 0 · 세트와 책 맞추기 · 세트의 주소 둘.
// 책 id · 세트 글은 모두 지어낸 것. 쓰는 시험은 임시 폴더에서만
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildMockSet, parseArgs, RefuseError, writeSet } from './fixtures/mock-set.mjs'
import { getSet, listSets } from '../api/sets'
import { buildSet } from '../api/sets/read'
import { setsOfBook, unboundSets, unknownBooks } from '../src/entities/character-set/model/books'
import { sceneAt } from '../src/entities/character-set/model/select'
import type { SetSummary } from '../src/entities/character-set/model/types'
import { bookPath, postsPath, setPath, writerPath, writerPlace } from '../src/shared/lens'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toThrow: (x?: unknown) => void }
declare const afterEach: (fn: () => void) => void

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})
const noteOf = (line: string) => [{ path: '세트.md', text: `---\ntype: set\ntitle: 시험\n${line}\n---\n` }]
const booksOf = (line: string) => {
  const { set, warnings } = buildSet('t', noteOf(line))
  return { books: set.books, warnings: warnings.length }
}

describe('세트 노트의 books 칸', () => {
  it('한 줄 목록 · 블록 목록 · 글 한 줄 · 칸 없음 · 빈 칸', () => {
    expect(booksOf('books: [wind-map, winter-notes]')).toEqual({ books: ['wind-map', 'winter-notes'], warnings: 0 })
    expect(booksOf('books:\n  - wind-map\n  - "winter-notes"')).toEqual({ books: ['wind-map', 'winter-notes'], warnings: 0 })
    expect(booksOf('books: wind-map')).toEqual({ books: ['wind-map'], warnings: 0 })
    expect(booksOf('era: 옛날')).toEqual({ books: [], warnings: 0 })
    expect(booksOf('books:')).toEqual({ books: [], warnings: 0 })
    expect(buildSet('t', []).set.books).toEqual([]) // 세트 노트가 없는 볼트
  })
  it('겹친 값은 하나로, 빈 값은 빼고 적힌 차례로', () => expect(booksOf('books: [b, "", a, b, " "]')).toEqual({ books: ['b', 'a'], warnings: 0 }))
  it('책 id로 쓸 수 없는 값은 몇이든 경고 한 줄 — 적힌 값(원고 경로일 수 있다)은 싣지 않는다', () => {
    const { set, warnings } = buildSet('t', noteOf('books: [wind-map, /srv/someone/writing/books/x, ../up, "[[책]]", "두 낱말"]'))
    expect(set.books).toEqual(['wind-map'])
    expect(warnings.map((w) => w.path)).toEqual(['세트.md'])
    expect(/someone|writing|\.\.|\[\[/.test(JSON.stringify({ set, warnings }))).toBe(false)
  })
})

// 세트 넷: 책 둘이 씀 · 책 하나 · 책 없음 · 모르는 책 / 원고 자리 안의 세트 하나
function world() {
  const t = realpathSync(mkdtempSync(join(tmpdir(), 'gliam-set-books-')))
  temps.push(t)
  const writing = join(t, 'writing')
  mkdirSync(writing)
  const put = (name: string, books: string[] | undefined, dir = join(t, 'sets', name)) => (writeSet(dir, buildMockSet({ books })), { name, path: dir })
  const file = join(t, 'sets.json')
  writeFileSync(file, JSON.stringify([put('both', ['wind-map', 'winter-notes']), put('one', ['wind-map']), put('free', undefined), put('ghost', ['no-such-book']), put('inside', ['wind-map'], join(writing, 'inside'))]))
  return { t, file, writing, roots: [writing] }
}
const KNOWN = ['wind-map', 'winter-notes', 'empty-book']
const names = (sets: SetSummary[]) => sets.map((s) => s.name)

describe('세트와 책 맞추기 — 응답에서 화면까지', () => {
  it('세트 하나를 책 둘에 묶으면 둘 다에 있고, 두 응답의 books가 같다', () => {
    const w = world()
    const { sets } = listSets(w.file, w.roots)
    expect(names(setsOfBook(sets, 'wind-map'))).toEqual(['both', 'one'])
    expect(names(setsOfBook(sets, 'winter-notes'))).toEqual(['both'])
    expect(names(setsOfBook(sets, 'empty-book'))).toEqual([])
    for (const s of sets.filter((x) => x.status === 'ready')) {
      const one = getSet(w.file, w.roots, s.name)
      expect(one.status === 200 && one.body.set.books).toEqual(s.books)
    }
  })
  it('책 안에도 묶이지 않은 목록에도 없는 세트는 없다 — 책 없음 · 모르는 책 · 막힌 세트는 묶이지 않은 쪽', () => {
    const w = world()
    const { sets } = listSets(w.file, w.roots)
    expect(names(unboundSets(sets, KNOWN))).toEqual(['free', 'ghost', 'inside'])
    expect(unknownBooks(['wind-map', 'no-such-book'], KNOWN)).toEqual(['no-such-book'])
    const reachable = new Set([...KNOWN.flatMap((b) => names(setsOfBook(sets, b))), ...names(unboundSets(sets, KNOWN))])
    expect([...reachable].sort()).toEqual(names(sets).sort())
  })
  it('아는 책과 모르는 책을 함께 적은 세트는 아는 책에 선다', () => {
    const s = { name: 'mixed', status: 'ready', reason: '', title: '', books: ['wind-map', 'no-such-book'], counts: null } as SetSummary
    expect([setsOfBook([s], 'wind-map').length, unboundSets([s], KNOWN).length]).toEqual([1, 0])
  })
  it('응답에 원고 경로 0 · 막힌 세트의 books는 빈다 (노트를 읽지 않는다)', () => {
    const w = world()
    const list = listSets(w.file, w.roots)
    const text = JSON.stringify([list, ...list.sets.map((s) => getSet(w.file, w.roots, s.name).body)])
    for (const needle of [w.writing, w.t, 'books.json', '/books/']) expect([needle, text.includes(needle)]).toEqual([needle, false])
    expect(list.sets.find((s) => s.name === 'inside')?.books).toEqual([])
  })
  it('세트 코드는 책 목록을 읽지 않는다 — books.json · 책 읽기 모듈의 이름이 코드에 없다', () => {
    for (const f of ['sets.ts', 'sets/read.ts', 'sets/folder.ts', 'sets/edit.ts', 'sets/interview.ts']) {
      const code = readFileSync(fileURLToPath(new URL(`../api/${f}`, import.meta.url)), 'utf8').replace(/(^|\s)\/\/.*$/gm, '$1')
      expect([f, /books\.json|BOOKS_|readBooks|['"]@madeleine\/db['"]|\.\/books/.test(code)]).toEqual([f, false])
    }
  })
})

describe('세트의 주소 둘', () => {
  it('책을 주면 책 안, 안 주면 책 밖 — 앞머리는 writerPath', () => {
    expect([setPath(), setPath(undefined, 'mock'), setPath(undefined, 'mock', 'sheet')]).toEqual(['/set', '/set/mock', '/set/mock/sheet'].map(writerPath))
    expect([setPath('b'), setPath('b', 'mock', ''), setPath('b', 'mock', 'sheet')]).toEqual(['/books/b/set', '/books/b/set/mock', '/books/b/set/mock/sheet'].map(writerPath))
  })
  it('주소 → 어느 책 · 어느 세트: 만든 주소를 그대로 되읽는다 (한글 이름 · 대소문자)', () => {
    for (const bookId of [undefined, 'wind-map', '바람'])
      for (const view of ['', 'matrix', 'sheet', 'hotseat', 'relations'])
        expect(writerPlace(setPath(bookId, '모래톱', view))).toEqual({ ...(bookId && { bookId }), set: { name: '모래톱', view } })
    expect(writerPlace(setPath('b'))).toEqual({ bookId: 'b', set: { view: '' } })
    expect(writerPlace(writerPath('/Books/b/Set/x'))).toEqual({ bookId: 'b', set: { name: 'x', view: '' } })
  })
  it('책 화면 · 글 화면은 책 안, 책 목록 · 브런치 · 오늘은 책 밖', () => {
    expect([writerPlace(writerPath('/books/b')), writerPlace(writerPath('/books/b/posts/brunch/1'))]).toEqual([{ bookId: 'b', at: 'main' }, { bookId: 'b', at: 'posts' }])
    expect([writerPlace(postsPath('b')), writerPlace(bookPath('바람')), writerPlace(writerPath('/books/b/cooking'))]).toEqual([{ bookId: 'b', at: 'posts' }, { bookId: '바람', at: 'main' }, { bookId: 'b' }])
    for (const p of ['/books', '/books/', '/brunch/x', '/today', '/settings']) expect([p, writerPlace(writerPath(p))]).toEqual([p, {}])
    expect(writerPlace('/cns/ceo/company')).toEqual({})
    expect(writerPlace(writerPath('/books/%E0%A4%A')).bookId).toBe('%E0%A4%A') // 깨진 퍼센트에 화면이 죽지 않는다
  })
  it('?scene=이 고른 장면: 있는 순서면 그것, 없거나 틀리면 첫 장면', () => {
    const { scenes } = buildSet('m', [...buildMockSet()].filter(([k]) => k.startsWith('장면/')).map(([path, text]) => ({ path, text }))).set
    expect([sceneAt(scenes, '3'), sceneAt(scenes, null), sceneAt(scenes, '99'), sceneAt(scenes, 'x')].map((s) => s?.order)).toEqual([3, 1, 1, 1])
    expect(sceneAt([], '1')).toBe(undefined)
  })
})

describe('mock-set의 --books', () => {
  it('주면 세트 노트에만 칸이 생기고, 안 주면 모든 파일이 글자까지 전과 같다', () => {
    const plain = buildMockSet()
    const bound = buildMockSet({ books: ['wind-map', 'winter-notes'] })
    expect([...bound].filter(([k, v]) => plain.get(k) !== v).map(([k]) => k)).toEqual(['세트.md'])
    expect(bound.get('세트.md')?.replace('books: [wind-map, winter-notes]\n', '')).toBe(plain.get('세트.md'))
    expect(parseArgs(['--books', 'wind-map, winter-notes']).books).toEqual(['wind-map', 'winter-notes'])
    expect(() => parseArgs(['--books'])).toThrow(RefuseError)
  })
})
