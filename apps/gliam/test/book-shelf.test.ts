// 작업하는 저장소 꼴의 두 자리 (이슈 #162 둘째 덩이, docs/security/security-first-book.md 9절 FB1 · FB3 · FB11 · FB18 · FB19 · FB21). 길을 이 안에서 걸고, 홈 · 원고 폴더는 지어낸 임시 폴더, DB는 메모리의 내장 DB다
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '../../../packages/db/node_modules/@electric-sql/pglite/dist/index.js'
import { sql } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import { addRoles, dbOf } from '../../../packages/db/src/embedded'
import { SHELF_NAME, type BookPlaces } from '../../../packages/db/src/book-places'
import { Hono } from '../../../packages/gate/node_modules/hono/dist/index.js'
import { mergeJson } from '@madeleine/db/json-merge'
import { mountBooks } from '../api/books'
import { previewOf, writeBack } from '../api/make/write-back'
import { closedOf, inLine, MAKE_TEAM_REASON, makeDoors, mountMake } from '../api/make/mount'

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'book-shelf-')))
const posix = process.platform !== 'win32'
// 메모리에만 사는 내장 DB에 마이그레이션을 차례로
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/db/migrations')
async function openDb() {
  const pg = await PGlite.create()
  await addRoles(pg)
  const { entries } = JSON.parse(readFileSync(join(MIGRATIONS, 'meta/_journal.json'), 'utf8')) as { entries: { idx: number; tag: string }[] }
  for (const { tag } of entries.sort((a, b) => a.idx - b.idx)) await pg.exec(readFileSync(join(MIGRATIONS, `${tag}.sql`), 'utf8').replaceAll('--> statement-breakpoint', ''))
  return { owner: { db: dbOf(pg) }, drop: () => pg.close() }
}
let lived: Awaited<ReturnType<typeof openDb>>
beforeAll(async () => {
  lived = await openDb()
}, 60_000)
afterAll(async () => {
  await lived?.drop()
  rmSync(TMP, { recursive: true, force: true })
})

// 이름 · 바이트 · 고친 때 · 권한
const snap = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => join(e.parentPath, e.name)).concat(dir).sort().map((p) => { const s = statSync(p); return [p.slice(dir.length), s.mtimeMs, s.mode, s.isFile() ? readFileSync(p, 'latin1') : ''] })
const put = (file: string, v: unknown) => (mkdirSync(dirname(file), { recursive: true }), writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v, null, 2)))
const post = (key: string) => ({ key, title: `글 ${key}`, checks: { facts: null, metaphor: null }, description: null })
const manifest = (...keys: string[]) => ({ groups: [{ slug: 'one', include: true, posts: keys.map(post) }] })
const line = (id: string, over = {}) => ({ id, title: `제목 ${id}`, manifest: 'm.json', ...over })
const shelfOf = (dir: string, books: Record<string, string[]>) => {
  put(join(dir, 'books/books.json'), Object.keys(books).map((id) => line(id)))
  for (const [id, keys] of Object.entries(books)) put(join(dir, 'books', id, 'm.json'), manifest(...keys))
}
let n = 0
function world({ site = 'author' as 'author' | 'team' } = {}) {
  const top = join(TMP, `w${n++}`)
  const mine = join(top, 'home/.gliam')
  const given = join(top, 'writing')
  mkdirSync(mine, { recursive: true })
  if (posix) chmodSync(mine, 0o755)
  put(join(mine, 'home/writer.json'), '{"내 카드": 1}')
  shelfOf(given, { g1: ['g1-a'], g2: ['g2-a'] })
  put(join(given, 'books/g1/원고.md'), '내 원고')
  put(join(given, 'books/이름만 있는 폴더/x.md'), '')
  const open = (places: BookPlaces = { shelf: join(mine, 'writing'), given, from: 'beside' }) => {
    const app = new Hono().basePath('/api')
    const who = { id: site, pressed: () => null }
    app.onError((e: Error & { status?: number }, c: any) => c.json({ detail: e.status ? e.message : '서버 오류' }, e.status ?? 500))
    mountBooks(app as never, lived.owner.db, places, closedOf(who))
    mountMake(app as never, lived.owner.db, makeDoors(who), places, { dir: mine, own: false })
    return async (method: string, path: string, body: unknown = {}) => {
      const r = await app.request(`http://x/api/books${path}`, { method, ...(method !== 'GET' && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
      return { status: r.status, json: (await r.json()) as any }
    }
  }
  const ask = open()
  // 미리 보고 본 것의 지문으로 적는다. 적지 못하는 때는 지문이 없으므로 아무 지문이나
  const write = async (id: string, by = ask) => by('POST', `/${id}/write`, { seal: (await by('GET', `/${id}/write`)).json.seal ?? '0'.repeat(64) })
  return { top, mine, given, open, ask, write }
}
// 자리의 표시가 생기기 전에 들인 사본
const unmark = () => lived.owner.db.execute(sql`update writer.manifests set extra = null`)
const rows = async () => ((await lived.owner.db.execute(sql`select b.id, b.position, b.title, (select count(*)::int from writer.posts p where p.book_id = b.id) posts, (select count(*)::int from writer.edits e where e.book_id = b.id and settled_at is null) edits from writer.books b order by b.id`)) as unknown as { rows: { id: string; posts: number; edits: number }[] }).rows
beforeEach(async () => void (await lived.owner.db.execute(sql`truncate writer.books cascade`)))

describe('원고 폴더에는 한 글자도 쓰지 않는다 (FB1 · FB21)', () => {
  it('모든 단추를 성공과 실패로 눌러도 원고 폴더의 이름 · 바이트 · 고친 때 · 권한이 그대로다. 만든 것은 Spring에', async () => {
    const w = world()
    const before = snap(w.given)
    const mode = statSync(w.mine).mode
    expect((await w.ask('GET', '')).json.example).toBeUndefined()
    const made = await w.ask('POST', '/example')
    expect((await w.ask('GET', '')).json.example).toBe(made.json.id)
    expect([made.status, made.json.imported, made.json.made.every((f: string) => f.startsWith(w.mine))]).toEqual([201, true, true])
    const codes: number[] = []
    for (const [path, body] of [['/example', {}], ['', { title: '새 책' }], ['', { title: '새 책' }], ['', { title: 'g1' }], ['', { title: '제목 g1' }], ['', { title: '\u200b' }], ['/g1/sets', { name: '원고 책의 세트' }], ['/g1/sets', { name: '원고 책의 세트' }], ['/none/sets', { name: 'x' }], ['/g1/import', {}], ['/g2/import', {}], ['/새-책/import', {}], ['/none/import', {}]] as const) codes.push((await w.ask('POST', path, body)).status)
    expect(codes).toEqual([200, 201, 409, 201, 409, 400, 201, 409, 404, 200, 200, 200, 404])
    put(join(w.mine, 'writing/books/새-책/manifest.json'), '{ 틀림')
    expect((await w.ask('POST', '/새-책/import')).status).toBe(409)
    expect(snap(w.given)).toEqual(before)
    // 자료 폴더의 권한 · 앞의 파일은 그대로이고 표지를 만들지 않는다. g1은 원고 폴더에 있어 비켜 간다
    expect([statSync(w.mine).mode, readFileSync(join(w.mine, 'home/writer.json'), 'utf8'), readdirSync(w.mine).sort()]).toEqual([mode, '{"내 카드": 1}', ['home', 'sets', 'sets.json', 'writing']])
    expect(readdirSync(join(w.mine, 'writing/books')).sort()).toEqual(['books.json', 'g1-2', '새-책', '유리병-속의-항구'].sort())
    const list = (await w.ask('GET', '')).json
    expect([list.closed, list.books.map((b: any) => [b.id, b.place, b.clash])]).toEqual([undefined, [['g1', 'given', false], ['g2', 'given', false], ['유리병-속의-항구', 'shelf', false], ['새-책', 'shelf', false], ['g1-2', 'shelf', false]]])
  })
  it('개발 사이트: 길은 403이고 화면에는 까닭이 간다', async () => {
    const w = world({ site: 'team' })
    const before = snap(w.top)
    for (const path of ['', '/example', '/g1/sets', '/g1/import']) expect([path, (await w.ask('POST', path, {})).status]).toEqual([path, 403])
    expect([(await w.ask('GET', '')).json.closed, snap(w.top), await rows()]).toEqual([MAKE_TEAM_REASON, before, []])
  })
})

it('세트를 쓰지 않는 책 (이슈 #218): 목록에 noSet이 실리고, books.json에 적은 같은 이름의 칸은 화면에 닿지 않는다. 화면에서 고쳐도 남는다', async () => {
  const w = world()
  put(join(w.given, 'books/books.json'), [line('g1'), line('g2', { noSet: true })])
  put(join(w.given, 'books/g1/m.json'), { set: false, ...manifest('g1-a') })
  const seen = async () => (await w.ask('GET', '')).json.books.map((b: any) => [b.id, b.noSet, 'noSet' in b])
  expect(await seen()).toEqual([['g1', undefined, false], ['g2', undefined, false]]) // 들이기 전
  for (const id of ['g1', 'g2']) expect((await w.ask('POST', `/${id}/import`)).status).toBe(200)
  expect(await seen()).toEqual([['g1', true, true], ['g2', undefined, false]])
  expect((await w.ask('PATCH', '/g1/posts/g1-a', { description: '메모' })).status).toBe(200)
  expect([(await seen())[0], (await w.ask('GET', '/g1/manifest')).json.set]).toEqual([['g1', true, true], false])
})

describe('들이기는 다른 책을 지우지 않는다 (FB11)', () => {
  it('원고 폴더를 바꾸거나 · 줄을 빼거나 · 못 읽어도 다른 책의 사본과 고침이 그대로이고, 되돌리면 이어진다', async () => {
    const w = world()
    shelfOf(join(w.mine, 'writing'), { s1: ['s1-a'], s2: ['s2-a'] })
    for (const id of ['g1', 'g2', 's1', 's2']) {
      expect((await w.ask('POST', `/${id}/import`)).status).toBe(200)
      expect((await w.ask('PATCH', `/${id}/posts/${id}-a`, { description: '고침' })).status).toBe(200)
    }
    const others = async () => (await rows()).filter((r) => ['g1', 'g2', 's1', 's2'].includes(r.id))
    const before = await others()
    expect(before.map((r) => [r.posts, r.edits])).toEqual([[1, 1], [1, 1], [1, 1], [1, 1]])
    const elsewhere = join(w.top, 'elsewhere')
    shelfOf(elsewhere, { new: ['new-a'] })
    const moved = w.open({ shelf: join(w.mine, 'writing'), given: elsewhere, from: 'env' })
    expect([(await moved('POST', '/new/import')).status, await others()]).toEqual([200, before])
    const list = join(w.mine, 'writing/books/books.json')
    const text = readFileSync(list, 'utf8')
    put(join(w.mine, 'writing/books/s3/m.json'), manifest('s3-a'))
    put(list, [line('s3')])
    expect([(await w.ask('POST', '/s3/import')).status, await others()]).toEqual([200, before])
    // 한쪽을 못 읽으면 들이기 · 만들기가 멈추고, 화면은 읽은 쪽을 보인다
    renameSync(w.given, `${w.given}-away`)
    const still = snap(w.mine)
    for (const [path, body] of [['/s3/import', {}], ['', { title: '가' }], ['/example', {}], ['/s3/sets', { name: '가' }]] as const) {
      const r = await w.ask('POST', path, body)
      expect([path, r.status, r.json.detail.startsWith('원고 폴더의 책 목록을 읽지 못해')]).toEqual([path, 409, true])
    }
    const half = (await w.ask('GET', '')).json
    expect([half.books.map((b: any) => b.id), half.places.map((p: any) => [p.name, p.state]), snap(w.mine), await others()]).toEqual([['s3'], [['given', 'bad'], ['shelf', 'ok']], still, before])
    renameSync(`${w.given}-away`, w.given)
    put(list, text)
    expect((await w.ask('GET', '')).json.books.map((b: any) => [b.id, b.pendingEdits, b.hasManifest])).toEqual([['g1', 1, true], ['g2', 1, true], ['s1', 1, true], ['s2', 1, true]])
    put(list, '[ 틀림')
    expect([(await w.ask('POST', '/g1/import')).json.detail.startsWith(`${SHELF_NAME}의 책 목록을 읽지 못해`), (await w.ask('GET', '')).json.books.length]).toEqual([true, 2])
  })
})

describe('두 자리의 같은 이름 (FB18 · FB19)', () => {
  it('책마다 제 자리의 파일을 읽고, 줄에 심은 자리 칸은 답을 바꾸지 못한다', async () => {
    const w = world()
    shelfOf(join(w.mine, 'writing'), { s1: ['shelf-post'] })
    put(join(w.given, 'books/s1/m.json'), manifest('given-post')) // 목록에 없는 폴더
    put(join(w.mine, 'writing/books/books.json'), [line('s1', { place: 'given', clash: true, dir: w.given })])
    await w.ask('POST', '/s1/import')
    expect((await w.ask('GET', '/s1/manifest')).json.groups[0].posts[0].key).toBe('shelf-post')
    const book = (await w.ask('GET', '')).json.books.find((b: any) => b.id === 's1')
    expect([book.place, book.clash, book.fresh]).toEqual(['shelf', false, true])
  })
  it('Spring의 책을 들이고 고친 뒤 원고 폴더에 같은 id가 생기면: 들이기와 고치기가 멈추고, 빼면 앞의 상태로', async () => {
    const w = world()
    shelfOf(join(w.mine, 'writing'), { same: ['x'] })
    await w.ask('POST', '/same/import')
    await w.ask('PATCH', '/same/posts/x', { description: 'Spring의 고침' })
    const list = join(w.given, 'books/books.json')
    const was = readFileSync(list, 'utf8')
    put(list, [line('same')])
    // 값이 파일과 같아도 멈춘다
    put(join(w.given, 'books/same/m.json'), { groups: [{ slug: 'one', include: true, posts: [{ ...post('x'), description: 'Spring의 고침' }] }] })
    const seen = (await w.ask('GET', '')).json.books
    expect(seen.map((b: any) => [b.id, b.place, b.clash, b.fresh])).toEqual([['same', 'given', true, false]])
    const held = await w.ask('POST', '/same/import')
    expect([held.status, held.json.why, held.json.detail.includes('id가 겹친다'), held.json.detail.includes('같은 값을')]).toEqual([409, 'clash', true, false])
    for (const [path, body] of [['/same/posts/x', { description: '또' }], ['/same/groups/one', { include: false }]] as const) expect([path, (await w.ask('PATCH', path, body)).status]).toEqual([path, 409])
    expect((await rows()).map((r) => [r.id, r.edits])).toEqual([['same', 1]])
    writeFileSync(list, was)
    expect((await w.ask('GET', '')).json.books.find((b: any) => b.id === 'same')).toMatchObject({ place: 'shelf', clash: false, fresh: true, pendingEdits: 1 })
  })
  it('안 들어간 고침이 없으면 원고 폴더의 것으로 들여지고 고칠 수 있다. 새 이름은 두 자리를 모두 비킨다', async () => {
    const w = world()
    shelfOf(join(w.mine, 'writing'), { g1: ['from-shelf'] })
    expect((await w.ask('POST', '/g1/import')).status).toBe(200)
    expect((await w.ask('GET', '/g1/manifest')).json.groups[0].posts[0].key).toBe('g1-a')
    expect((await w.ask('PATCH', '/g1/posts/g1-a', { description: '고침' })).status).toBe(200)
    const made = await Promise.all(['g1', '이름만 있는 폴더'].map((title) => w.ask('POST', '', { title })))
    expect(made.map((r) => r.json.id)).toEqual(['g1-2', '이름만-있는-폴더'])
    mkdirSync(join(w.given, 'books/둘'))
    expect((await w.ask('POST', '', { title: '둘' })).json.id).toBe('둘-2')
    expect(existsSync(join(w.given, 'books/둘-2'))).toBe(false)
  })
})

// 견주는 규칙 자체는 apps/core/test/post-memo.test.ts
describe('읽었던 메모를 함께 보내는 고치기 (이슈 #177)', () => {
  it('그사이 고쳐졌으면 409에 지금 메모(now)를 싣는다. 책이 겹친 409에는 없다', async () => {
    const w = world()
    await w.ask('POST', '/g1/import')
    expect(await w.ask('PATCH', '/g1/posts/g1-a', { description: '다른 데서' })).toEqual({ status: 200, json: { changed: 1 } })
    const no = await w.ask('PATCH', '/g1/posts/g1-a', { description: '내 글', was: { description: null } })
    expect([no.status, no.json.now, typeof no.json.detail]).toEqual([409, { description: '다른 데서' }, 'string'])
    expect(await w.ask('PATCH', '/g1/posts/g1-a', { description: '내 글', was: { description: '다른 데서' } })).toEqual({ status: 200, json: { changed: 1 } })
    shelfOf(join(w.mine, 'writing'), { g1: ['g1-a', 'x'] })
    writeFileSync(join(w.given, 'books/g1/m.json'), JSON.stringify(manifest('g1-a', 'y')))
    const clash = await w.ask('PATCH', '/g1/posts/g1-a', { description: '또', was: { description: '내 글' } })
    expect([clash.status, 'now' in clash.json]).toEqual([409, false])
  })
})

describe('고친 것을 파일에 적기', () => {
  const ODD = '{\r\n\t"big": 12345678901234567890, "x": 1.0,\r\n\t"groups": [\r\n\t\t{ "slug": "one", "모름": [1, {"a": "}]\\""}],\r\n\t\t  "posts": [\r\n\t\t\t{\r\n\t\t\t\t"title": "첫 글",\r\n\t\t\t\t"key": "p1",\r\n\t\t\t\t"mine": { "b": 1, "a": 1e2 }\r\n\t\t\t},\r\n\t\t\t{"key":"p2","checks":{"facts":null,"extra":0.10,"metaphor":null},"description":"앞"}\r\n\t\t]}\r\n\t]\r\n}\r\n'
  const lay = async (text: string | Uint8Array = `\uFEFF${ODD}`, name = 'm.json') => {
    const w = world()
    shelfOf(join(w.mine, 'writing'), { s: ['x'] })
    const file = join(w.mine, 'writing/books/s', name)
    mkdirSync(dirname(file), { recursive: true })
    put(join(w.mine, 'writing/books/books.json'), [line('s', { manifest: name })])
    writeFileSync(file, text)
    if (posix) chmodSync(file, 0o640)
    expect((await w.ask('POST', '/s/import')).status).toBe(200)
    return { ...w, file }
  }
  const fix = async (w: { ask: ReturnType<ReturnType<typeof world>['open']> }) => {
    await w.ask('PATCH', '/s/posts/p1', { description: '새 "메모"\n둘째 줄', checks: { facts: 'agree' } })
    await w.ask('PATCH', '/s/posts/p2', { description: '뒤', checks: { metaphor: 'hold' } })
    await w.ask('PATCH', '/s/groups/one', { include: true })
  }
  it('달라진 값만 바뀌고 모르는 칸 · 칸의 차례 · 큰 수 · 들여쓰기 · 줄 끝 · BOM · 권한이 그대로다. 다시 들이기가 멈추지 않는다', async () => {
    const w = await lay(undefined, 'desk/list.json')
    await fix(w)
    const others = snap(w.given)
    expect((await w.ask('POST', '/s/import')).status).toBe(409)
    const done = await w.write('s')
    expect([done.status, done.json.filed]).toEqual([200, 5])
    const want = `\uFEFF${ODD}`
      .replace('"a": 1e2 }\r\n\t\t\t}', '"a": 1e2 },\r\n\t\t\t\t"description": "새 \\"메모\\"\\n둘째 줄",\r\n\t\t\t\t"checks": {\r\n\t\t\t\t\t"facts": "agree",\r\n\t\t\t\t\t"metaphor": null\r\n\t\t\t\t}\r\n\t\t\t}')
      .replace('"metaphor":null},"description":"앞"', '"metaphor":"hold"},"description":"뒤"')
      .replace('\r\n\t\t]}', '\r\n\t\t], "include": true}')
    expect(readFileSync(w.file, 'utf8')).toBe(want)
    if (posix) expect(statSync(w.file).mode & 0o777).toBe(0o640)
    const book = (await w.ask('GET', '')).json.books.find((b: any) => b.id === 's')
    expect([book.pendingEdits, book.fresh, (await w.ask('POST', '/s/import')).status, (await w.write('s')).json, snap(w.given)]).toEqual([0, true, 200, { detail: '파일에 적을 고침이 없다', preview: expect.anything() }, others])
    expect(readdirSync(dirname(w.file))).toEqual(['list.json'])
  })
  it('쓰는 사이에 바뀌었거나, 들여온 뒤 파일이 바뀌었는데 들인 자리를 모르면 적지 않는다', async () => {
    const w = await lay()
    await fix(w)
    const places = { shelf: join(w.mine, 'writing'), given: w.given, from: 'beside' as const }
    const who = [lived.owner.db, places, { dir: w.mine, own: false }, 's', () => undefined] as Parameters<typeof previewOf>
    const now = async (at?: () => void) => writeBack(who, (await previewOf(...who)).seal!, { at: (s) => s === 'swap' && at?.() }).then(() => 0, (e) => e.status)
    const text = readFileSync(w.file, 'utf8')
    expect(await now(() => writeFileSync(w.file, `${text} `))).toBe(409)
    expect(readFileSync(w.file, 'utf8')).toBe(`${text} `)
    const mine = text.replace('첫 글', '내 제목')
    writeFileSync(w.file, mine)
    await unmark()
    const changed = await w.write('s')
    expect([changed.status, changed.json.detail.startsWith('들여온 뒤에'), readFileSync(w.file, 'utf8')]).toEqual([409, true, mine])
    expect((await rows()).find((r) => r.id === 's')!.edits).toBe(5)
    expect((await w.write('none')).status).toBe(404)
  })
  it('글 목록 파일이나 책 폴더가 고리면 적지 않는다', async () => {
    const w = await lay()
    await fix(w)
    const real = join(dirname(w.file), 'real.json')
    renameSync(w.file, real)
    symlinkSync(real, w.file)
    const before = readFileSync(real, 'utf8')
    expect([(await w.write('s')).status, readFileSync(real, 'utf8')]).toEqual([409, before])
  })
  it('끼우기: 없는 칸 · 빈 객체 · 한 줄짜리 · 두 번 적은 칸', () => {
    expect([mergeJson('{}', { a: 1 }), mergeJson('{"a":1}', { a: 1, b: [2] }), mergeJson('{"a":1,"a":2 }', { a: 3 }), mergeJson('[1, {"a": null}]', [1, { a: { b: 'x' } }]), mergeJson('{"a":1}', { a: 1 })]).toEqual(['{"a": 1}', '{"a":1, "b": [2]}', '{"a":1,"a":3 }', '[1, {"a": {"b":"x"}}]', '{"a":1}'])
  })
})

describe('치운 책 · 적다 만 것 · 못 읽은 자리', () => {
  it('치운 책의 사본이 DB에 남아 있으면 새 책은 그 id도 비켜 간다. 남은 사본은 그대로, DB를 못 읽으면 만들지 않는다', async () => {
    for (const [path, body, key] of [['/example', {}, 'empty-bottle'], ['', { title: '새 책' }, null]] as const) {
      const w = world()
      const { id } = (await w.ask('POST', path, body)).json
      const fix = key ? await w.ask('PATCH', `/${id}/posts/${key}`, { description: '옛 메모' }) : await w.ask('PATCH', `/${id}/groups/first`, { include: false })
      expect(fix.status).toBe(200)
      const old = (await rows()).find((r) => r.id === id)
      for (const f of ['writing', 'sets', 'sets.json']) rmSync(join(w.mine, f), { recursive: true, force: true })
      const again = (await w.ask('POST', path, body)).json
      const file = readFileSync(join(w.mine, 'writing/books', again.id, 'manifest.json'), 'utf8')
      expect([again.id, again.imported, JSON.stringify((await w.ask('GET', `/${again.id}/manifest`)).json) === JSON.stringify(JSON.parse(file)), file.includes('옛 메모')]).toEqual([`${id}-2`, true, true, false])
      expect([(await w.ask('POST', `/${again.id}/import`)).status, (await rows()).find((r) => r.id === id)]).toEqual([200, old])
    }
    const w = world()
    const before = snap(w.top)
    const app = new Hono().basePath('/api')
    const broken = { select: () => ({ from: async () => { throw new Error('/secret') } }) }
    mountMake(app as never, broken as never, makeDoors({ id: 'author', pressed: () => null }), { shelf: join(w.mine, 'writing'), given: w.given, from: 'beside' }, { dir: w.mine, own: false })
    const r = await app.request('http://x/api/books/example', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect([r.status, ((await r.json()) as any).detail.startsWith('DB를 읽지 못해'), snap(w.top)]).toEqual([409, true, before])
  })
  const places = (w: ReturnType<typeof world>) => ({ shelf: join(w.mine, 'writing'), given: w.given, from: 'beside' as const })
  const half = async () => {
    const w = world()
    const { id } = (await w.ask('POST', '/example')).json
    const file = join(w.mine, 'writing/books', id, 'manifest.json')
    await w.ask('PATCH', `/${id}/posts/empty-bottle`, { description: '처음', checks: { facts: 'agree' } })
    const who = [lived.owner.db, places(w), { dir: w.mine, own: false }, id, () => undefined] as Parameters<typeof previewOf>
    await writeBack(who, (await previewOf(...who)).seal!) // 적은 뒤 들이기가 끝나지 않았다
    await w.ask('PATCH', `/${id}/posts/empty-bottle`, { description: '다시' })
    await w.ask('PATCH', `/${id}/posts/first-furnace`, { description: '둘째' })
    return { w, id, file }
  }
  it('파일에는 적혔고 들이기가 남은 뒤 더 고쳐도 단추로 풀린다', async () => {
    const { w, id, file } = await half()
    expect((await w.ask('POST', `/${id}/import`)).status).toBe(409)
    expect((await w.write(id)).json).toMatchObject({ filed: 4 })
    expect([readFileSync(file, 'utf8').includes('둘째'), readFileSync(file, 'utf8').includes('다시'), (await w.ask('POST', `/${id}/import`)).status, (await rows()).find((r) => r.id === id)!.edits]).toEqual([true, true, 200, 0])
  })
  // 이슈 #247 걸음 2에서 뜻이 갈렸다 (docs/security/security-book-drift.md BD6 ~ BD8)
  const HANDS: Record<'고친 칸' | '다른 칸', ((m: any) => void)[]> = {
    '고친 칸': [(m) => (m.groups[0].posts[0].description = '내가 쓴 것'), (m) => (m.groups[0].posts[0].checks.facts = 'hold')],
    '다른 칸': [(m) => (m.groups[0].posts[1].title = '내 제목'), (m) => m.groups[1].posts.push({ key: 'mine' })],
  }
  const byHand = async (hand: (m: any) => void) => {
    const { w, id, file } = await half()
    const m = JSON.parse(readFileSync(file, 'utf8'))
    hand(m)
    put(file, m)
    return { w, id, file, m, text: readFileSync(file, 'utf8') }
  }
  it('그 사이 사용자가 고친 칸을 손으로 바꿨으면 덮지 않는다', async () => {
    for (const hand of HANDS['고친 칸']) {
      const { w, id, file, text } = await byHand(hand)
      expect([(await w.write(id)).status, readFileSync(file, 'utf8') === text]).toEqual([409, true])
      await lived.owner.db.execute(sql`truncate writer.books cascade`)
    }
  })
  it('다른 칸이나 새 글을 손으로 바꿨으면 고친 칸만 적히고 그것은 그대로 남는다', async () => {
    for (const hand of HANDS['다른 칸']) {
      const { w, id, file, m } = await byHand(hand)
      expect((await w.write(id)).status).toBe(200)
      const by = (key: string) => m.groups.flatMap((g: any) => g.posts).find((p: any) => p.key === key)
      Object.assign(by('empty-bottle'), { description: '다시' })
      Object.assign(by('first-furnace'), { description: '둘째' })
      expect([JSON.parse(readFileSync(file, 'utf8')), (await w.ask('GET', `/${id}/manifest`)).json]).toEqual([m, m])
      await lived.owner.db.execute(sql`truncate writer.books cascade`)
    }
  })
  it('들인 자리가 다르거나 모르면 셋 다 덮지 않는다: 고친 칸 · 다른 칸 · 새 글', async () => {
    const other = () => lived.owner.db.execute(sql`update writer.manifests set extra = ${JSON.stringify({ 'madeleine:from': 'f'.repeat(64) })}::json`)
    for (const mark of [unmark, other])
      for (const hand of [...HANDS['고친 칸'], ...HANDS['다른 칸']]) {
        const { w, id, file, text } = await byHand(hand)
        await mark()
        expect([(await w.write(id)).status, readFileSync(file, 'utf8') === text]).toEqual([409, true])
        await lived.owner.db.execute(sql`truncate writer.books cascade`)
      }
  }, 30_000) // 경우마다 책을 새로 만들어 홀로도 4초쯤 걸린다
  it('파일을 적은 뒤 들이기가 멈추면 적었다고 말하고, 다시 누르면 이어진다', async () => {
    const w = world()
    const { id } = (await w.ask('POST', '/example')).json
    await w.ask('PATCH', `/${id}/posts/empty-bottle`, { description: '처음' })
    // 들이기의 트랜잭션만 실패하는 DB
    let fail = true
    const db = new Proxy(lived.owner.db, { get: (t, k) => (k === 'transaction' && fail ? async () => { throw new Error('/secret') } : typeof (t as any)[k] === 'function' ? (t as any)[k].bind(t) : (t as any)[k]) })
    const app = new Hono().basePath('/api')
    mountMake(app as never, db as never, makeDoors({ id: 'author', pressed: () => null }), places(w), { dir: w.mine, own: false })
    const write = async () => {
      const r = await app.request(encodeURI(`http://x/api/books/${id}/write`), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seal: (await w.ask('GET', `/${id}/write`)).json.seal }) })
      return { status: r.status, json: (await r.json()) as any }
    }
    const r = await write()
    expect([r.status, r.json.wrote.place, readFileSync(r.json.wrote.backup, 'utf8').includes('처음'), r.json.wrote.file.endsWith('manifest.json'), r.json.detail.startsWith('고친 값을 파일에는 적었고'), readFileSync(join(w.mine, 'writing/books', id, 'manifest.json'), 'utf8').includes('처음')]).toEqual([409, 'shelf', false, true, true, true])
    fail = false
    expect((await write()).json).toEqual({ file: null, backup: null, place: 'shelf', filed: 1 })
  })
  it('화면 고치기도 한 줄에 선다: 적는 사이에 고쳐도 막히지 않는다', async () => {
    const w = world()
    const { id } = (await w.ask('POST', '/example')).json
    const order: string[] = []
    await w.ask('PATCH', `/${id}/posts/empty-bottle`, { description: '처음' })
    let open!: () => void
    const held = inLine(() => new Promise<void>((ok) => (open = ok)))
    const patch = w.ask('PATCH', `/${id}/posts/first-furnace`, { description: '둘째' }).then((r) => (order.push('고침'), r))
    const group = w.ask('PATCH', `/${id}/groups/shore`, { include: false }).then((r) => (order.push('묶음'), r))
    await new Promise((r) => setTimeout(r, 60))
    order.push('앞의 일 끝')
    open()
    await held
    expect([(await patch).status, (await group).status, order]).toEqual([200, 200, ['앞의 일 끝', '고침', '묶음']])
  })
  it('한쪽 목록을 못 읽는 동안은 화면 고치기도 멈추고 까닭을 말한다. 파일이 바뀐 뒤의 고치기는 막지 않는다', async () => {
    const w = world()
    shelfOf(join(w.mine, 'writing'), { g1: ['s-a'], s: ['s-b'] })
    for (const id of ['g1', 's']) await w.ask('POST', `/${id}/import`)
    renameSync(w.given, `${w.given}-away`)
    for (const [path, body] of [['/g1/posts/g1-a', { description: 'x' }], ['/s/posts/s-b', { description: 'x' }], ['/s/groups/one', { include: false }]] as const) {
      const r = await w.ask('PATCH', path, body)
      expect([path, r.status, r.json.detail.startsWith('원고 폴더의 책 목록을 읽지 못해')]).toEqual([path, 409, true])
    }
    expect((await rows()).map((r) => r.edits)).toEqual([0, 0])
    renameSync(`${w.given}-away`, w.given)
    put(join(w.mine, 'writing/books/s/m.json'), manifest('s-b', 's-c'))
    expect((await w.ask('PATCH', '/s/posts/s-b', { description: 'x' })).status).toBe(200)
  })
})

describe('원고 폴더의 책에 적기 (10절)', () => {
  // 작가의 매니페스트를 닮은 꼴: 잠금에 닿는 칸 · 모르는 칸 · description과 checks가 없는 글
  const MINE = {
    title: '지어낸 책',
    groups: [
      { title: '하나', slug: 'one', include: false, posts: [{ key: 'p1', title: '첫 글', authorship: 'author', correction: { approved: null }, note: { big: 1.5 } }, { key: 'p2', title: '둘째 글', authorship: 'ai', checks: { facts: null, metaphor: 'hold' }, description: '앞의 메모' }] },
      { title: '둘', slug: 'two', posts: [{ key: 'p3', title: '셋째 글', checks: null }] },
    ],
  }
  const lay = async (value: unknown = MINE, name = 'desk/list.json') => {
    const w = world()
    const file = join(w.given, 'books/mine', name)
    put(file, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`)
    put(join(w.given, 'books/mine/원고/1장.md'), '본문')
    put(join(w.given, '.git/HEAD'), 'ref')
    put(join(w.given, 'books/books.json'), [line('mine', { manifest: name, dashboard: 'desk/progress.json' }), line('g1'), line('g2')])
    put(join(w.given, 'books/mine/desk/progress.json'), {})
    expect((await w.ask('POST', '/mine/import')).status).toBe(200)
    return { ...w, file }
  }
  type W = Awaited<ReturnType<typeof lay>>
  const fix = async (w: W) => {
    for (const [path, body] of [['/mine/posts/p1', { description: '하나' }], ['/mine/posts/p1', { description: '둘\n줄' }], ['/mine/posts/p1', { checks: { facts: 'agree' } }], ['/mine/posts/p2', { description: '잠깐' }], ['/mine/posts/p2', { description: '앞의 메모' }], ['/mine/posts/p3', { checks: { metaphor: 'disagree' } }], ['/mine/groups/two', { include: true }]] as const) expect((await w.ask('PATCH', path, body)).status).toBe(200)
  }
  const look = async (w: W) => (await w.ask('GET', '/mine/write')).json
  const but = (dir: string, file: string) => snap(dir).filter(([p]) => join(dir, p as string) !== file && join(dir, p as string) !== dirname(file))
  const db = () => lived.owner.db
  const inDb = async () => (await w0.ask('GET', '/mine/manifest')).json
  let w0: W

  it('바뀌는 것은 그 매니페스트의 보인 칸뿐이다. 나머지는 이름 · 바이트 · 고친 때까지 그대로이고, 다시 들이기가 멈추지 않는다', async () => {
    const w = (w0 = await lay())
    if (posix) chmodSync(w.file, 0o644)
    await fix(w)
    const before = but(w.given, w.file)
    const was = readFileSync(w.file)
    const seen = await look(w)
    expect(seen.cells.map((c: any) => [c.target, c.field, c.title, c.now, c.next, c.state, c.ids.length, c.back])).toEqual([
      ['post:p1', 'description', '첫 글', null, '둘\n줄', 'write', 2, undefined],
      ['post:p1', 'checks.facts', '첫 글', null, 'agree', 'write', 1, undefined],
      ['post:p2', 'description', '둘째 글', '앞의 메모', '앞의 메모', 'same', 2, true],
      ['post:p3', 'checks.metaphor', '셋째 글', null, 'disagree', 'write', 1, undefined],
      ['group:two', 'include', '둘', null, true, 'write', 1, undefined],
    ])
    expect([seen.place, seen.stop, snap(w.given).length]).toEqual(['given', undefined, before.length + 2])
    const done = await w.ask('POST', '/mine/write', { seal: seen.seal })
    expect([done.status, done.json.filed, done.json.place]).toEqual([200, 7, 'given'])
    const want = structuredClone(MINE) as any
    Object.assign(want.groups[0].posts[0], { description: '둘\n줄', checks: { facts: 'agree', metaphor: null } })
    want.groups[1].posts[0].checks = { facts: null, metaphor: 'disagree' }
    want.groups[1].include = true
    expect(JSON.stringify(JSON.parse(readFileSync(w.file, 'utf8')))).toBe(JSON.stringify(want))
    expect([but(w.given, w.file), readdirSync(dirname(w.file)).sort()]).toEqual([before, ['list.json', 'progress.json']])
    if (posix) expect(statSync(w.file).mode & 0o777).toBe(0o644)
    expect([(await w.ask('POST', '/mine/import')).status, (await w.ask('GET', '')).json.books[0].pendingEdits]).toEqual([200, 0])
    // 직전 파일 (FB28)
    const kept = join(w.mine, 'writing-backups/given-mine')
    const [name] = readdirSync(kept)
    expect([done.json.backup, readFileSync(join(kept, name)).equals(was)]).toEqual([join(kept, name), true])
    if (posix) expect([statSync(kept).mode & 0o777, statSync(join(kept, name)).mode & 0o777]).toEqual([0o700, 0o600])
  })

  it('점검표가 없던 글이면 함께 생기는 점검을 미리 보인다. 생긴 점검표는 파일의 들여쓰기를 따른다', async () => {
    const w = await lay(`${JSON.stringify({ groups: [{ slug: 'a', posts: [{ key: 'p', checks: null }, { key: 'q' }, { key: 'r', checks: { facts: null } }] }] }, null, 4)}\n`)
    for (const key of ['p', 'q', 'r']) await w.ask('PATCH', `/mine/posts/${key}`, { checks: { facts: 'agree' } })
    expect((await look(w)).cells.map((c: any) => c.adds)).toEqual(['checks.metaphor', 'checks.metaphor', undefined])
    await w.ask('PATCH', '/mine/posts/q', { checks: { metaphor: 'hold' } })
    expect((await look(w)).cells.map((c: any) => [c.target, c.adds])).toEqual([['post:p', 'checks.metaphor'], ['post:q', undefined], ['post:r', undefined], ['post:q', undefined]])
    expect((await w.write('mine')).status).toBe(200)
    expect(readFileSync(w.file, 'utf8')).toBe(`${JSON.stringify({ groups: [{ slug: 'a', posts: [{ key: 'p', checks: { facts: 'agree', metaphor: null } }, { key: 'q', checks: { facts: 'agree', metaphor: 'hold' } }, { key: 'r', checks: { facts: 'agree' } }] }] }, null, 4)}\n`)
  })

  it('DB의 다른 칸(잠금 · 제목)이 파일과 다르거나, 적지 않는 칸의 고침이 있으면 멈춘다 (FB24)', async () => {
    for (const [sneak, says] of [
      [sql`update writer.posts set authorship = 'ai-draft' where key = 'p1'`, '고친 칸 말고도'],
      [sql`update writer.posts set correction = '{"approved":"2026-01-01"}' where key = 'p1'`, '고친 칸 말고도'],
      [sql`update writer.posts set title = '다른 제목' where key = 'p3'`, '고친 칸 말고도'],
      [sql`update writer.posts set description = '몰래' where key = 'p1'`, '고친 칸 말고도'],
      [sql`insert into writer.edits (book_id, target, field, before, after) values ('mine', 'post:p1', 'authorship', '"author"', '"ai-draft"')`, '적을 수 없는 칸'],
      [sql`insert into writer.edits (book_id, target, field, before, after) values ('mine', 'post:none', 'description', 'null', '"x"')`, '지금 파일에 없다'],
    ] as const) {
      await db().execute(sql`truncate writer.books cascade`)
      const w = await lay()
      await fix(w)
      await db().execute(sneak)
      const before = snap(w.given)
      const seen = await look(w)
      const r = await w.ask('POST', '/mine/write', { seal: 'a'.repeat(64) })
      expect([says, seen.seal, seen.stop.includes(says), r.status, r.json.preview.stop, snap(w.given), existsSync(join(w.mine, 'writing-backups'))]).toEqual([says, undefined, true, 409, seen.stop, before, false])
    }
    await db().execute(sql`truncate writer.books cascade`)
    const w = await lay({ groups: [{ slug: 's', posts: [] }, { slug: 's', posts: [] }] })
    await w.ask('PATCH', '/mine/groups/s', { include: true })
    expect((await look(w)).stop).toContain('slug를 다르게 적은 뒤 그 고침을 버리고 “파일에서 다시 들이기”')
    // 안내대로 하면 풀린다 — 어느 쪽의 slug를 바꾸든
    for (const slugs of [['s', 't'], ['t', 's'], ['t', 'u']]) {
      put(w.file, { groups: slugs.map((slug) => ({ slug, posts: [] })) })
      const [cell] = (await look(w)).cells
      expect([slugs, (await w.ask('POST', '/mine/drop', { seal: cell.seal, ids: cell.ids })).status, (await w.ask('POST', '/mine/import')).status]).toEqual([slugs, 200, 200])
      put(w.file, { groups: [{ slug: 's', posts: [] }, { slug: 's', posts: [] }] })
      await w.ask('POST', '/mine/import')
      await w.ask('PATCH', '/mine/groups/s', { include: true })
    }
  })

  it('본 것의 지문: 고침이 늘거나 · 같은 값으로 다시 고치거나 · 파일의 글자가 하나라도 다르거나 · 자리나 책이 바뀌면 409 (FB25)', async () => {
    const w = await lay()
    await fix(w)
    const text = readFileSync(w.file, 'utf8')
    const others = world()
    const tries: [string, () => Promise<unknown> | unknown, (() => void)?][] = [
      ['고침 하나 더', () => w.ask('PATCH', '/mine/posts/p1', { checks: { metaphor: 'hold' } })],
      ['다른 값을 거쳐 같은 값으로', async () => (await w.ask('PATCH', '/mine/posts/p1', { description: 'x' }), await w.ask('PATCH', '/mine/posts/p1', { description: '둘\n줄' }))],
      ['빈칸 하나', () => writeFileSync(w.file, `${text} `), () => writeFileSync(w.file, text)],
      ['CRLF', () => writeFileSync(w.file, text.replaceAll('\n', '\r\n')), () => writeFileSync(w.file, text)],
    ]
    for (const [what, change, back] of tries) {
      const { seal } = await look(w)
      await change()
      const before = snap(w.given)
      const r = await w.ask('POST', '/mine/write', { seal })
      expect([what, r.status, r.json.detail.startsWith('본 것과 지금이'), r.json.preview.seal !== seal, snap(w.given)]).toEqual([what, 409, true, true, before])
      back?.()
    }
    const { seal } = await look(w)
    renameSync(w.given, join(others.top, 'moved'))
    const moved = w.open({ shelf: join(w.mine, 'writing'), given: join(others.top, 'moved'), from: 'env' })
    expect((await moved('POST', '/mine/write', { seal })).status).toBe(409)
    renameSync(join(others.top, 'moved'), w.given)
    await w.ask('POST', '/g1/import')
    await w.ask('PATCH', '/g1/posts/g1-a', { description: 'x' })
    expect([(await w.ask('POST', '/g1/write', { seal })).status, (await w.ask('POST', '/mine/write', {})).status, (await w.ask('POST', '/mine/write', { seal, cells: [] })).status, (await w.ask('POST', '/mine/write', { seal: 1 })).status]).toEqual([409, 400, 400, 400])
    expect((await w.ask('POST', '/mine/write', { seal })).status).toBe(200)
  })

  it('매니페스트 하나 말고는 어디로도 닿지 않는다: 고리 · 다른 이름 · 하드 링크 · 다른 책 · 남이 고칠 수 있는 것 (FB1)', async () => {
    const row = (w: W, over: object, id = 'mine') => put(join(w.given, 'books/books.json'), [line(id, { manifest: 'desk/list.json', ...over }), line('g1'), line('g2')])
    const ways: [string, (w: W) => void][] = [
      ['../books.json', (w) => row(w, { manifest: '../books.json' })],
      ['원고.md', (w) => row(w, { manifest: '원고/1장.md' })],
      ['package.json', (w) => (put(join(w.given, 'books/mine/package.json'), { name: 'x' }), row(w, { manifest: 'package.json' }))],
      ['없는 파일', (w) => row(w, { manifest: 'none.json' })],
      ['안으로 가는 고리', (w) => (renameSync(w.file, join(dirname(w.file), 'real.json')), symlinkSync('real.json', w.file))],
      ['밖으로 가는 고리', (w) => (renameSync(w.file, join(w.top, 'out.json')), symlinkSync(join(w.top, 'out.json'), w.file))],
      ['고리 폴더', (w) => (renameSync(dirname(w.file), join(w.given, 'books/mine/real')), symlinkSync('real', dirname(w.file)))],
      ['고리인 책 폴더', (w) => (renameSync(join(w.given, 'books/mine'), join(w.given, 'books/real')), symlinkSync('real', join(w.given, 'books/mine')))],
      ['하드 링크', (w) => linkSync(w.file, join(w.top, 'same.json'))],
      ['진척 파일과 같음', (w) => row(w, { dashboard: 'desk/list.json' })],
      ...(posix ? [['아무나 고칠 수 있는 파일', (w: W) => chmodSync(w.file, 0o666)], ['아무나 고칠 수 있는 폴더', (w: W) => chmodSync(join(w.given, 'books/mine'), 0o777)]] as [string, (w: W) => void][] : []),
      ['대소문자만 다른 폴더', (w) => (renameSync(join(w.given, 'books/mine'), join(w.given, 'books/tmp')), renameSync(join(w.given, 'books/tmp'), join(w.given, 'books/Mine')))],
      ['대소문자만 다른 파일', (w) => (renameSync(w.file, join(dirname(w.file), 'tmp')), renameSync(join(dirname(w.file), 'tmp'), join(dirname(w.file), 'List.json')))],
    ]
    for (const [what, change] of ways) {
      await db().execute(sql`truncate writer.books cascade`)
      const w = await lay()
      await fix(w)
      const { seal } = await look(w)
      change(w)
      const before = snap(w.top)
      const r = await w.ask('POST', '/mine/write', { seal })
      expect([what, r.status, JSON.stringify(r.json).includes(w.top), snap(w.top)]).toEqual([what, 409, false, before])
    }
    // 같은 묶음의 사용자가 쓸 수 있는 것은 받는다
    await db().execute(sql`truncate writer.books cascade`)
    const w = await lay()
    await fix(w)
    if (posix) (chmodSync(w.file, 0o664), chmodSync(dirname(w.file), 0o775))
    expect([(await w.write('mine')).status, posix ? statSync(w.file).mode & 0o777 : 0o664]).toEqual([200, 0o664])
  })

  it('직전 파일을 남기지 못하면 적지 않는다. 책마다 10개, 곁의 남의 파일은 그대로 (FB28)', async () => {
    const w = await lay()
    await fix(w)
    const out = join(w.top, 'outside')
    mkdirSync(out)
    for (const lay of [() => symlinkSync(out, join(w.mine, 'writing-backups')), () => writeFileSync(join(w.mine, 'writing-backups'), 'x')]) {
      lay()
      const before = [snap(w.given), snap(out)]
      const r = await w.write('mine')
      expect([r.status, r.json.detail.startsWith('직전 파일을 남기지 못해'), [snap(w.given), snap(out)]]).toEqual([409, true, before])
      unlinkSync(join(w.mine, 'writing-backups'))
    }
    const kept = join(w.mine, 'writing-backups/given-mine')
    for (let i = 0; i < 12; i++) {
      await w.ask('PATCH', '/mine/posts/p1', { description: `메모 ${i}` })
      const was = readFileSync(w.file)
      const r = await w.write('mine')
      expect([r.status, readFileSync(r.json.backup).equals(was)]).toEqual([200, true])
      if (!i) for (const n of ['내 것.json', '20260101T000000000Z-zzzzzzzz.json']) writeFileSync(join(kept, n), 'x')
    }
    const names = readdirSync(kept)
    expect([names.length, names.filter((n) => /^\d{8}T\d{9}Z-[0-9a-f]{8}\.json$/.test(n)).length, names.includes('내 것.json')]).toEqual([12, 10, true])
  })

  it('쓰는 사이에 끊기거나 바뀌어도 매니페스트는 앞의 것 아니면 새것이다. 남은 임시 파일과 옛 후보는 알리기만 한다 (FB26)', async () => {
    const w = await lay()
    await fix(w)
    const who = [db(), { shelf: join(w.mine, 'writing'), given: w.given, from: 'beside' }, { dir: w.mine, own: false }, 'mine', () => undefined] as Parameters<typeof previewOf>
    const was = readFileSync(w.file, 'utf8')
    for (const step of ['backup', 'swap']) {
      const { seal } = await previewOf(...who)
      await expect(writeBack(who, seal!, { at: (s) => { if (s === step) throw Object.assign(new Error('/secret'), { code: 'ENOSPC' }) } })).rejects.toThrow()
      expect([step, readFileSync(w.file, 'utf8') === was, readdirSync(dirname(w.file)).length]).toEqual([step, true, 2])
    }
    const { seal } = await previewOf(...who)
    await expect(writeBack(who, seal!, { at: (s) => { if (s === 'swap') writeFileSync(w.file, `${was}\n`) } })).rejects.toThrow('그사이')
    expect(readFileSync(w.file, 'utf8')).toBe(`${was}\n`)
    writeFileSync(w.file, was)
    writeFileSync(join(dirname(w.file), '.making-0123456789ab'), '쓰다 만 것')
    const old = join(dirname(w.file), 'desk/collect/manifest.candidate.json')
    put(old, '{"옛": 1}')
    const seen = await look(w)
    expect([seen.leftovers, seen.candidate]).toEqual([['.making-0123456789ab'], true])
    expect([(await w.ask('POST', '/mine/write', { seal: seen.seal })).status, readFileSync(old, 'utf8'), existsSync(join(dirname(w.file), '.making-0123456789ab'))]).toEqual([200, '{"옛": 1}', true])
  })

  describe('고침 하나 버리기 (FB27)', () => {
    const drop = async (w: W, target: string, field: string) => {
      const c = (await look(w)).cells.find((x: any) => x.target === target && x.field === field)
      return w.ask('POST', '/mine/drop', { seal: c.seal, ids: c.ids })
    }
    const log = async () => ((await db().execute(sql`select id, target, field, outcome, settled_at is null as open from writer.edits order by id`)) as any).rows
    it('한 칸을 여러 번 고친 것이 모두 dropped로 닫히고 다른 칸은 그대로다. 모두 버리면 파일과 칸의 차례까지 같다. 파일에는 닿지 않는다', async () => {
      const w = (w0 = await lay())
      await fix(w)
      const before = snap(w.given)
      const first = await drop(w, 'post:p1', 'description')
      expect([first.status, first.json.dropped, first.json.preview.cells.length]).toEqual([200, 2, 4])
      expect((await log()).map((e: any) => [e.outcome, e.open])).toEqual([['dropped', false], ['dropped', false], ...Array.from({ length: 5 }, () => [null, true])])
      expect((await drop(w, 'post:p2', 'description')).json.detail).toContain('이미 파일에 있는 값')
      for (const [t, f] of [['post:p1', 'checks.facts'], ['post:p3', 'checks.metaphor'], ['group:two', 'include']]) expect((await drop(w, t, f)).status).toBe(200)
      expect(JSON.stringify(await inDb())).toBe(JSON.stringify(MINE))
      expect([snap(w.given), (await log()).length, (await w.ask('POST', '/mine/import')).status]).toEqual([before, 7, 200])
    })
    it('점검표가 있는 글 · 한쪽만 버리기 · 점검표에 그 점검이 없던 글', async () => {
      const shape = { groups: [{ slug: 'a', posts: [{ key: 'p', checks: { mine: 1, facts: 'hold' } }, { key: 'q' }] }] }
      const w = (w0 = await lay(shape))
      await w.ask('PATCH', '/mine/posts/p', { checks: { facts: 'agree', metaphor: 'agree' } })
      await w.ask('PATCH', '/mine/posts/q', { checks: { facts: 'agree', metaphor: 'agree' } })
      expect((await drop(w, 'post:q', 'checks.facts')).status).toBe(200)
      expect((await inDb()).groups[0].posts[1].checks).toEqual({ facts: null, metaphor: 'agree' })
      for (const [t, f] of [['post:q', 'checks.metaphor'], ['post:p', 'checks.facts'], ['post:p', 'checks.metaphor']]) expect((await drop(w, t, f)).status).toBe(200)
      expect(JSON.stringify(await inDb())).toBe(JSON.stringify(shape))
    })
    it('그사이 고쳤거나 · 이미 버렸거나 · 번호가 섞였으면 409이고 아무것도 바뀌지 않는다', async () => {
      const w = await lay()
      await fix(w)
      const cells = (await look(w)).cells
      const [memo, facts] = cells
      const same = async (body: object, status = 409) => {
        const before = await log()
        expect([(await w.ask('POST', '/mine/drop', body)).status, await log()]).toEqual([status, before])
      }
      await same({ seal: memo.seal, ids: [...memo.ids, ...facts.ids] })
      await same({ seal: facts.seal, ids: memo.ids })
      await same({ seal: memo.seal, ids: memo.ids.slice(1) })
      await same({ seal: memo.seal, ids: [] }, 400)
      await same({ seal: memo.seal, ids: memo.ids, target: 'post:p2' }, 400)
      await w.ask('PATCH', '/mine/posts/p1', { description: '또' })
      await same({ seal: memo.seal, ids: memo.ids })
      const now = (await look(w)).cells[0]
      const both = await Promise.all([1, 2].map(() => w.ask('POST', '/mine/drop', { seal: now.seal, ids: now.ids })))
      expect(both.map((r) => r.status)).toEqual([200, 409])
    })
    it('파일이 바뀌어 적기도 들이기도 막혔을 때 나갈 길이 된다. 파일에서 사라진 글은 고치기 앞의 값으로', async () => {
      const w = (w0 = await lay())
      await w.ask('PATCH', '/mine/posts/p2', { description: '화면의 값' })
      await w.ask('PATCH', '/mine/posts/p3', { description: '사라질 글의 메모' })
      const m = structuredClone(MINE) as any
      m.groups[0].posts[1].description = '손으로 쓴 값'
      m.groups[1].posts = []
      put(w.file, m)
      const seen = await look(w)
      expect([seen.seal, seen.cells.map((c: any) => [c.now, c.state]), (await w.ask('POST', '/mine/import')).status]).toEqual([undefined, [['손으로 쓴 값', 'clash'], [null, 'gone']], 409])
      expect((await drop(w, 'post:p3', 'description')).status).toBe(200)
      expect((await drop(w, 'post:p2', 'description')).status).toBe(200)
      expect([(await inDb()).groups[0].posts[1].description, (await w.ask('POST', '/mine/import')).status]).toEqual(['손으로 쓴 값', 200])
    })
  })
  it('같은 id가 두 자리에 있으면 적지도 버리지도 않는다. 개발 사이트는 둘 다 403 (FB29)', async () => {
    const w = await lay()
    await fix(w)
    const cell = (await look(w)).cells[0]
    shelfOf(join(w.mine, 'writing'), { mine: ['x'] })
    const before = snap(w.top)
    expect([(await w.write('mine')).status, (await w.ask('POST', '/mine/drop', { seal: cell.seal, ids: cell.ids })).status, snap(w.top)]).toEqual([409, 409, before])
    const t = world({ site: 'team' })
    expect([(await t.ask('POST', '/g1/write', {})).status, (await t.ask('POST', '/g1/drop', {})).status]).toEqual([403, 403])
  })
})
