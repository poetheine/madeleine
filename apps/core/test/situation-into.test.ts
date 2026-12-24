// 저장할 때 담기 — 서버 (이슈 #196 걸음 3-2, docs/spec/spec-situations.md 4-2절, docs/security/security-situations.md SI14). 글은 지어낸 것이다.
// 폼(POST /data/<표>)과 친 주소(/data/portal.links/capture) 두 길. 내장 DB로 늘, 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT를 준 때만 (db-lab.ts). 상황 폴더는 임시 폴더
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountCapture } from '../../core-api/src/capture'
import { answerError } from '../../core-api/src/error-detail'
import { situationStatesOf } from '../../core-api/src/situations'
import { createRow, trashRow, updateRow } from '../../../packages/db/src/data'
import type { PageSchema } from '../../../schemas/page-schema'
import keywordsPage from '../../../schemas/pages/ceo/keywords.json'
import linksPage from '../../../schemas/pages/ceo/links.json'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const PAGES = [linksPage, keywordsPage] as unknown as PageSchema[]
const [A, B, AWAY, DELETED] = ['s-aaaaaa', 's-bbbbbb', 's-cccccc', 's-dddddd']
const DIR = realpathSync(mkdtempSync(join(tmpdir(), 'situation-into-')))
const put = (id: string, over: object = {}) => writeFileSync(join(DIR, `${id}.json`), JSON.stringify({ id, kind: 'situation', label: '표식이름', draws: ['writer'], ...over }))
beforeEach(() => {
  put(A)
  put(B)
  put(AWAY, { away: '2026-12-01' })
  put(DELETED, { away: '2026-12-01', deleted: '2026-12-02T03:04:05Z' })
})
afterAll(() => rmSync(DIR, { recursive: true, force: true }))

describe.each(LABS)('저장할 때 담기 — $name', (lab) => {
  let db: LabDb
  let app: InstanceType<typeof Hono>
  const sql = () => db.owner.sql
  const states = situationStatesOf(() => DIR)
  const send = async (path: string, body: unknown) => {
    const res = await app.request(`/data/${path}`, { method: 'POST', body: JSON.stringify(body) })
    const text = await res.text()
    expect(/표식이름|situation-into-/.test(text)).toBe(false) // 이름 · 경로가 답에 없다 (SI5)
    return { status: res.status, body: JSON.parse(text) }
  }
  type Line = { id: number; s: string[]; l: number[]; gone: boolean; u: string }
  const rows = async () => [...(await sql()`select id, situation_ids as s, label_ids as l, deleted_at is not null as gone, updated_at::text as u from portal.links order by id`)] as unknown as Line[]
  const all = async () => JSON.stringify([await rows(), [...(await sql()`select id from portal.keywords order by id`)], [...(await sql()`select id from portal.edits order by id`)], [...(await sql()`select id from portal.labels order by id`)]])
  const CAP = 'portal.links/capture'
  const look = async (text: string, situationIds?: string[]) => (await send(`${CAP}/look`, { text, ...(situationIds && { situationIds }) })).body
  const save = async (text: string, situationIds?: string[]) => (await send(CAP, { text, seal: (await look(text, situationIds)).seal, ...(situationIds && { situationIds }) })).body
  const undo = async (receipt: string) => (await send(`${CAP}/undo`, { receipt })).body
  beforeAll(async () => {
    db = await openLab(lab, 'situation_into_test')
    await db.apply(TAGS)
    app = new Hono()
    app.onError(answerError as never)
    mountCapture(app as never, db.owner.db, states)
    app.post('/data/:table', async (c) => c.json((await createRow(db.owner.db, PAGES, c.req.param('table'), await c.req.json(), states)) as never))
  }, 60_000)
  beforeEach(async () => {
    await sql().unsafe('truncate portal.links, portal.keywords, portal.labels, portal.keyword_links, portal.edits restart identity cascade')
  })
  afterAll(() => db?.drop())

  describe('폼', () => {
    const ways = [['portal.links', { url: 'https://example.com/a' }], ['portal.keywords', { term: '목업' }]] as const
    it('켠 채면 담기고 끄면 안 담긴다. 고친 기록은 새 줄 하나이고 거기에 함께 적힌다', async () => {
      for (const [table, values] of ways) {
        const { status, body } = await send(table, { ...values, situationIds: [B, A, A] })
        expect([status, body.situationIds]).toEqual([200, [A, B]])
        const [e] = [...(await sql()`select field, after from portal.edits where "table" = ${table}`)] as unknown as { field: string; after: { situationIds: string[] } }[]
        expect([e.field, e.after.situationIds]).toEqual(['(new)', [A, B]])
      }
      await sql().unsafe('truncate portal.links, portal.keywords, portal.edits restart identity cascade')
      for (const [table, values] of ways) for (const off of [{}, { situationIds: [] }]) expect((await send(table, { ...values, ...('url' in values ? { url: `${values.url}${JSON.stringify(off).length}` } : { term: `${values.term}${JSON.stringify(off).length}` }), ...off })).body.situationIds).toEqual([])
      expect([...(await sql()`select id from portal.edits where after::text like '%situationIds%'`)].length).toBe(0)
    })
    it('하나라도 쓰는 중이 아니면 줄도 생기지 않는다', async () => {
      const before = await all()
      for (const [table, values] of ways) {
        for (const [ids, status, detail] of [[[A, AWAY], 409, '그사이 치워 둔 상황이다. 저장하지 않았다'], [[A, DELETED], 404, '없는 상황이다. 저장하지 않았다'], [['s-zzzzzz'], 404, '없는 상황이다. 저장하지 않았다']] as const)
          expect(await send(table, { ...values, situationIds: ids })).toEqual({ status, body: { detail } })
        for (const bad of ['s-aaaaaa', [1], ['../x'], null, Array.from({ length: 21 }, (_, i) => `s-aaaa${10 + i}`)]) expect([bad, (await send(table, { ...values, situationIds: bad })).status]).toEqual([bad, 400])
      }
      expect(await all()).toBe(before)
    })
    it('고치기는 situationIds를 받지 않는다. 상황을 모르는 부름도, 다른 표도', async () => {
      await send('portal.links', { url: 'https://example.com/a' })
      const why = /화면에서 고칠 수 없다/
      await expect(updateRow(db.owner.db, PAGES, 'portal.links', 1, { situationIds: [A] })).rejects.toThrow(why)
      await expect(createRow(db.owner.db, PAGES, 'portal.links', { url: 'https://example.com/b', situationIds: [A] })).rejects.toThrow(why)
      await expect(createRow(db.owner.db, PAGES, 'portal.labels', { name: '목업', situationIds: [A] }, states)).rejects.toThrow(why)
      expect((await rows()).map((r) => r.s)).toEqual([[]])
    })
  })

  describe('친 주소', () => {
    const URL_A = 'https://mock.example/a'
    it('새 링크: 본 것과 저장된 것이 같고, 되돌리면 휴지통으로 가며 상황에서도 빠진다', async () => {
      const { plan } = await look(URL_A, [B, A])
      expect(plan.situationIds).toEqual([A, B])
      const done = await save(URL_A, [A, B])
      expect([done.result, (await rows())[0].s]).toEqual(['saved', [A, B]])
      expect((await undo(done.receipt)).result).toBe('undone')
      expect((await rows()).map((r) => [r.gone, r.s])).toEqual([[true, []]])
      // 상황 밖에서 다시 저장하면 담기지 않은 채 살아난다
      expect((await save(URL_A)).result).toBe('saved')
      expect((await rows()).map((r) => [r.gone, r.s])).toEqual([[false, []]])
    })
    it('있는 링크: 더하기만 한다. 상황만 더하면 고친 때는 그대로이고, 되돌리면 이번 것만 빠진다', async () => {
      await sql()`insert into portal.links (url, label_ids, situation_ids, updated_at) values (${URL_A}, '{}', ${[B]}, '2026-12-01T00:00:00Z')`
      const [was] = await rows()
      const p = (await look(URL_A, [A, B])).plan
      expect([p.how, p.situationIds, p.was.situationIds]).toEqual(['had', [A], [B]])
      const done = await save(URL_A, [A, B])
      expect((await rows())[0]).toEqual({ ...was, s: [A, B] })
      expect([...(await sql()`select field, before, after from portal.edits`)]).toEqual([{ field: 'situationIds', before: [B], after: [A, B] }])
      expect(await undo(done.receipt)).toEqual({ result: 'undone', how: 'had', kept: 0 })
      expect((await rows())[0]).toEqual(was)
      expect((await look(URL_A, [B])).plan.situationIds).toEqual([])
      expect((await save(URL_A, [B])).result).toBe('changed') // 더할 것이 없으면 저장하지 않는다
    })
    it('휴지통의 링크: 되살리며 담고, 되돌리면 앞의 것만 담긴 채 휴지통으로', async () => {
      await sql()`insert into portal.links (url, situation_ids, deleted_at) values (${URL_A}, ${[B]}, now())`
      const done = await save(URL_A, [A])
      expect((await rows()).map((r) => [r.gone, r.s])).toEqual([[false, [A, B]]])
      await undo(done.receipt)
      expect((await rows()).map((r) => [r.gone, r.s])).toEqual([[true, [B]]])
    })
    it('본 뒤에 상황을 치우거나 지우면 저장되지 않고, 담지 않는 새 계획이 온다. 봉인 뒤 id를 바꿔도', async () => {
      const text = `${URL_A} #새것`
      const before = await all()
      const { seal } = await look(text, [A])
      const swapped = await send(CAP, { text, seal, situationIds: [B] })
      expect([swapped.body.result, swapped.body.plan.situationIds]).toEqual(['changed', [B]])
      expect((await send(CAP, { text, seal })).body.result).toBe('changed')
      for (const over of [{ away: '2026-12-23' }, { away: '2026-12-23', deleted: '2026-12-23T00:00:00Z' }]) {
        put(A, over)
        const r = (await send(CAP, { text, seal, situationIds: [A] })).body
        expect([r.result, r.plan.situationIds]).toEqual(['changed', []])
      }
      expect(await all()).toBe(before)
    })
    it('링크를 넣다 실패하면 레이블도 담기도 남지 않는다', async () => {
      const before = await all()
      const { seal } = await look(`${URL_A} #새것`, [A])
      await sql().unsafe(`create function portal.stop_it() returns trigger language plpgsql as $$ begin raise exception 'no'; end $$; create trigger stop_it before insert on portal.edits for each row when (new."table" = 'portal.links') execute function portal.stop_it()`)
      const real = console.error
      console.error = () => undefined
      try {
        expect((await send(CAP, { text: `${URL_A} #새것`, seal, situationIds: [A] })).status).toBe(500)
        expect((await send('portal.links', { url: URL_A, situationIds: [A] })).status).toBe(500)
      } finally {
        console.error = real
        await sql().unsafe('drop trigger stop_it on portal.edits; drop function portal.stop_it()')
      }
      expect(await all()).toBe(before)
    })
    it('담은 뒤 상황을 치웠어도 되돌린다. 꼴이 틀린 id는 400, 20개를 넘으면 까닭', async () => {
      const done = await save(URL_A, [A])
      put(A, { away: '2026-12-23' })
      expect((await undo(done.receipt)).result).toBe('undone')
      expect((await rows())[0].s).toEqual([])
      expect((await send(`${CAP}/look`, { text: URL_A, situationIds: 'x' })).status).toBe(400)
      expect((await send(`${CAP}/undo`, { receipt: 'x', situationIds: [] })).status).toBe(400)
      await sql()`update portal.links set situation_ids = ${Array.from({ length: 20 }, (_, i) => `s-aaaa${10 + i}`)}`
      const p = (await look(URL_A, [B])).plan
      expect([p.how, p.why]).toEqual([null, '링크 하나는 상황 20개까지 담긴다'])
    })
    it('휴지통으로 옮긴 폼의 줄은 담긴 수에서 빠진다', async () => {
      const { heldCounts } = await import('../../../packages/db/src/situation-held')
      await send('portal.links', { url: URL_A, situationIds: [A] })
      expect((await heldCounts(db.owner.db)).get(A)).toEqual({ links: 1, keywords: 0 })
      await trashRow(db.owner.db, 'portal.links', 1)
      expect((await heldCounts(db.owner.db)).get(A)?.links ?? 0).toBe(0)
    })
  })
})
