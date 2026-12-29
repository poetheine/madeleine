// 파일에서 다시 들이기 (이슈 #162, docs/security/security-first-book.md FB11 ~ FB13). 책 · 글은 지어낸 것이고 파일은 임시 폴더, DB는 메모리의 내장 DB다
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ImportStop, MANIFEST_MAX } from '../../../packages/db/src/book-check'
import { openByBook, updatePost } from '../../../packages/db/src/edit'
import { exportBook, exportManifest, importBook, manifestStates, roundtripOf } from '../../../packages/db/src/manifest'
import { hashOf, readBooks } from '../../../packages/db/src/writing'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'book-import-')))
const places = { shelf: join(TMP, 'shelf'), given: TMP, from: 'env' as const }
const at = { dir: join(TMP, 'books'), file: join(TMP, 'books', 'books.json') }
const SECRET = 'canary-q7z'
type Obj = Record<string, unknown>
const line = (id: string, over: Obj = {}) => ({ id, title: `책 ${id}`, status: 'drafting', version: '0.1.0', path: `books/${id}`, manifest: 'manifest.json', ...over })
const post = (key: string, over: Obj = {}) => ({ key, title: `글 ${key}`, episode: 1, file: null, authorship: 'author', checks: { facts: null, metaphor: null }, description: null, ...over })
const manifest = (key: string, over: Obj = {}) => ({ title: '묶음집', groups: [{ title: '하나', kind: 'magazine', slug: 'one', url: null, include: true, posts: [post(key)] }], ...over })
const list = (...rows: unknown[]) => writeFileSync(at.file, JSON.stringify(rows, null, 2))
const put = (id: string, text: string | Uint8Array | object) => {
  mkdirSync(join(at.dir, id), { recursive: true })
  writeFileSync(join(at.dir, id, 'manifest.json'), typeof text === 'string' || text instanceof Uint8Array ? text : JSON.stringify(text))
}

describe.each(LABS)('$name', (lab) => {
  let lived: LabDb
  beforeAll(async () => {
    lived = await openLab(lab, 'book_import')
    await lived.apply(TAGS)
  }, 60_000)
  afterAll(async () => {
    await lived?.drop()
    rmSync(TMP, { recursive: true, force: true })
  })
  const db = () => lived.owner.db
  const take = (id: string, force = false) => importBook(db(), id, places, { force })
  const counts = async () => {
    const rows = (await db().execute(sql`select (select count(*)::int from writer.books) b, (select count(*)::int from writer.manifests) m, (select count(*)::int from writer.groups) g, (select count(*)::int from writer.posts) p, (select count(*)::int from writer.edits) e, (select count(*)::int from writer.edits where settled_at is null) o`)) as unknown as { rows?: Obj[] }
    return Object.values((rows.rows ?? (rows as unknown as Obj[]))[0])
  }
  const stopped = (id: string, force = false) =>
    take(id, force).then(
      () => { throw new Error('멈추지 않았다') },
      (e: unknown) => { if (!(e instanceof ImportStop)) throw e; return e },
    )
  beforeEach(async () => {
    await db().execute(sql`truncate writer.books cascade`)
    rmSync(at.dir, { recursive: true, force: true })
    put('a', manifest('a-1'))
    put('b', manifest('b-1'))
    list(line('a'), line('b'))
    await take('a')
    await take('b')
  })

  const seen = () => manifestStates(db(), readBooks(places).books)

  describe('FB11 들이는 책 말고는 지우지 않는다', () => {
    it.each([false, true])('목록에서 줄을 빼거나 id를 바꾼 뒤 남은 책을 들여도(force %s) 빠진 책의 사본과 고침이 그대로다', async (force) => {
      await updatePost(db(), 'b', 'b-1', { description: SECRET })
      const copy = [await exportBook(db(), 'b'), await exportManifest(db(), 'b')]
      put('b2', manifest('b-1'))
      for (const rows of [[line('a')], [line('a'), line('b2')]]) {
        list(...rows)
        await take('a', force)
        expect([await exportBook(db(), 'b'), await exportManifest(db(), 'b'), [...(await openByBook(db()))].map(([id, open]) => [id, open.length])]).toEqual([...copy, [['b', 1]]])
      }
      // 빠진 책은 목록의 상태에 나오지 않는다
      expect(Object.keys(await seen())).toEqual(['a'])
    })
    it('이 책의 안 들어간 고침: 멈추고, 화면에 낼 글에는 개수와 칸 이름만. 파일에 적으면 들어간다', async () => {
      await updatePost(db(), 'a', 'a-1', { description: SECRET, checks: { facts: 'agree' } })
      const e = await stopped('a')
      expect([e.why, e.message.includes('2칸'), e.message.includes('메모 · 사실 점검'), e.message.includes(SECRET), e.long!.includes(SECRET), e.long!.includes('--candidate')]).toEqual(['edits', true, true, false, true, true])
      put('a', { ...manifest('a-1'), groups: [{ title: '하나', kind: 'magazine', slug: 'one', url: null, include: true, posts: [post('a-1', { description: SECRET, checks: { facts: 'agree', metaphor: null } })] }] })
      expect(await take('a')).toMatchObject({ filed: 2, dropped: 0 })
    })
  })

  describe('FB12 읽는 것을 좁힌다', () => {
    const deep = (n: number) => `{"groups":[],"x":${'['.repeat(n - 1)}${']'.repeat(n - 1)}}`
    const one = (over: Obj) => manifest('a-1', { groups: [{ title: '하나', kind: 'magazine', slug: 'one', posts: [post('a-1', over)] }] })
    const BAD: [string, string | object, string][] = [
      ['빈 객체', {}, 'groups'],
      ['배열', [], '{ … }'],
      ['깨진 JSON', `{"groups": [], "${SECRET}" }`, 'JSON'],
      ['groups가 글자', { groups: SECRET }, 'groups'],
      ['묶음이 글자', { groups: [SECRET] }, 'groups[0]'],
      ['posts가 글자', { groups: [{ posts: SECRET }] }, 'groups[0].posts'],
      ['묶음 501', { groups: Array.from({ length: 501 }, () => ({ posts: [] })) }, '500'],
      ['글 5001', { groups: [{ posts: Array.from({ length: 5001 }, (_, i) => ({ key: `k${i}` })) }] }, '5000'],
      ['같은 key 둘', { groups: [{ posts: [post('a-1')] }, { posts: [post('a-1')] }] }, 'groups[1].posts[0].key'],
      ['key 없음', { groups: [{ posts: [{ title: 'x' }] }] }, 'groups[0].posts[0].key'],
      ['제목이 수', one({ title: 3 }), 'groups[0].posts[0].title'],
      ['회차가 소수', one({ episode: 1.5 }), 'groups[0].posts[0].episode'],
      ['틀린 날짜', one({ brunch: { no: 1, published: `${SECRET}` } }), 'brunch.published'],
      ['연도 0', one({ brunch: { published: '0000-01-01' } }), 'groups[0].posts[0].brunch.published'],
      ['연도 10000', one({ brunch: { published: '+010000-01-01' } }), 'groups[0].posts[0].brunch.published'],
      ['번호가 큼', one({ brunch: { no: 1e12 } }), 'brunch.no'],
      ['깊이 65', deep(65), '64'],
      ['4MB + 1', `{"groups":[]}${' '.repeat(MANIFEST_MAX - 12)}`, '4MB'],
      ['\\u0000', one({ title: 'x\u0000' }), 'title'],
      ['모르는 칸의 짝 없는 반쪽 글자', '{"groups":[],"x":"\\ud800"}', '글자'],
      ['__proto__ 칸', '{"groups":[],"x":{"__proto__":1}}', '칸 이름'],
    ]
    it.each(BAD)('%s: 멈추고 앞의 사본이 그대로', async (_, text, where) => {
      const before = [await counts(), await exportManifest(db(), 'a')]
      put('a', text)
      const e = await stopped('a')
      expect([e.why, e.message.includes(where), e.message.includes(SECRET), e.message.includes(TMP)]).toEqual(['file', true, false, false])
      expect([await counts(), await exportManifest(db(), 'a')]).toEqual(before)
    })
    const BAD_LIST: [string, string | Uint8Array, string][] = [
      ['객체 하나', JSON.stringify(line('a')), '목록'],
      ['쉼표가 틀림', '[{"id":"a"},]', 'JSON'],
      ['빈 파일', '', 'JSON'],
      ['깨진 UTF-8', Uint8Array.from([0x5b, 0x22, 0xff, 0x22, 0x5d]), 'JSON'],
      ['줄이 글자', JSON.stringify([line('a'), SECRET]), '[1]'],
      ['겹친 id', JSON.stringify([line('a'), line('a')]), '[1].id'],
      ['쓸 수 없는 id', JSON.stringify([line('a'), line('../x')]), '[1].id'],
      ['제목이 수', JSON.stringify([line('a', { title: 3 })]), '[0].title'],
      ['501줄', JSON.stringify(Array.from({ length: 501 }, (_, i) => ({ id: i ? `b${i}` : 'a' }))), '500'],
      ['256KB + 1', JSON.stringify([line('a')]).padEnd(256 * 1024 + 1), '256KB'],
    ]
    it.each(BAD_LIST)('책 목록 — %s: 멈추고 DB가 그대로', async (_, text, where) => {
      const before = await counts()
      writeFileSync(at.file, text)
      const e = await stopped('a')
      expect([e.why, e.message.includes(where), e.message.includes(SECRET)]).toEqual(['list', true, false])
      expect(await counts()).toEqual(before)
    })
    it('날짜의 양 끝 · 칸이 다 찬 글 5,000편이 한 묶음에 있어도 들어가고 차례가 그대로다', async () => {
      for (const published of ['0001-01-01T00:00:00Z', '9999-12-31T00:00:00Z']) {
        put('a', one({ brunch: { published } }))
        await take('a')
      }
      const full = (i: number) => ({ ...post(`k${i}`), brunch: { no: i, url: 'u', published: '2026-01-01T00:00:00Z' }, authorshipHint: 'x', authorParts: ['가'], aiMarked: false, correction: { approved: null }, description: 'd', odd: 1 })
      const m = { groups: [{ slug: 'one', posts: Array.from({ length: 5000 }, (_, i) => full(i)) }] }
      put('a', m)
      expect((await take('a')).posts).toBe(5000)
      expect(JSON.stringify(await exportManifest(db(), 'a')) === JSON.stringify(m)).toBe(true)
    }, 60_000)
    it('한도까지는 된다: 깊이 64 · 4MB · BOM과 CRLF. 지문은 파일의 글 그대로로 잰다', async () => {
      put('a', deep(64))
      await take('a')
      put('a', `{"groups":[]}${' '.repeat(MANIFEST_MAX - 13)}`)
      await take('a')
      const text = `\uFEFF${JSON.stringify(manifest('a-1'), null, 2).replaceAll('\n', '\r\n')}`
      put('a', text)
      writeFileSync(at.file, `\uFEFF${JSON.stringify([line('a'), line('b')])}`)
      expect((await take('a')).hash).toBe(hashOf(text))
      expect((await seen()).a.fresh).toBe(true)
      put('a', '{ 고치는 중')
      expect((await seen()).a.fresh).toBe(false) // 틀린 파일에도 목록은 선다
    })
  })

  it('FB13 자바스크립트가 쓰는 이름의 칸과 id도 값이 남는다', async () => {
    const odd = { constructor: 1, toString: 'x', hasOwnProperty: [1], valueOf: null }
    const m = { ...odd, title: '묶음집', groups: [{ ...odd, slug: 'one', posts: [{ ...odd, key: 'constructor' }] }] }
    put('constructor', m)
    list({ ...line('constructor'), ...odd }, line('a'), line('b'))
    await take('constructor')
    expect(JSON.stringify(await exportManifest(db(), 'constructor'))).toBe(JSON.stringify(m))
    expect(JSON.stringify(await exportBook(db(), 'constructor'))).toBe(JSON.stringify({ ...line('constructor'), ...odd }))
    expect(Object.hasOwn(await seen(), 'constructor')).toBe(true)
  })

  it('맨 위의 set (이슈 #218): 정확히 false만 읽고, 어떤 값이어도 들어오고 글자까지 같다. 자리와 안쪽 차례도 그대로', async () => {
    const same = async (m: object) => {
      put('a', `${JSON.stringify(m, null, 2)}\n`)
      await take('a')
      return [(await seen()).a.noSet, ...(await roundtripOf(db(), 'a', places)).map(([, file, out]) => file === out)]
    }
    const { title, groups } = manifest('a-1')
    for (const set of [false, true, null, 3, 0, 'false', '', [false], { show: ['matrix', 'cards'], words: { scene: '절', character: '읽는 이' }, 0: false }]) {
      const read = set === false ? true : undefined
      for (const m of [{ set, title, groups }, { title, set, groups }, { title, groups, set }]) expect([set, await same(m)]).toEqual([set, [read, true, true]])
    }
    // 다른 깊이의 set · 다른 이름은 읽지 않는다
    expect(await same({ title, Set: false, source: { set: false }, groups: [{ ...groups[0], set: false }] })).toEqual([undefined, true, true])
    expect(await same({ title, groups })).toEqual([undefined, true, true])
    expect((await seen()).b.noSet).toBeUndefined()
  })

  it('Spring의 책이면 터미널의 글도 화면의 “고친 것을 파일에 적기”를 가리킨다', async () => {
    mkdirSync(join(places.shelf, 'books/s'), { recursive: true })
    writeFileSync(join(places.shelf, 'books/books.json'), JSON.stringify([line('s')]))
    writeFileSync(join(places.shelf, 'books/s/manifest.json'), JSON.stringify(manifest('s-1')))
    await take('s')
    await updatePost(db(), 's', 's-1', { description: 'x' })
    const e = await stopped('s')
    expect([e.long!.includes('고친 것을 파일에 적기'), /--candidate|manifest:apply/.test(e.long!), e.message.includes('고친 것을 파일에 적기')]).toEqual([true, false, true])
    rmSync(places.shelf, { recursive: true })
  })

  it('FB23 들인 책만 견준다: Spring에 책이 있거나 사본이 남아 있어도 같다', async () => {
    const pretty = (id: string, v: object) => put(id, `${JSON.stringify(v, null, 2)}\n`)
    pretty('a', manifest('a-1'))
    await take('a')
    const same = async (id: string) => (await roundtripOf(db(), id, places)).map(([, file, out]) => file === out)
    expect(await same('a')).toEqual([true, true])
    mkdirSync(join(places.shelf, 'books/s'), { recursive: true })
    writeFileSync(join(places.shelf, 'books/books.json'), JSON.stringify([line('s')]))
    writeFileSync(join(places.shelf, 'books/s/manifest.json'), `${JSON.stringify(manifest('s-1'), null, 2)}\n`)
    await take('s')
    list(line('a')) // b의 사본이 남는다
    expect([await same('a'), await same('s')]).toEqual([[true, true], [true, true]])
    await updatePost(db(), 'a', 'a-1', { description: 'x' })
    expect(await same('a')).toEqual([true, false])
    rmSync(places.shelf, { recursive: true })
  })
})
