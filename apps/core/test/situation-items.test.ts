// 상황에 담기 · 빼기 (이슈 #196 걸음 3-1, docs/spec/spec-situations.md 4-1절, docs/security/security-situations.md SI12). 글은 지어낸 것이다.
// 길에 넣은 요청이 DB까지 간다: 내장 DB로 늘, 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT를 준 때만 (db-lab.ts). 상황 폴더는 임시 폴더
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import part from '../../core-api/src/parts/situations'
import { AWAY_REASON, GONE_REASON, isItemsRoute, SITUATION_OFF_REASON } from '../../core-api/src/situations'
import { lookCapture, saveCapture, undoCapture } from '../../../packages/db/src/capture'
import type { Db } from '../../../packages/db/src/client'
import { parseItems } from '../../../packages/db/src/situation-items'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const [A, B, AWAY, DELETED] = ['s-aaaaaa', 's-bbbbbb', 's-cccccc', 's-dddddd']
const DIR = realpathSync(mkdtempSync(join(tmpdir(), 'situation-items-')))
const put = (id: string, over: object = {}) => writeFileSync(join(DIR, `${id}.json`), JSON.stringify({ id, kind: 'situation', label: '표식이름', draws: ['writer'], ...over }))
beforeEach(() => {
  put(A)
  put(B)
  put(AWAY, { away: '2026-12-01' })
  put(DELETED, { away: '2026-12-01', deleted: '2026-12-02T03:04:05Z' })
})
afterAll(() => {
  vi.unstubAllEnvs()
  rmSync(DIR, { recursive: true, force: true })
})

// deny = 문이 쓰는 엄한 검사 자리 (server.ts의 pressed). 실제 문지기는 assembly-api.test.ts
function apiOf(db: Db, { site = 'author', dir = DIR }: { site?: 'author' | 'team'; dir?: string } = {}) {
  vi.stubEnv('MADELEINE_SITUATIONS_DIR', site === 'team' && dir === '' ? undefined : dir)
  const app = new Hono().basePath('/api')
  part.open(db, { id: site, pressed: () => null }).mount({ get: () => undefined, post: (p: string, b: never) => app.post(p, b) } as never)
  return async (id: string, body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) => {
    const res = await app.request(`/api/situations/${id}/items`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
    const text = await res.text()
    expect([res.headers.get('cache-control'), /표식이름|situation-items-/.test(text)]).toEqual(['no-store', false]) // 이름 · 경로가 답에 없다 (SI5)
    return { status: res.status, body: JSON.parse(text) as Record<string, unknown> }
  }
}
const seq = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i)

describe('본문', () => {
  it('아는 칸 · 아는 꼴만. 메모는 받지 않는다', () => {
    expect(parseItems({ add: ['link:1', 'link:1', 'keyword:2'] })).toEqual({ add: ['link:1', 'keyword:2'], remove: [] })
    for (const bad of [null, [], 'x', {}, { add: [] }, { add: 'link:1' }, { add: [1] }, { add: ['memo:1'] }, { add: ['link:0'] }, { add: ['link:01'] }, { add: ['link:1 '] }, { add: ['link:2147483648'] }, { add: ['links:1'] }, { add: ['link:1'], at: 1 }, { add: ['link:1'], remove: ['link:1'] }])
      expect(() => parseItems(bad), JSON.stringify(bad)).toThrow()
  })
  it('겹침을 뺀 200개까지', () => {
    const add = seq(1, 200).map((n) => `link:${n}`)
    expect(parseItems({ add: [...add, ...add] }).add.length).toBe(200)
    expect(() => parseItems({ add, remove: ['keyword:1'] })).toThrow('한 번에 200개까지')
  })
  it('길의 꼴', () => {
    expect(isItemsRoute('POST', `/api/situations/${A}/items`)).toBe(true)
    for (const [m, p] of [['GET', `${A}/items`], ['POST', A], ['POST', `${A}/items/`], ['POST', 'S-A/items'], ['POST', `a/${A}/items`], ['POST', '%2e%2e/items'], ['POST', '/items']]) expect([m, p, isItemsRoute(m, `/api/situations/${p}`)]).toEqual([m, p, false])
  })
})

describe.each(LABS)('담기 · 빼기 — $name', (lab) => {
  let db: LabDb
  let send: ReturnType<typeof apiOf>
  const sql = () => db.owner.sql
  const state = async () => ({
    links: [...(await sql()`select id, situation_ids as s, label_ids as l, updated_at as u, deleted_at as d from portal.links order by id`)],
    keywords: [...(await sql()`select id, situation_ids as s, label_ids as l, updated_at as u, deleted_at as d from portal.keywords order by id`)],
  })
  const edits = async () => [...(await sql()`select "table" as t, row_id as r, field as f, before as b, after as a from portal.edits order by id`)] as { t: string; r: number; f: string; b: unknown; a: unknown }[]
  const heldBy = async (id: string) => (await state()).links.filter((r) => (r as unknown as { s: string[] }).s.includes(id)).length
  // 거절: 줄도 고친 기록도 그대로
  const refused = async (id: string, body: unknown, status: number, detail: unknown, more: object = {}, headers?: Record<string, string>) => {
    const before = [await state(), await edits()]
    const r = await send(id, body, headers)
    expect([r.status, r.body]).toEqual([status, { detail, ...more }])
    expect([await state(), await edits()]).toEqual(before)
  }
  beforeAll(async () => {
    db = await openLab(lab, 'situation_items_test')
    await db.apply(TAGS)
  }, 60_000)
  beforeEach(async () => {
    send = apiOf(db.owner.db)
    await sql().unsafe(`truncate portal.links, portal.keywords, portal.edits restart identity cascade;
      insert into portal.links (url, label_ids, updated_at) select 'https://example.com/mock-' || n, '{7}', '2026-12-01T00:00:00Z' from generate_series(1, 205) n;
      insert into portal.keywords (term, term_key, updated_at) select '목업 ' || n, '목업 ' || n, '2026-12-01T00:00:00Z' from generate_series(1, 5) n;
      update portal.links set deleted_at = now() where id = 205`)
  })
  afterAll(() => db?.drop())

  it('200개를 담고 되돌린다. 고친 때 · 레이블은 그대로, 고친 기록은 줄마다 한 칸', async () => {
    const before = await state()
    const add = seq(1, 200).map((n) => `link:${n}`)
    expect(await send(A, { add: [...add].reverse() })).toEqual({ status: 200, body: { added: add, removed: [], had: 0 } })
    const now = await state()
    expect(await heldBy(A)).toBe(200)
    expect(now.links.map((r) => ({ ...r, s: [] }))).toEqual(before.links)
    const log = await edits()
    expect([log.length, log[0]]).toEqual([200, { t: 'portal.links', r: 1, f: 'situationIds', b: [], a: [A] }])
    expect((await send(A, { remove: add })).body).toEqual({ added: [], removed: add, had: 0 })
    expect(await state()).toEqual(before)
    expect((await edits()).length).toBe(400)
  }, 30_000)
  it('섞인 것: 이미 담긴 것은 had로 세고 새것만 돌려준다. 여러 상황은 글자 차례. 담기지 않은 것을 빼도 바뀌는 것이 없다', async () => {
    await send(B, { add: ['link:1', 'keyword:1'] })
    await send(A, { add: ['link:2'] })
    const n = (await edits()).length
    expect((await send(A, { add: ['keyword:1', 'link:2', 'link:1'], remove: ['keyword:2'] })).body).toEqual({ added: ['link:1', 'keyword:1'], removed: [], had: 1 })
    const now = await state()
    expect([now.links[0].s, now.links[1].s, now.keywords[0].s]).toEqual([[A, B], [A], [A, B]])
    expect((await edits()).slice(n).map((e) => [e.t, e.r, e.b, e.a])).toEqual([['portal.links', 1, [B], [A, B]], ['portal.keywords', 1, [B], [A, B]]])
  })
  it('하나가 휴지통이거나 없으면 하나도 안 담긴다. 그 번호를 준다', async () => {
    const why = '없거나 휴지통에 있는 것이 있어 하나도 바꾸지 않았다'
    await refused(A, { add: ['link:1', 'link:205', 'keyword:1'] }, 400, why, { items: ['link:205'] })
    await refused(A, { add: ['link:1', 'keyword:99', 'link:999'] }, 400, why, { items: ['link:999', 'keyword:99'] })
    await refused(A, { remove: ['link:205'] }, 400, why, { items: ['link:205'] })
  })
  it('한 줄 20개까지. 넘는 것이 하나 있으면 모두 안 한다', async () => {
    const twenty = seq(10, 20).map((n) => `s-aaaa${n}`)
    await sql()`update portal.links set situation_ids = ${twenty} where id = 3`
    await refused(A, { add: ['link:1', 'link:3'] }, 400, '하나는 상황 20개까지 담긴다. 하나도 담지 않았다', { items: ['link:3'] })
  })
  it('본문: 201개 · 메모 · 모르는 칸 · JSON이 아님 · 다른 종류 · 큰 것', async () => {
    await refused(A, { add: seq(1, 201).map((n) => `link:${n}`) }, 400, '한 번에 200개까지')
    await refused(A, { add: ['link:1', 'memo:1'] }, 400, '담는 것은 link:<번호> · keyword:<번호>의 목록이어야 한다')
    await refused(A, { add: ['link:1'], situationIds: [B] }, 400, 'add · remove만 받는다')
    await refused(A, '{', 400, '본문이 JSON이 아니다')
    await refused(A, { add: ['link:1'] }, 415, 'application/json만 받는다', {}, { 'content-type': 'text/plain' })
    await refused(A, ' '.repeat(16 * 1024) + '{"add":["link:1"]}', 413, '본문이 너무 크다 (16KB까지)')
  })
  it('치워 둔 상황에는 담지 못하고 빼기는 된다. 지운 것 · 없는 것 · 틀린 파일은 404', async () => {
    await refused(AWAY, { add: ['link:1'] }, 409, AWAY_REASON)
    await sql()`update portal.links set situation_ids = ${[AWAY, DELETED]} where id = 1`
    await refused(AWAY, { add: ['link:2'], remove: ['link:1'] }, 409, AWAY_REASON)
    expect((await send(AWAY, { remove: ['link:1'] })).body.removed).toEqual(['link:1'])
    for (const id of [DELETED, 's-zzzzzz', 'ceo', 'student-middle']) for (const body of [{ add: ['link:1'] }, { remove: ['link:1'] }]) await refused(id, body, 404, GONE_REASON)
    put(B, { draws: [] })
    await refused(B, { add: ['link:1'] }, 404, GONE_REASON)
  })
  it('줄을 잠근 뒤에 상황이 치워졌으면 되돌린다', async () => {
    const real = db.owner.db
    const late = new Proxy(real, { get: (t, k) => (k === 'transaction' ? (job: never) => (put(A, { away: '2026-12-01' }), t.transaction(job)) : Reflect.get(t, k)) })
    send = apiOf(late as Db)
    await refused(A, { add: ['link:1'] }, 409, AWAY_REASON)
  })
  it('개발 사이트: 폴더를 적지 않았으면 403', async () => {
    send = apiOf(db.owner.db, { site: 'team', dir: '' })
    await refused(A, { add: ['link:1'] }, 403, SITUATION_OFF_REASON)
  })
  it('DB가 읽기 전용이면 문을 지나왔어도 403', async () => {
    const readOnly = Object.assign(new Error('x'), { cause: { code: '25006' } })
    send = apiOf({ transaction: async () => Promise.reject(readOnly) } as unknown as Db)
    await refused(A, { add: ['link:1'] }, 403, '이 사이트는 DB를 읽기만 한다')
    send = apiOf({ transaction: async () => Promise.reject(new Error(`표식이름 ${DIR}`)) } as unknown as Db)
    await refused(A, { add: ['link:1'] }, 500, '담지 못했다. 하나도 바뀌지 않았다')
  })
  it('담은 뒤에는 앞선 저장을 되돌리지 않는다 — 담은 링크가 사라지지 않게', async () => {
    const text = 'https://example.com/held-later'
    const saved = await saveCapture(real(), text, (await lookCapture(real(), text)).seal)
    if (saved.result !== 'saved') throw new Error(saved.result)
    await send(A, { add: [`link:${saved.trace.link}`] })
    expect(await undoCapture(real(), saved.trace)).toEqual({ result: 'edited' })
  })
  const real = () => db.owner.db
  it.runIf(lab.server)('두 요청이 겹쳐도 둘 다 남는다', async () => {
    const add = seq(1, 60).map((n) => `link:${n}`)
    const all = await Promise.all([send(A, { add }), send(B, { add: [...add].reverse() }), send(A, { add: ['keyword:1', ...add] })])
    expect(all.map((r) => r.status)).toEqual([200, 200, 200])
    expect((await state()).links.slice(0, 60).filter((r) => JSON.stringify(r.s) !== JSON.stringify([A, B]))).toEqual([])
    expect((await edits()).length).toBe(121)
  })
})
