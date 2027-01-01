// 마이그레이션 0022 — 책장의 표 portal.library (이슈 #211, docs/spec/spec-bookshelf.md 3절, docs/security/security-bookshelf.md BS1 · BS2). 책은 지어낸 것이다.
// 그리고 표에 묶인 데이터 길 (3 · 4절, BS3). 표가 없을 때 있던 것이 그대로인지도 본다. 내장 DB로 늘, 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT를 준 때만 (db-lab.ts)
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createRow, listRows, listTrash, loadPages, restoreRow, trashRow, updateRow } from '../../../packages/db/src/data'
import { attachLink } from '../../../packages/db/src/keywords'
import { labelUsage } from '../../../packages/db/src/labels'
import { listMemos, putMemo, restoreMemo, trashMemo } from '../../../packages/db/src/memos'
import { parseMemoPut } from '../../../packages/db/src/memo-rules'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const TAG = '0022_library'
const FIELDS = '0023_library_fields' // 지금의 코드가 읽는 칸. 이 파일의 일은 library-fields-db.test.ts가 본다
const sqlOf = (tag: string) => readFileSync(new URL(`../../../packages/db/migrations/${tag}.sql`, import.meta.url), 'utf8')
const { pages } = loadPages()
const put = (text: string, base: number | null = null) => {
  const r = parseMemoPut({ persona: 'ceo', text, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', base })
  if (!r.ok) throw new Error(r.why)
  return r.value
}
const uidOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('파일', () => {
  it('표 하나를 만드는 문장뿐이다. 있던 표도 권한도 건드리지 않는다', () => {
    const all = sqlOf(TAG).split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)
    expect([all.length, all[0].startsWith('CREATE TABLE "portal"."library" ('), all[0].match(/;/g)?.length]).toEqual([1, true, 1])
    expect(/\b(alter|drop|grant|revoke|references|index)\b/i.test(all[0])).toBe(false)
  })
  // 표 정의가 들어오기 전에 마이그레이션을 뽑으면 이 표를 지우는 파일이 나온다
  it('뒤의 마이그레이션이 이 표를 지우지 않는다', () => {
    expect(TAGS.slice(TAGS.indexOf(TAG) + 1).filter((t) => /DROP TABLE "portal"."library"/i.test(sqlOf(t)))).toEqual([])
  })
})

describe.each(LABS)('0021 → 0022 — $name', (lab) => {
  let db: LabDb
  // 링크 · 키워드 · 메모를 만들고 고치고 버리고 되살린다. 끝난 줄을 돌려준다
  const save = async (n: number) => {
    const D = db.owner.db
    const link = Number((await createRow(D, pages, 'portal.links', { url: `https://example.com/mock-${n}`, label: '목업' })).id)
    const keyword = Number((await createRow(D, pages, 'portal.keywords', { term: `목업 낱말 ${n}` })).id)
    for (const [table, id] of [['portal.links', link], ['portal.keywords', keyword]] as const) {
      expect((await updateRow(D, pages, table, id, { note: '고침' })).changed).toBe(1)
      await trashRow(D, table, id)
      expect((await listRows(D, table)).some((r) => r.id === id)).toBe(false)
      await restoreRow(D, table, id)
    }
    expect(await putMemo(D, uidOf(n), put(`목업 메모 ${n}`))).toEqual({ state: 'saved', rev: 1 })
    expect(await trashMemo(D, uidOf(n), 1)).toEqual({ state: 'saved', rev: 1 })
    expect(await restoreMemo(D, uidOf(n), 1)).toEqual({ state: 'saved', rev: 2 })
    return rows()
  }
  const saveBook = (more: object = {}) => createRow(db.owner.db, pages, 'portal.library', { title: '목업 책', ...more })
  const rows = async () => ({ links: await listRows(db.owner.db, 'portal.links'), keywords: await listRows(db.owner.db, 'portal.keywords'), memos: (await listMemos(db.owner.db, 'ceo')).items })
  // 새 표를 뺀 모든 표의 칸 · 제약 · 색인 · 권한
  const shape = async () => {
    const { sql } = db.owner
    return [
      [...(await sql`select table_schema as s, table_name as t, column_name as c, data_type as d, is_nullable as n, column_default as v from information_schema.columns where table_schema in ('writer', 'portal', 'parent') and table_name <> 'library' order by 1, 2, ordinal_position`)],
      [...(await sql`select conrelid::regclass::text as t, conname::text as c, pg_get_constraintdef(oid) as d from pg_constraint where connamespace::regnamespace::text in ('writer', 'portal', 'parent') and conrelid::regclass::text <> 'portal.library' order by 1, 2`)],
      [...(await sql`select indexdef as d from pg_indexes where schemaname in ('writer', 'portal', 'parent') and tablename <> 'library' order by 1`)],
      [...(await sql`select c.oid::regclass::text as t, c.relacl::text as a from pg_class c where c.relnamespace::regnamespace::text in ('writer', 'portal', 'parent') and c.relkind in ('r', 'S') and c.relname not like 'library%' order by 1`)],
    ]
  }
  let without: unknown[]
  let before: { rows: Awaited<ReturnType<typeof rows>>; shape: unknown[][] }
  beforeAll(async () => {
    db = await openLab(lab, 'library_test')
    await db.apply(TAGS.slice(0, TAGS.indexOf(TAG)))
    before = { rows: await save(1), shape: await shape() } // 표가 아직 없을 때도 저장된다 (BS2)
    const gone = Number((await createRow(db.owner.db, pages, 'portal.links', { url: 'https://example.com/mock-gone' })).id)
    await trashRow(db.owner.db, 'portal.links', gone)
    without = [await listRows(db.owner.db, 'portal.library'), (await listTrash(db.owner.db)).map((t) => t.row.id === gone && t.table), await labelUsage(db.owner.db), await saveBook().catch((e) => String(e.message))]
    await db.owner.sql`delete from portal.links where id = ${gone}`
    await db.apply([TAG, FIELDS])
  }, 60_000)
  afterAll(() => db?.drop())

  it('표가 없으면 책의 목록은 비고 휴지통과 레이블 셈은 그대로다. 책의 저장만 실패하고 까닭에 넣은 값이 없다', () => {
    expect(without).toEqual([[], ['portal.links'], {}, 'portal.library: DB 오류 42P01'])
  })
  it('있던 줄 · 표 · 제약 · 색인 · 권한이 그대로다', async () => {
    expect([before.rows.links.length, before.rows.keywords.length, before.rows.memos.length]).toEqual([1, 1, 1])
    expect(before.shape.map((s) => s.length > 10)).toEqual([true, true, true, true])
    expect(await rows()).toEqual(before.rows)
    expect(await shape()).toEqual(before.shape)
  })
  it('링크 · 키워드 · 메모가 그대로 저장 · 고치기 · 휴지통 · 되살리기 된다', async () => {
    const after = await save(2)
    expect([after.links.length, after.keywords.length, after.memos.length]).toEqual([2, 2, 2])
  })

  it('제목만 넣으면 나머지는 처음 값이다', async () => {
    const [r] = await db.owner.sql`insert into portal.library (title) values ('목업 책') returning *, created_at is not null and updated_at is not null as dated`
    const { id, created_at: _c, updated_at: _u, ...rest } = r
    expect(Number(id)).toBeGreaterThan(0)
    expect(rest).toEqual({ title: '목업 책', author: '', status: 'read', place: '', pages: null, page: null, finished: '', note: '', note_url: '', label_ids: [], situation_ids: [], translator: '', publisher: '', example_urls: [], keyword_ids: [], cover_color: '', ink_color: '', isbn: '', deleted_at: null, dated: true })
    const open = await db.owner.sql`select column_name as c from information_schema.columns where table_schema = 'portal' and table_name = 'library' and is_nullable = 'YES' order by 1`
    expect(open.map((x) => x.c)).toEqual(['deleted_at', 'page', 'pages'])
  })

  it('둘째 벽: 길이 · 상태 · 쪽 · 다 읽은 때의 꼴', async () => {
    const add = async (column: string, value: string | number) => {
      const row = JSON.stringify({ title: '목업', [column]: value })
      const names = column === 'title' ? 'title' : `title, ${column}`
      return db.owner.sql.unsafe(`insert into portal.library (${names}) select ${names} from json_populate_record(null::portal.library, '${row.replaceAll("'", "''")}')`).then(() => 'ok', (e: { code?: string }) => e.code)
    }
    const max: [string, number][] = [['title', 200], ['author', 200], ['place', 200], ['note', 500], ['note_url', 2000]]
    for (const [column, n] of max) expect([column, await add(column, '가'.repeat(n)), await add(column, '😀'.repeat(n)), await add(column, '가'.repeat(n + 1))]).toEqual([column, 'ok', 'ok', '23514'])
    const cases: [string, (string | number)[], (string | number)[]][] = [
      ['title', ['a'], ['']],
      ['status', ['reading', 'read'], ['', 'READ', 'done']],
      ['pages', [1, 99999], [0, -1, 100000]],
      ['page', [0, 99999], [-1, 100000]],
      ['finished', ['', '2026', '2026-05', '2026-05-16'], ['26', '2026-', '2026-5', '2026-05-1', '2026-05-16 ', '2026-05-16\n', '2026\n2026', '2026.05', '올해']],
    ]
    for (const [column, good, bad] of cases) {
      for (const v of good) expect([column, v, await add(column, v)]).toEqual([column, v, 'ok'])
      for (const v of bad) expect([column, v, await add(column, v)]).toEqual([column, v, '23514'])
    }
    await db.owner.sql`delete from portal.library`
  })

  it('데이터 길: 제목만으로 만들고, 고치고, 버리고, 되살린다. 기록은 portal.edits에만 남는다', async () => {
    const D = db.owner.db
    const logs = async () => [...(await db.owner.sql`select (select count(*)::int from portal.edits where "table" = 'portal.library') as portal, (select count(*)::int from parent.edits) as parent`)][0]
    const start = await logs()
    const row = await saveBook()
    const id = Number(row.id)
    expect([row.title, row.status, row.pages, row.noteUrl, row.labelIds, row.situationIds]).toEqual(['목업 책', 'read', null, '', [], []])
    const patch = (v: object) => updateRow(D, pages, 'portal.library', id, v)
    expect((await patch({ author: ' 목업 지은이 ', status: 'reading', pages: '300', page: 120, finished: '2026-05', note: '한 줄\n두 줄', noteUrl: 'obsidian://open?vault=Mock&file=독서/의자' })).changed).toBe(7)
    const [now] = await listRows(D, 'portal.library')
    expect(now).toMatchObject({ author: '목업 지은이', status: 'reading', pages: 300, page: 120, finished: '2026-05', note: '한 줄\n두 줄', noteUrl: `obsidian://open?vault=Mock&file=${encodeURIComponent('독서/의자')}` })
    expect((await patch({ status: '' })).row).toMatchObject({ status: 'read', page: 120 })
    await trashRow(D, 'portal.library', id)
    expect([(await listRows(D, 'portal.library')).length, (await listTrash(D)).filter((t) => t.table === 'portal.library').length]).toEqual([0, 1])
    await expect(restoreRow(D, 'portal.library', id, 'cns')).rejects.toMatchObject({ status: 403 })
    await restoreRow(D, 'portal.library', id, 'gliam')
    expect((await listRows(D, 'portal.library')).map((r) => r.id)).toEqual([id])
    expect(await logs()).toEqual({ portal: start.portal + 1 + 7 + 1 + 2, parent: start.parent })
    await expect(patch({ situationIds: ['s-aaaaaa'] })).rejects.toMatchObject({ status: 400 })
    await db.owner.sql`delete from portal.library`
  })

  it('나쁜 주소와 2000자를 넘는 주소는 400이고 줄이 그대로다 — 책과 링크. 까닭에 주소가 없다', async () => {
    const D = db.owner.db
    const good = 'https://example.com/mock-good'
    const long = `https://example.com/${'q'.repeat(1981)}`
    expect(long.length).toBe(2001)
    const book = Number((await saveBook({ noteUrl: good })).id)
    const link = Number((await createRow(D, pages, 'portal.links', { url: good })).id)
    const keyword = Number((await createRow(D, pages, 'portal.keywords', { term: '목업 긴 주소' })).id)
    const all = async () => [await listRows(D, 'portal.library'), await listRows(D, 'portal.links'), await db.owner.sql`select count(*)::int as n from portal.edits`]
    const start = await all()
    const refused = async (job: Promise<unknown>) => {
      const e = await job.then(() => null, (x) => x)
      expect(e).toMatchObject({ status: 400 })
      expect(e.message).not.toMatch(/example|qqq|Mock/)
    }
    for (const bad of [long, 'javascript:void(0)', 'obsidian://open?vault=Mock&file=.obsidian/app']) {
      await refused(updateRow(D, pages, 'portal.library', book, { noteUrl: bad }))
      await refused(saveBook({ noteUrl: bad }))
    }
    for (const bad of [long, 'javascript:void(0)']) {
      await refused(updateRow(D, pages, 'portal.links', link, { url: bad }))
      await refused(createRow(D, pages, 'portal.links', { url: bad }))
      await refused(attachLink(D, keyword, { url: bad, role: 'saved' }))
    }
    expect(await all()).toEqual(start)
    const edge = long.slice(0, 2000)
    expect((await updateRow(D, pages, 'portal.library', book, { noteUrl: edge })).row.noteUrl).toBe(edge)
    expect((await updateRow(D, pages, 'portal.links', link, { url: edge })).row.url).toBe(edge)
    // 전에 들어간 긴 주소: 다른 칸은 고쳐지고 주소는 그대로
    await db.owner.sql`update portal.links set url = ${long} where id = ${link}`
    expect((await updateRow(D, pages, 'portal.links', link, { label: '새 이름' })).row).toMatchObject({ label: '새 이름', url: long })
    // 다른 표의 긴 글은 전처럼 자른다
    expect(String((await createRow(D, pages, 'parent.recipes', { name: '가'.repeat(2001) })).name).length).toBe(2000)
    await db.owner.sql`delete from portal.library`
    await db.owner.sql`delete from portal.links where id = ${link}`
    await db.owner.sql`delete from portal.keywords where id = ${keyword}`
  })

  it('레이블에 붙은 책의 수: 살아 있는 책만 세고, 없는 레이블은 400', async () => {
    await db.apply(['0024_label_scope']) // 책 레이블은 그 뒤의 것
    const D = db.owner.db
    const label = Number((await createRow(D, pages, 'portal.labels', { name: '목업 레이블', scope: 'books' })).id)
    const [one, two] = [await saveBook({ labelIds: [label] }), await saveBook({ labelIds: [label] })]
    expect((await labelUsage(D))[label]).toMatchObject({ keywords: 0, links: 0, library: 2 })
    await trashRow(D, 'portal.library', Number(two.id))
    expect((await labelUsage(D))[label].library).toBe(1)
    await updateRow(D, pages, 'portal.library', Number(one.id), { labelIds: [] })
    expect((await labelUsage(D))[label]).toBe(undefined)
    await expect(saveBook({ labelIds: [label + 99] })).rejects.toMatchObject({ status: 400 })
    await db.owner.sql`delete from portal.library`
    await db.owner.sql`delete from portal.labels where id = ${label}`
  })

  // 목록은 여는 것으로 정했다 (security-bookshelf.md 5절). 권한은 0003의 기본 권한이 저절로 준다
  it('code 계정은 읽기만 된다', async () => {
    const [r] = await db.owner.sql`select has_table_privilege('code', 'portal.library', 'SELECT') as read, has_table_privilege('code', 'portal.library', 'INSERT, UPDATE, DELETE, TRUNCATE') as write, has_sequence_privilege('code', 'portal.library_id_seq', 'USAGE, UPDATE') as seq`
    expect(r).toEqual({ read: true, write: false, seq: false })
    const sql = db.code?.sql ?? db.owner.sql
    if (!db.code) await sql.unsafe('reset role; set role code')
    try {
      expect((await sql`select * from portal.library`).length).toBe(0)
    } finally {
      if (!db.code) await sql.unsafe('reset role; set role neurolens')
    }
  })
})
