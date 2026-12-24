// 마이그레이션 0021 — 상황의 칸 셋 (이슈 #196, docs/security/security-situations.md SI1 · SI2 · 5절). 글은 지어낸 것이다.
// 내장 DB로 늘, 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT를 준 때만 (db-lab.ts)
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { countRows, createRow, listRows, loadPages, restoreRow, trashRow, updateRow } from '../../../packages/db/src/data'
import { listMemos, putMemo, restoreMemo, trashMemo } from '../../../packages/db/src/memos'
import { parseMemoPut } from '../../../packages/db/src/memo-rules'
import { heldCounts } from '../../../packages/db/src/situation-held'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const TAG = '0021_situation_ids'
const TABLES = ['keywords', 'links', 'memos']
const sqlOf = (tag: string) => readFileSync(new URL(`../../../packages/db/migrations/${tag}.sql`, import.meta.url), 'utf8')
const { pages } = loadPages()
const put = (text: string, base: number | null = null) => {
  const r = parseMemoPut({ persona: 'ceo', text, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', base })
  if (!r.ok) throw new Error(r.why)
  return r.value
}
const uidOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('파일 (SI1)', () => {
  it('칸 셋을 더하는 문장뿐이다. 표를 다시 만들지도 제약을 걸지도 않는다', () => {
    expect(sqlOf(TAG).split('--> statement-breakpoint').map((s) => s.trim())).toEqual(TABLES.map((t) => `ALTER TABLE "portal"."${t}" ADD COLUMN "situation_ids" text[] DEFAULT '{}' NOT NULL;`))
  })
  // 표 정의에 칸이 들어오기 전에 마이그레이션을 뽑으면 이 칸을 지우는 파일이 나온다
  it('뒤의 마이그레이션이 이 칸을 지우지 않는다', () => {
    expect(TAGS.slice(TAGS.indexOf(TAG) + 1).filter((t) => /DROP COLUMN "situation_ids"/i.test(sqlOf(t)))).toEqual([])
  })
})

describe.each(LABS)('0020 → 0021 — $name', (lab) => {
  let db: LabDb
  const at = TAGS.indexOf(TAG)
  const made: Record<string, number> = {}
  const save = async (n: number) => {
    const D = db.owner.db
    made.link = Number((await createRow(D, pages, 'portal.links', { url: `https://example.com/mock-${n}`, label: '목업' })).id)
    made.keyword = Number((await createRow(D, pages, 'portal.keywords', { term: `목업 낱말 ${n}` })).id)
    expect(await putMemo(D, uidOf(n), put(`목업 메모 ${n}`))).toEqual({ state: 'saved', rev: 1 })
  }
  // 0020의 꼴에는 새 칸이 없어 지금 표 정의로는 넣지 못한다 — 있던 줄은 SQL로
  const old = async () => {
    await db.owner.sql`insert into portal.links (url, label) values ('https://example.com/mock-1', '목업')`
    await db.owner.sql`insert into portal.keywords (term, term_key) values ('목업 낱말 1', '목업 낱말 1')`
    await db.owner.sql`insert into portal.memos (uid, persona, text, created_at, updated_at) values (${uidOf(1)}, 'ceo', '목업 메모 1', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`
  }
  beforeAll(async () => {
    db = await openLab(lab, 'situation_test')
    await db.apply(TAGS.slice(0, at))
    await old()
    await db.apply([TAG])
  }, 60_000)
  afterAll(() => db?.drop())

  it('있던 줄은 그대로이고 새 칸은 빈 목록이다. 비울 수 없다', async () => {
    const cols = await db.owner.sql`select table_name as t, is_nullable as n, data_type as d from information_schema.columns where table_schema = 'portal' and column_name = 'situation_ids' order by 1`
    expect([...cols]).toEqual(TABLES.map((t) => ({ t, n: 'NO', d: 'ARRAY' })))
    expect((await db.owner.sql`select count(*)::int as n from (select situation_ids from portal.links union all select situation_ids from portal.keywords union all select situation_ids from portal.memos) x where cardinality(situation_ids) = 0`)[0].n).toBe(3)
  })

  it('지금 표 정의의 코드로 링크 · 키워드 · 메모가 그대로 저장 · 고치기 · 휴지통 · 되살리기 된다 (SI2)', async () => {
    const D = db.owner.db
    await save(2)
    for (const [table, id] of [['portal.links', made.link], ['portal.keywords', made.keyword]] as const) {
      expect((await updateRow(D, pages, table, id, { note: '고침' })).changed).toBe(1)
      await trashRow(D, table, id)
      expect((await listRows(D, table)).length).toBe(1)
      await restoreRow(D, table, id)
      expect((await listRows(D, table)).map((r) => r.note)).toEqual(['', '고침'])
    }
    expect(await putMemo(D, uidOf(2), put('고친 메모', 1))).toEqual({ state: 'saved', rev: 2 })
    expect(await trashMemo(D, uidOf(2), 2)).toEqual({ state: 'saved', rev: 2 })
    expect(await restoreMemo(D, uidOf(2), 2)).toEqual({ state: 'saved', rev: 3 })
    expect((await listMemos(D, 'ceo')).items.map((m) => m.text).sort()).toEqual(['고친 메모', '목업 메모 1'])
  })

  it('PATCH와 폼 저장은 situationIds를 받지 않는다. 읽는 답에는 실린다 (SI3)', async () => {
    const D = db.owner.db
    const refused = expect.objectContaining({ status: 400 })
    for (const [table, id, row] of [['portal.links', made.link, { url: 'https://example.com/mock-9' }], ['portal.keywords', made.keyword, { term: '목업 낱말 9' }]] as const) {
      const before = await listRows(D, table)
      expect(before.map((r) => r.situationIds)).toEqual([[], []])
      for (const v of [['s-aaaaaa'], [], 's-aaaaaa', null]) {
        await expect(updateRow(D, pages, table, id, { situationIds: v })).rejects.toEqual(refused)
        await expect(updateRow(D, pages, table, id, { note: '둘', situationIds: v })).rejects.toEqual(refused)
        await expect(createRow(D, pages, table, { ...row, situationIds: v })).rejects.toEqual(refused)
      }
      expect(await listRows(D, table)).toEqual(before)
    }
  })

  it('거름과 담긴 수: 휴지통은 빼고, 메모 표가 없어도 같은 답이다 (SI7)', async () => {
    const D = db.owner.db
    const [A, B] = ['s-aaaaaa', 's-bbbbbb']
    const { sql } = db.owner
    await sql`insert into portal.links (url, situation_ids, deleted_at) values ('https://example.com/held-1', ${[A, B]}, null), ('https://example.com/held-2', ${[A]}, null), ('https://example.com/held-3', ${[A]}, now())`
    await sql`insert into portal.keywords (term, term_key, situation_ids, deleted_at) values ('담긴 낱말', '담긴 낱말', ${[B]}, null), ('버린 낱말', '버린 낱말', ${[B]}, now())`
    await sql`update portal.memos set situation_ids = ${[A]}`
    const look = async () => {
      const q = (id: string) => ({ filter: [`situationIds:situation:${id}`] })
      const rows = []
      for (const t of ['portal.links', 'portal.keywords'] as const) for (const id of [A, B, 's-cccccc']) rows.push([(await listRows(D, t, q(id))).length, (await countRows(D, t, q(id))).count])
      return { held: [...(await heldCounts(D))].sort(), rows }
    }
    const got = await look()
    expect(got).toEqual({ held: [[A, { links: 2, keywords: 0 }], [B, { links: 1, keywords: 1 }]], rows: [[2, 2], [1, 1], [0, 0], [0, 0], [1, 1], [0, 0]] })
    await sql.unsafe('alter table portal.memos rename to memos_away')
    try {
      expect(await look()).toEqual(got)
    } finally {
      await sql.unsafe('alter table portal.memos_away rename to memos')
      await sql.unsafe("delete from portal.links where url like '%/held-%'; delete from portal.keywords where term_key in ('담긴 낱말', '버린 낱말')")
    }
  })

  it('code 계정은 메모를 표 · 칸 · 순번 모두 못 읽고, 새 칸만 골라도 42501. 링크의 새 칸은 읽는다', async () => {
    const [r] = await db.owner.sql`select has_table_privilege('code', 'portal.memos', 'SELECT') as t, has_any_column_privilege('code', 'portal.memos', 'SELECT') as c, has_column_privilege('code', 'portal.memos', 'situation_ids', 'SELECT') as own, has_sequence_privilege('code', 'portal.memos_id_seq', 'SELECT, USAGE') as s, has_column_privilege('code', 'portal.links', 'situation_ids', 'SELECT') as link`
    expect(r).toEqual({ t: false, c: false, own: false, s: false, link: true })
    const sql = db.code?.sql ?? db.owner.sql
    if (!db.code) await sql.unsafe('reset role; set role code')
    try {
      expect(await sql`select situation_ids from portal.memos`.then(() => 'no-error', (e: { code?: string }) => e.code)).toBe('42501')
      expect((await sql`select situation_ids from portal.links`).length).toBe(2)
    } finally {
      if (!db.code) await sql.unsafe('reset role; set role neurolens')
    }
  })
})
