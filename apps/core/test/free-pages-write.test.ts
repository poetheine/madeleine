// 자유 페이지를 쓰는 길 (이슈 #240 단위 3 · 4의 서버 쪽, docs/security/security-free-pages.md FP7 · FP12 ~ FP16 · FP18). 읽는 길은 free-pages.test.ts, 화면은 free-pages-screen · free-pages-edit.test.ts
// 사용자의 실제 폴더는 보지 않는다 — 모두 시험마다 새로 만든 임시 폴더이고, 쓰는 사이트로 볼 때는 집 폴더도 임시 폴더다. 이름은 지어낸 것
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { FREE_PAGE_REASONS, freePageStoreOf } from '../../core-api/src/free-page-store'
import { mountFreePages, NO_FREE_PAGE } from '../../core-api/src/free-pages'
import { homeLive } from '../../core-api/src/home/live'
import { mountHome } from '../../core-api/src/home/route'
import { BACKUPS_KEEP, REAL_IO, WRITE_REASONS, type Io } from '../../core-api/src/home/store'
import part from '../../core-api/src/parts/free-pages'
import { originsOf, SITES } from '../../core-api/src/site'
import type { Db } from '../../../packages/db/src/client'
import { readFreePages } from '../../../packages/db/src/free-page-file'
import { USER_FOLDER } from '../../../packages/db/src/user-folder'
import { isFileCard, ISSUE_TURNS, LOCAL_SERVICES, NOW } from '../../../schemas/home-cards'
import { FREE_PAGE_LIMITS, orderBetween } from '../../../schemas/free-page-schema'

vi.setConfig({ testTimeout: 30_000 }) // 파일을 여러 번 저장한다(fsync). 시험을 많이 함께 돌리면 5초를 넘는다
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'free-pages-write-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
afterEach(() => void vi.unstubAllEnvs())
let n = 0
const fresh = () => {
  const d = join(TMP, String(n++))
  mkdirSync(d, { mode: 0o700 })
  return d
}
const [A, B, C, D] = ['b-aaaaaaaa', 'b-bbbbbbbb', 'b-cccccccc', 'b-dddddddd']
const put = (dir: string, id: string, over: object | string = {}) => writeFileSync(join(dir, `${id}.json`), typeof over === 'string' ? over : JSON.stringify({ id, owner: 'ceo', label: '지어낸 페이지', order: 1, ...over }))
const putCards = (dir: string, id: string, owner: string, cards: object[]) => {
  mkdirSync(join(dir, id), { recursive: true, mode: 0o700 })
  writeFileSync(join(dir, id, `${owner}.json`), JSON.stringify({ persona: owner, cards }))
}
const heading = (id: string, title = `제목 ${id}`) => ({ id, title, source: { kind: 'heading' } })
const add = (id: string, title?: string) => ({ op: 'card-add', card: heading(id, title) })
// 폴더 아래의 모든 것: 이름 · 때 · 권한 · 바이트
const snap = (dir: string): unknown[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .map((e) => join(e.parentPath, e.name))
    .sort()
    .map((f) => [f.slice(dir.length), lstatSync(f).mtimeMs, lstatSync(f).mode, lstatSync(f).isFile() ? readFileSync(f).toString('hex') : ''])
const bytes = (dir: string) => snap(dir).map((x) => [(x as unknown[])[0], (x as unknown[])[3]])

const untouchable = new Proxy({}, {
  get() {
    throw new Error('DB에 닿으면 안 된다')
  },
}) as unknown as Db
type Door = { kind: string; team: unknown; shape: (m: string, p: string) => boolean; deny: (a: object) => string | null }
const GOOD = { 'sec-fetch-site': 'same-origin', origin: `http://127.0.0.1:${SITES.team.web}`, 'content-type': 'application/json' } // 시험의 프로세스는 개발 사이트다 (gate/origin.ts)
// 묶음을 문까지 그대로 붙인다. 홈의 길도 곁에 — 둘이 서로의 폴더를 건드리지 않는지 보게
function apiOf(dir: string | undefined, o: { site?: 'author' | 'team'; live?: (x: unknown) => boolean; home?: string } = {}) {
  const site = o.site ?? 'team'
  if (site === 'author' && !process.env.HOME?.startsWith(TMP)) throw new Error('쓰는 사이트의 시험에는 집 폴더도 임시 폴더로 바꾼다 — 사용자의 진짜 폴더에 쓰게 된다')
  vi.stubEnv('MADELEINE_FREE_PAGES_DIR', dir)
  const own = part.open(untouchable, { id: site, pressed: () => null, livePersona: o.live })
  const app = new Hono().basePath('/api')
  const road = (method: 'get' | 'post') => (p: string, body: never) => {
    const door = own.routes[`${method.toUpperCase()} ${p}` as keyof typeof own.routes] as unknown as Door
    app[method](p, async (c, next) => {
      if (!door.shape(c.req.method, c.req.path)) return c.json({ detail: '꼴' }, 404)
      const why = door.deny({ method: c.req.method, secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') })
      return why ? c.json({ detail: why }, 403) : next()
    })
    app[method](p, body)
  }
  own.mount({ get: road('get'), post: road('post') } as never)
  if (o.home) mountHome(app as never, { placeOf: () => ({ dir: o.home!, own: false }), origins: originsOf(SITES.team), readLinks: async () => [], log: () => undefined })
  const send = async (path: string, body: unknown = {}, headers: Record<string, string> = GOOD) => {
    const res = await app.request(`/api${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, body: JSON.parse(text), text }
  }
  const get = async (path: string) => (await app.request(`/api${path}`, { headers: { 'sec-fetch-site': 'same-origin' } })).json()
  return { send, get, cards: (id: string, action: string, body?: unknown) => send(`/free-pages/${id}/cards/${action}`, body) }
}
type Api = ReturnType<typeof apiOf>
const save = async (api: Api, id: string, ops: object[], seen?: string) => api.cards(id, 'save', { seen: seen ?? (await api.cards(id, 'read')).body.seen, ops })
const list = (dir: string, owner = 'ceo') => readFreePages(dir).pages.filter((p) => p.owner === owner && !p.deleted)
const seenOf = (dir: string, id: string) => readFreePages(dir).pages.find((p) => p.id === id)!.seen

describe('저장할 자리 (FP12)', () => {
  it('저장 · 확인 · 되돌리기는 그 페이지의 폴더에만 쓴다. home/ 전체의 바이트가 같다', async () => {
    const [dir, home] = [fresh(), fresh()]
    put(dir, A)
    put(dir, B)
    const api = apiOf(dir, { home })
    // 주인의 진짜 홈에 카드 · 확인 사본 · 직전 파일이 모두 있게
    for (const id of ['h1', 'h2']) expect((await api.send('/home/ceo/save', { seen: (await api.send('/home/ceo/read')).body.seen, ops: [add(id)] })).status).toBe(200)
    expect(readdirSync(home).sort()).toEqual(['.backups', '.confirmed', 'ceo.json'])
    const [mine, defs] = [snap(home), [A, B].map((id) => readFileSync(join(dir, `${id}.json`), 'utf8'))]

    expect((await save(api, A, [add('one')])).status).toBe(200)
    writeFileSync(join(dir, A, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [heading('one'), heading('two')] })) // 화면 밖에서
    const { seen } = (await api.cards(A, 'read')).body
    expect((await api.cards(A, 'seen', { seen, id: 'two' })).status).toBe(200)
    expect((await save(api, A, [{ op: 'card-remove', id: 'one' }])).status).toBe(200)
    expect((await api.cards(A, 'undo', { seen: (await api.cards(A, 'read')).body.seen })).status).toBe(200)
    expect((await api.get(`/free-pages/${A}?owner=ceo`)).home.sections.map((s: { id: string }) => s.id)).toEqual(['one', 'two'])

    expect(snap(home)).toEqual(mine)
    expect([A, B].map((id) => readFileSync(join(dir, `${id}.json`), 'utf8'))).toEqual(defs)
    expect(existsSync(join(dir, B))).toBe(false)
  })
  it('없는 · 치운 · 틀린 · 주인이 없는 페이지 → 404이고 만들어진 것 0. 홈의 길은 페이지 id를 모른다', async () => {
    const [dir, home] = [fresh(), fresh()]
    put(dir, A, { deleted: '2026-12-02T03:04:05Z' })
    put(dir, B, '{')
    put(dir, C, { owner: 'p-zzzzzzzz' })
    const before = snap(dir)
    const api = apiOf(dir, { home, live: (id) => id === 'ceo' })
    for (const id of [A, B, C, D]) for (const action of ['read', 'save', 'undo']) {
      const r = await api.cards(id, action, action === 'read' ? {} : { seen: 'none', ...(action === 'save' && { ops: [add('x')] }) })
      expect([id, action, r.status, r.body]).toEqual([id, action, 404, { detail: NO_FREE_PAGE }])
    }
    for (const id of ['ceo', 'b-7f3k2a', '..%2fceo']) expect((await api.cards(id, 'read')).status).toBe(404)
    expect((await api.send('/home/b-7f3k2a9c/save', { seen: 'none', ops: [add('x')] })).status).toBe(404)
    expect([snap(dir), snap(home)]).toEqual([before, []])
  })
  it('읽는 사이에 치웠으면 쓰지 않는다', async () => {
    const dir = fresh()
    put(dir, A)
    const app = new Hono().basePath('/api')
    const live = () => true
    let away = false
    const store = freePageStoreOf(() => dir, () => true, false, live)
    // 바로가기의 링크를 기다리는 사이에 다른 창이 치운다
    mountFreePages(app as never, { dirOf: () => dir, own: false, store, livePersona: live, readKeywords: async () => [], readLinks: async (ids) => {
      if (!away) store.change(A, seenOf(dir, A), { action: 'delete' })
      away = true
      return ids.map((id) => ({ id, url: 'https://mock.example/a', origin: 'hand', deletedAt: null }))
    } })
    const r = await app.request(`/api/free-pages/${A}/cards/save`, { method: 'POST', headers: GOOD, body: JSON.stringify({ seen: 'none', ops: [{ op: 'card-add', card: { id: 'go', title: '지어낸 링크', source: { kind: 'shortcut', to: 'link:1' } } }] }) })
    expect([away, r.status, existsSync(join(dir, A))]).toEqual([true, 404, false])
  })
})

describe('페이지마다 따로 (FP13)', () => {
  it('둘을 번갈아 저장하고 하나만 되돌리면 다른 것은 바이트까지 그대로다', async () => {
    const dir = fresh()
    put(dir, A)
    put(dir, B)
    const api = apiOf(dir)
    for (const [id, card] of [[A, 'a1'], [B, 'b1'], [A, 'a2'], [B, 'b2']]) expect((await save(api, id, [add(card)])).body.undo).toBe(true)
    const other = snap(join(dir, B))
    const r = await api.cards(A, 'undo', { seen: (await api.cards(A, 'read')).body.seen })
    expect([r.status, r.body.undo]).toEqual([200, false])
    expect(JSON.parse(readFileSync(join(dir, A, 'ceo.json'), 'utf8')).cards.map((c: { id: string }) => c.id)).toEqual(['a1'])
    expect(snap(join(dir, B))).toEqual(other)
    expect((await api.cards(B, 'read')).body.undo).toBe(true)
  })
  it('두 창: 나중 것이 409이고 앞의 것이 남는다. 직전 파일은 페이지마다 스물까지', async () => {
    const dir = fresh()
    put(dir, A)
    const api = apiOf(dir)
    const { seen } = (await api.cards(A, 'read')).body
    expect((await save(api, A, [add('first')], seen)).status).toBe(200)
    const late = await save(api, A, [add('late')], seen)
    expect([late.status, late.body.detail]).toEqual([409, WRITE_REASONS.changed])
    expect(readFileSync(join(dir, A, 'ceo.json'), 'utf8')).not.toContain('late')
    for (let i = 0; i < BACKUPS_KEEP + 3; i++) await save(api, A, [i % 2 ? { op: 'card-remove', id: 'x' } : add('x')])
    expect(readdirSync(join(dir, A, '.backups')).length).toBe(BACKUPS_KEEP)
  })
  it('폴더 0700 · 파일 0600. 첫 저장 때 처음 생긴다', async () => {
    const dir = fresh()
    put(dir, A)
    const api = apiOf(dir)
    await api.cards(A, 'read')
    expect(existsSync(join(dir, A))).toBe(false)
    for (const id of ['x', 'y']) await save(api, A, [add(id)])
    for (const f of [A, `${A}/ceo.json`, `${A}/.confirmed`, `${A}/.confirmed/ceo.json`, `${A}/.backups`]) expect([f, (lstatSync(join(dir, f)).mode & 0o777).toString(8)]).toEqual([f, f.endsWith('.json') ? '600' : '700'])
  })
  it('자리가 고리거나 남이 고칠 수 있으면 쓰지 않는다', async () => {
    const api = (dir: string) => apiOf(dir)
    const tryIt = async (dir: string) => {
      const a = api(dir)
      const r = await a.cards(A, 'save', { seen: 'none', ops: [add('x')] })
      const made = await a.send('/free-pages', { owner: 'ceo', label: '지어낸 것' })
      return [r.status, made.status]
    }
    // 정의의 폴더가 고리
    const real = fresh()
    put(real, A)
    const linked = join(fresh(), 'pages')
    symlinkSync(real, linked)
    const was = snap(real)
    expect(await tryIt(linked)).toEqual([404, 500])
    expect(snap(real)).toEqual(was)
    // 남이 고칠 수 있는 폴더
    chmodSync(real, 0o777)
    expect(await tryIt(real)).toEqual([409, 500])
    chmodSync(real, 0o700)
    expect(bytes(real)).toEqual(was.map((x) => [(x as unknown[])[0], (x as unknown[])[3]]))
    // 페이지의 폴더 · 확인 사본의 폴더가 주인의 진짜 홈으로 가는 고리
    for (const name of [A, join(A, '.confirmed')]) {
      const [dir, home] = [fresh(), fresh()]
      put(dir, A)
      writeFileSync(join(home, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [heading('mine')] }))
      if (name !== A) mkdirSync(join(dir, A), { mode: 0o700 })
      symlinkSync(home, join(dir, name))
      const mine = snap(home)
      expect([(await api(dir).cards(A, 'read')).status, (await tryIt(dir))[0]]).toEqual([409, 409])
      expect(snap(home)).toEqual(mine)
    }
  })
  it('자료 카드 넷은 저장이 거절한다. CEO의 홈에서는 받는다 (FP7)', async () => {
    const [dir, home] = [fresh(), fresh()]
    put(dir, A)
    const api = apiOf(dir, { home })
    for (const table of [...Object.keys(ISSUE_TURNS), LOCAL_SERVICES, NOW]) {
      const ops = [{ op: 'card-add', card: { id: 'x', title: '지어낸 카드', empty: '비었다', source: { kind: 'file', ref: '지어낸 사본', table } } }]
      const page = await api.cards(A, 'save', { seen: 'none', ops })
      expect([table, isFileCard({ kind: 'file', table }), page.status, page.text.includes('홈에서만')]).toEqual([table, true, 400, true])
      const [seen, id] = [(await api.send('/home/ceo/read')).body.seen, `mine-${table}`]
      expect([table, (await api.send('/home/ceo/save', { seen, ops: [{ op: 'card-add', card: { ...ops[0].card, id } }] })).status]).toEqual([table, 200])
    }
    expect(existsSync(join(dir, A))).toBe(false)
  })
})

describe('쓰는 문 (FP14)', () => {
  const WRITES = [['', { owner: 'ceo', label: '지어낸 것' }], [`/${A}/rename`, { label: '새 이름' }], [`/${A}/move`, { before: null }], [`/${A}/delete`, {}], [`/${A}/cards/save`, { ops: [add('x')] }]] as const
  it('머리 없음 · 다른 Origin · 다른 사이트 → 403. 자리가 없는 사이트도 403. 쓰인 것 0', async () => {
    const dir = fresh()
    put(dir, A)
    const was = snap(dir)
    const bad: Record<string, string>[] = [{ 'content-type': 'application/json' }, { ...GOOD, origin: 'http://other.test' }, { ...GOOD, 'sec-fetch-site': 'cross-site' }, { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }]
    const api = apiOf(dir)
    for (const [path, body] of WRITES) for (const headers of bad) expect([path, (await api.send(`/free-pages${path}`, { ...body, seen: seenOf(dir, A) }, headers)).status]).toEqual([path, 403])
    const closed = apiOf(undefined)
    for (const [path, body] of WRITES) expect([path, (await closed.send(`/free-pages${path}`, body)).body.detail]).toEqual([path, FREE_PAGE_REASONS.closed])
    expect(snap(dir)).toEqual(was)
    const doors = Object.entries(part.open(untouchable, { id: 'team', pressed: () => null }).routes).filter(([k]) => k.startsWith('POST'))
    expect(doors.map(([, d]) => [d.kind, 'team' in d && d.team])).toEqual(doors.map(() => ['pressed', 'FREE_PAGES_DIR']))
    expect(doors.length).toBe(6)
  })
  it('쓰는 사이트는 정해진 자리에만 쓴다. 변수로 옮긴 자리는 읽기만', async () => {
    const home = fresh()
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    const moved = fresh()
    put(moved, A)
    expect((await apiOf(moved, { site: 'author' }).send('/free-pages', { owner: 'ceo', label: '지어낸 것' })).status).toBe(403)
    const api = apiOf(undefined, { site: 'author' })
    const made = await api.send('/free-pages', { owner: 'ceo', label: '지어낸 것' })
    expect([made.status, (await save(api, made.body.id, [add('x')])).status]).toEqual([201, 200])
    const mine = join(home, USER_FOLDER, 'free-pages')
    expect([readdirSync(mine).sort(), (lstatSync(mine).mode & 0o777).toString(8)]).toEqual([[made.body.id, `${made.body.id}.json`], '700'])
  })
  it('본문: 아는 칸만 · JSON만 · 16KB까지. 주인은 만들 때 한 번, 지금 있는 페르소나만', async () => {
    const dir = fresh()
    put(dir, A)
    const was = snap(dir)
    const api = apiOf(dir, { live: (id) => id === 'ceo' || id === 'p-aaaaaaaa' })
    const seen = seenOf(dir, A)
    const bad: [string, unknown, number][] = [
      ['', { owner: 'ceo', label: '지어낸 것', id: D }, 400],
      ['', { owner: 'ceo', label: '지어낸 것', order: 3 }, 400],
      ['', { owner: 'ceo', label: '' }, 400],
      ['', { owner: 'ceo', label: '가'.repeat(41) }, 400],
      ['', { label: '지어낸 것' }, 400],
      ['', { owner: 'p-bbbbbbbb', label: '지운 페르소나' }, 400],
      ['', { owner: 's-aaaaaa', label: '상황' }, 400],
      ['', { owner: A, label: '페이지' }, 400],
      ['', '[]', 400],
      ['', '{', 400],
      ['', JSON.stringify({ owner: 'ceo', label: '가'.repeat(9000) }), 413],
      [`/${A}/rename`, { seen, label: '새 이름', owner: 'writer' }, 400],
      [`/${A}/rename`, { label: '새 이름' }, 400],
      [`/${A}/move`, { seen, before: 3 }, 400],
      [`/${A}/move`, { seen }, 400],
      [`/${A}/move`, { seen, before: null, order: 1 }, 400],
      [`/${A}/delete`, { seen, deleted: 'x' }, 400],
      [`/${D}/rename`, { seen, label: '새 이름' }, 404],
      [`/${A}/rename`, { seen: '0'.repeat(64), label: '새 이름' }, 409],
    ]
    for (const [path, body, status] of bad) expect([path, body, (await api.send(`/free-pages${path}`, body)).status]).toEqual([path, body, status])
    expect((await api.send('/free-pages', {}, { ...GOOD, 'content-type': 'text/plain' })).status).toBe(415)
    expect(snap(dir)).toEqual(was)
    expect((await api.send('/free-pages', { owner: 'p-aaaaaaaa', label: '만든 페르소나의 것' })).status).toBe(201)
  })
})

describe('만들기 · 이름 · 차례 (FP15)', () => {
  it('만든 것은 그 페르소나의 맨 끝에 선다. 답에 이름이 없다', async () => {
    const dir = fresh()
    put(dir, A, { order: 7 })
    put(dir, B, { order: 90, owner: 'writer' })
    const r = await apiOf(dir).send('/free-pages', { owner: 'ceo', label: ' 새것 ' })
    expect([r.status, Object.keys(r.body).sort(), r.body.order, /^b-[a-z0-9]{8}$/.test(r.body.id)]).toEqual([201, ['id', 'order', 'seen'], 8, true])
    expect(list(dir).map((p) => p.label)).toEqual(['지어낸 페이지', '새것'])
    expect(JSON.parse(readFileSync(join(dir, `${r.body.id}.json`), 'utf8'))).toEqual({ id: r.body.id, owner: 'ceo', label: '새것', order: 8 })
    expect(existsSync(join(dir, r.body.id))).toBe(false) // 카드의 폴더는 첫 저장 때
  })
  it('이름 바꾸기는 이름만. 옮기기 한 번에 파일 하나만 바뀐다', async () => {
    const dir = fresh()
    for (const [i, id] of [A, B, C, D].entries()) put(dir, id, { order: i + 1, $schema: '../x.json' })
    const api = apiOf(dir)
    const changed = async (path: string, body: object) => {
      const was = new Map(bytes(dir) as [string, string][])
      expect((await api.send(`/free-pages${path}`, body)).status).toBe(200)
      return (bytes(dir) as [string, string][]).filter(([f, b]) => was.get(f) !== b).map(([f]) => f)
    }
    expect(await changed(`/${B}/rename`, { seen: seenOf(dir, B), label: '새 이름' })).toEqual([`/${B}.json`])
    expect(JSON.parse(readFileSync(join(dir, `${B}.json`), 'utf8'))).toEqual({ id: B, owner: 'ceo', label: '새 이름', order: 2, $schema: '../x.json' })
    for (const [id, before, order] of [[C, A, [C, A, B, D]], [C, B, [A, C, B, D]], [A, null, [C, B, D, A]], [A, C, [A, C, B, D]]] as const) {
      expect(await changed(`/${id}/move`, { seen: seenOf(dir, id), before })).toEqual([`/${id}.json`])
      expect(list(dir).map((p) => p.id)).toEqual(order)
    }
    const gone = await api.send(`/free-pages/${A}/move`, { seen: seenOf(dir, A), before: 'b-zzzzzzzz' })
    expect([gone.status, gone.body.detail]).toEqual([409, FREE_PAGE_REASONS.place])
  })
  it('같은 두 이웃 사이로 100번 옮겨도 차례가 매번 맞다', () => {
    const dir = fresh()
    for (const [i, id] of [A, B, C, D].entries()) put(dir, id, { order: i + 1 })
    const store = freePageStoreOf(() => dir, () => true, false, () => true)
    for (let i = 0; i < 100; i++) {
      const [x, y] = i % 2 ? [B, C] : [C, B] // 가운데 둘이 서로의 앞으로
      store.change(x, seenOf(dir, x), { action: 'move', before: y })
      expect([i, list(dir).map((p) => p.id)]).toEqual([i, [A, x, y, D]])
    }
  }, 30_000)
  it('손으로 적은 같은 수 · 아주 큰 수: 옮겨지거나 까닭이 나온다', () => {
    const dir = fresh()
    for (const id of [A, B, C]) put(dir, id, { order: 5 })
    const store = freePageStoreOf(() => dir, () => true, false, () => true)
    store.change(C, seenOf(dir, C), { action: 'move', before: B })
    expect(list(dir).map((p) => p.id)).toEqual([A, C, B])
    put(dir, D, { order: Number.MAX_VALUE })
    expect(() => store.create({ owner: 'ceo', label: '지어낸 것' })).toThrow(FREE_PAGE_REASONS.tight)
    expect([orderBetween(1, 2), orderBetween(null, null), orderBetween(3, 3), orderBetween(2 ** 60, null)]).toEqual([1.5, 1, null, null])
  })
  it('다시 매기다 끊겨도 파일마다 온전하고 보이는 차례가 같다. 쓰다 끊기면 앞 파일 그대로', () => {
    for (let stop = 0; stop < 3; stop++) {
      const dir = fresh()
      for (const id of [A, B, C]) put(dir, id, { order: 5 })
      let left = stop
      const io: Io = { ...REAL_IO, rename: ((from: string, to: string) => {
        if (left-- <= 0) throw new Error('끊김')
        renameSync(from, to)
      }) as Io['rename'] }
      const store = freePageStoreOf(() => dir, () => true, false, () => true)
      expect(() => store.change(C, seenOf(dir, C), { action: 'move', before: B }, io)).toThrow(FREE_PAGE_REASONS.write)
      expect([stop, list(dir).map((p) => p.id), readFreePages(dir).wrong, readdirSync(dir).filter((f) => f.endsWith('.tmp'))]).toEqual([stop, [A, B, C], 0, []])
    }
  })
  it('틀린 파일은 덮지 않는다. 치운 것과 틀린 것까지 세어 한도에서 멈춘다', async () => {
    const dir = fresh()
    put(dir, A, { extra: 1 })
    const api = apiOf(dir)
    expect((await api.send(`/free-pages/${A}/rename`, { seen: 'x', label: '새 이름' })).body.detail).toBe(FREE_PAGE_REASONS.bad)
    for (let i = 1; i < FREE_PAGE_LIMITS.files; i++) writeFileSync(join(dir, `b-${String(i).padStart(8, '0')}.json`), i % 2 ? '{' : JSON.stringify({ id: `b-${String(i).padStart(8, '0')}`, owner: 'ceo', label: '치운 것', order: 1, deleted: '2026-12-02T03:04:05Z' }))
    const r = await api.send('/free-pages', { owner: 'ceo', label: '지어낸 것' })
    expect([r.status, r.body.detail, readdirSync(dir).length]).toEqual([409, FREE_PAGE_REASONS.full, FREE_PAGE_LIMITS.files])
  })
})

describe('치우기 · 되돌리기 (FP16 · FP17)', () => {
  it('정의의 deleted와 되돌린 자리만 바뀐다. 카드 폴더는 바이트까지 같고 기다리던 카드는 그대로 기다린다', async () => {
    const dir = fresh()
    put(dir, A, { order: 1 })
    put(dir, B, { order: 2 })
    const api = apiOf(dir)
    await save(api, A, [add('one')])
    // 화면 밖에서 자료를 읽는 카드로 바꿔 놓았다 → 확인을 기다린다
    writeFileSync(join(dir, A, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [{ id: 'one', title: '지어낸 카드', source: { kind: 'table', table: 'portal.links', row: { text: 'label' } } }] }))
    const states = async () => (await api.get(`/free-pages/${A}?owner=ceo`)).home.sections.map((s: { check?: { state: string } }) => s.check?.state)
    const [cards, waits] = [snap(join(dir, A)), await states()]
    expect(waits).toEqual(['waiting'])
    const away = await api.send(`/free-pages/${A}/delete`, { seen: seenOf(dir, A) })
    expect([away.status, typeof away.body.deleted, list(dir).map((p) => p.id)]).toEqual([200, 'string', [B]])
    expect((await api.get('/free-pages?deleted=1')).pages.map((p: { id: string; seen: string }) => [p.id, p.seen])).toEqual([[A, away.body.seen]])
    expect((await api.cards(A, 'save', { seen: 'x', ops: [] })).status).toBe(404) // 열려 있던 다른 창
    for (const action of ['delete', 'rename', 'move']) expect([action, (await api.send(`/free-pages/${A}/${action}`, { seen: away.body.seen, ...(action === 'rename' ? { label: '새 이름' } : action === 'move' ? { before: null } : {}) })).status]).toEqual([action, 404])
    const back = await api.send(`/free-pages/${A}/restore`, { seen: away.body.seen })
    expect([back.status, back.body.deleted, list(dir).map((p) => p.id)]).toEqual([200, undefined, [B, A]])
    expect((await api.send(`/free-pages/${A}/restore`, { seen: back.body.seen })).body.detail).toBe(FREE_PAGE_REASONS.kept)
    expect([snap(join(dir, A)), await states()]).toEqual([cards, waits])
  })
  it('주인이 지워지면 고치지 못하고, 주인이 돌아오면 페이지도 같다', async () => {
    const dir = fresh()
    put(dir, A, { owner: 'p-aaaaaaaa' })
    putCards(dir, A, 'p-aaaaaaaa', [heading('one')])
    let there = true
    const api = apiOf(dir, { live: (id) => id === 'ceo' || (there && id === 'p-aaaaaaaa') })
    const was = [snap(dir), await api.get(`/free-pages/${A}?owner=p-aaaaaaaa`)]
    there = false
    expect([(await api.cards(A, 'read')).status, (await api.send(`/free-pages/${A}/rename`, { seen: seenOf(dir, A), label: '새 이름' })).status]).toEqual([404, 404])
    there = true
    expect([snap(dir), await api.get(`/free-pages/${A}?owner=p-aaaaaaaa`)]).toEqual(was)
  })
})

describe('켜 둔 화면에 알리기 (FP18)', () => {
  const nap = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const listen = (dir: string, fs = { readdir, lstat }) => {
    const live = homeLive(() => [], fs as never, undefined, undefined, () => [null, dir])
    const ear = live.join()!
    let rings = 0
    ear.wake = () => void rings++
    return { live, ear, rang: async (what: string) => {
      for (let i = 0; i < 300 && !rings; i++) await nap(10)
      expect([what, rings > 0, ear.home]).toEqual([what, true, true])
      rings = 0
    }, rings: () => rings }
  }
  it('정의 · 카드 · 확인 사본이 바뀌면 home 한 번. 파일을 열지 않고, 고리와 꼴이 틀린 폴더에는 들어가지 않는다', async () => {
    const [dir, other] = [fresh(), fresh()]
    put(dir, A)
    putCards(dir, A, 'ceo', [])
    writeFileSync(join(other, 'ceo.json'), '{}')
    symlinkSync(other, join(dir, B))
    mkdirSync(join(dir, 'other'))
    const looked: string[] = []
    const l = listen(dir, { readdir: ((d: string) => (looked.push(d), readdir(d))) as never, lstat })
    await nap(100)
    expect(looked.sort()).toEqual([dir, join(dir, A)])
    put(dir, A, { label: '다른 이름' })
    await l.rang('정의')
    putCards(dir, A, 'ceo', [heading('one')])
    await l.rang('카드')
    mkdirSync(join(dir, A, '.confirmed'))
    writeFileSync(join(dir, A, '.confirmed', 'ceo.json'), '{}')
    await l.rang('확인 사본')
    writeFileSync(join(other, 'ceo.json'), '{ }')
    await nap(1400)
    expect(l.rings()).toBe(0)
    l.live.leave(l.ear)
  }, 20_000)
  it('폴더 300개: 한 바퀴의 때를 잰다. 그보다 많아도 300개까지만 들어간다', async () => {
    const dir = fresh()
    for (let i = 0; i < 320; i++) {
      const id = `b-${String(i).padStart(8, '0')}`
      put(dir, id)
      putCards(dir, id, 'ceo', [])
      mkdirSync(join(dir, id, '.confirmed'))
    }
    let first = 0
    let last = 0
    const into = new Set<string>()
    const timed = <T,>(f: (p: string) => Promise<T>) => async (p: string) => {
      first ||= performance.now()
      if (/b-\d{8}$/.test(p)) into.add(p)
      const r = await f(p)
      last = performance.now()
      return r
    }
    const l = listen(dir, { readdir: timed(readdir as (p: string) => Promise<string[]>) as never, lstat: timed(lstat) as never })
    await nap(700)
    l.live.leave(l.ear)
    console.log(`폴더 300개 한 바퀴 ${Math.round(last - first)}ms`)
    expect([into.size, last - first < 700]).toEqual([300, true])
  }, 20_000)
})
