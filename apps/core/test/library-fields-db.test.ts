// 마이그레이션 0023 — 책의 새 칸 일곱 (이슈 #211, docs/plan/plan-book-info.md 16-1절 · 16-8절). 책은 지어낸 것이다.
// 앞뒤로 책의 수와 원래 칸이 같은지, 그 뒤 데이터 길이 새 칸을 어떻게 받는지 본다 (docs/security/security-bookshelf.md BS18 ~ BS20 · BS23 · BS24). 내장 DB로 늘, 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT를 준 때만 (db-lab.ts)
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createRow, listRows, listTrash, loadPages, restoreRow, trashRow, updateRow } from '../../../packages/db/src/data'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const TAG = '0023_library_fields'
const NEW = { translator: '', publisher: '', example_urls: [], keyword_ids: [], cover_color: '', ink_color: '', isbn: '' }
const NEW_KEYS = ['translator', 'publisher', 'exampleUrls', 'keywordIds', 'coverColor', 'inkColor', 'isbn']
const sqlOf = (tag: string) => readFileSync(new URL(`../../../packages/db/migrations/${tag}.sql`, import.meta.url), 'utf8')
const { pages } = loadPages()

describe('파일', () => {
  it('책장에 칸 일곱과 그 칸의 제약을 더하기만 한다', () => {
    const all = sqlOf(TAG).split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)
    const added = all.map((s) => /^ALTER TABLE "portal"\."library" ADD (COLUMN|CONSTRAINT) "([a-z_]+)"[^;]*;$/.exec(s))
    expect(added.every(Boolean)).toBe(true)
    expect(added.filter((m) => m![1] === 'COLUMN').map((m) => m![2])).toEqual(Object.keys(NEW))
    expect(all.filter((s) => /\b(drop|grant|revoke|references|update|delete)\b/i.test(s))).toEqual([])
  })
  // 표 정의에서 칸이 빠진 채로 마이그레이션을 뽑으면 이 칸들을 지우는 파일이 나온다
  it('뒤의 마이그레이션이 이 칸을 지우지 않는다', () => {
    expect(TAGS.slice(TAGS.indexOf(TAG) + 1).filter((t) => new RegExp(`"portal"\\."library" DROP COLUMN "(${Object.keys(NEW).join('|')})"`, 'i').test(sqlOf(t)))).toEqual([])
  })
})

describe.each(LABS)('0022 → 0023 — $name', (lab) => {
  let db: LabDb
  const books = async () => (await db.owner.sql`select * from portal.library order by id`).map((r) => ({ ...r }) as Record<string, unknown>)
  const old = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !Object.hasOwn(NEW, k)))
  const fresh = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => Object.hasOwn(NEW, k)))
  const listed = () => listRows(db.owner.db, 'portal.library')
  // 책장이 아닌 표의 칸 · 제약, 그리고 모든 표의 색인 · 권한
  const shape = async () => {
    const { sql } = db.owner
    return [
      [...(await sql`select table_schema as s, table_name as t, column_name as c, data_type as d, is_nullable as n, column_default as v from information_schema.columns where table_schema in ('writer', 'portal', 'parent') and table_name <> 'library' order by 1, 2, ordinal_position`)],
      [...(await sql`select conrelid::regclass::text as t, conname::text as c, pg_get_constraintdef(oid) as d from pg_constraint where connamespace::regnamespace::text in ('writer', 'portal', 'parent') and conrelid::regclass::text <> 'portal.library' order by 1, 2`)],
      [...(await sql`select indexdef as d from pg_indexes where schemaname in ('writer', 'portal', 'parent') order by 1`)],
      [...(await sql`select c.oid::regclass::text as t, c.relacl::text as a from pg_class c where c.relnamespace::regnamespace::text in ('writer', 'portal', 'parent') and c.relkind in ('r', 'S') order by 1`)],
    ]
  }
  // contype 'n' = NOT NULL (PostgreSQL 18부터 제약으로도 나온다)
  const oldRules = async () => [...(await db.owner.sql`select conname::text as c, pg_get_constraintdef(oid) as d from pg_constraint where conrelid = 'portal.library'::regclass and contype <> 'n' order by 1`)].map((r) => ({ ...r }) as { c: string; d: string })
  let before: { rows: Record<string, unknown>[]; listed: Record<string, unknown>[]; shape: unknown[][]; rules: { c: string; d: string }[] }
  beforeAll(async () => {
    db = await openLab(lab, 'library_fields_test')
    await db.apply(TAGS.slice(0, TAGS.indexOf(TAG)))
    // 새 칸을 아는 지금의 코드는 0022의 표에 넣지 못한다 — 바로 넣는다
    for (let i = 0; i < 46; i++)
      await db.owner.sql`insert into portal.library (title, author, status, pages, page, note, finished, note_url, label_ids) values (${`목업 책 ${i}`}, '목업 지은이', ${i % 5 ? 'read' : 'reading'}, 300, 120, ${i % 3 ? '' : '한 줄\n두 줄'}, ${i % 2 ? '2026-05' : ''}, ${i % 4 ? '' : 'obsidian://open?vault=Mock&file=a'}, '{1,2}')`
    await db.owner.sql`update portal.library set deleted_at = now() where title = '목업 책 45'`
    before = { rows: await books(), listed: await listed(), shape: await shape(), rules: await oldRules() }
    await db.apply([TAG])
  }, 60_000)
  afterAll(() => db?.drop())

  it('책의 수와 원래 칸의 값이 같고, 새 칸은 모두 비어 있다 — 휴지통의 책도', async () => {
    const now = await books()
    expect([before.rows.length, now.length, now.filter((r) => r.deleted_at !== null).length]).toEqual([46, 46, 1])
    expect(now.map(old)).toEqual(before.rows)
    expect(now.map(fresh)).toEqual(now.map(() => NEW))
    // 코드가 마이그레이션보다 먼저 와도 읽기는 됐다: 없는 칸만 빈 채로
    const kept = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !NEW_KEYS.includes(k)))
    expect(before.listed.length).toBe(45)
    expect((await listed()).map(kept)).toEqual(before.listed.map(kept))
  })
  it('다른 표 · 색인 · 권한과 책장의 있던 제약이 그대로다', async () => {
    expect(await shape()).toEqual(before.shape)
    const names = new Set(before.rules.map((r) => r.c))
    const now = await oldRules()
    expect(now.filter((r) => names.has(r.c))).toEqual(before.rules)
    expect(now.length - before.rules.length).toBe(8)
  })
  const save = (more: object = {}) => createRow(db.owner.db, pages, 'portal.library', { title: '표식 책', ...more })
  const patch = (id: number, v: object) => updateRow(db.owner.db, pages, 'portal.library', id, v)
  const edits = async () => Number((await db.owner.sql`select count(*)::int as n from portal.edits`)[0].n)
  const VS = 'vscode://file/Users/mock/예제'

  it('번역가 · 출판사 · 예제 파일을 적고, 버리고, 되살린다. 고친 칸마다 기록 한 줄', async () => {
    const D = db.owner.db
    const out = vi.spyOn(globalThis, 'fetch') // 적힌 주소를 열어 보지 않는다
    const id = Number((await save()).id)
    expect(fresh((await books()).at(-1)!)).toEqual(NEW)
    const was = await edits()
    const done = await patch(id, { translator: ' 문너울, 오자갈 ', publisher: '빈배', exampleUrls: `https://example.com/a\n\n  ${VS}  \n` })
    expect([done.changed, (await edits()) - was]).toEqual([3, 3])
    const want = { translator: '문너울, 오자갈', publisher: '빈배', exampleUrls: ['https://example.com/a', `vscode://file/Users/mock/${encodeURIComponent('예제')}`] }
    expect(done.row).toMatchObject(want)
    await trashRow(D, 'portal.library', id)
    expect((await listTrash(D)).some((t) => t.table === 'portal.library' && t.row.id === id)).toBe(true)
    await restoreRow(D, 'portal.library', id)
    expect((await listed()).find((r) => r.id === id)).toMatchObject(want)
    expect((await patch(id, { exampleUrls: '' })).row.exampleUrls).toEqual([])
    expect(out).not.toHaveBeenCalled()
    out.mockRestore()
  })
  it('두 색을 적고, 저절로로 되돌리고, 버렸다 되살린다. 고친 칸마다 기록 한 줄', async () => {
    const D = db.owner.db
    const id = Number((await save()).id)
    const was = await edits()
    expect((await patch(id, { coverColor: '#1F63E0', inkColor: '#ffd400' })).row).toMatchObject({ coverColor: '#1f63e0', inkColor: '#ffd400' })
    expect((await edits()) - was).toBe(2)
    await trashRow(D, 'portal.library', id)
    await restoreRow(D, 'portal.library', id)
    expect((await listed()).find((r) => r.id === id)).toMatchObject({ coverColor: '#1f63e0', inkColor: '#ffd400' })
    await expect(patch(id, { coverColor: '' })).rejects.toMatchObject({ status: 400 })
    expect((await patch(id, { coverColor: '', inkColor: '' })).row).toMatchObject({ coverColor: '', inkColor: '' })
    await db.owner.sql`delete from portal.library where id = ${id}`
  })
  it('하나라도 틀리면 목록째 거절하고 줄이 그대로다. 까닭에 값이 없다', async () => {
    const id = Number((await save({ exampleUrls: 'https://example.com/keep' })).id)
    const start = [await books(), await edits()]
    const ok = 'https://example.com/ok'
    const cases: [object, RegExp][] = [
      [{ exampleUrls: `${ok}\n\n${ok}\nfile:///Users/marker/a` }, /셋째 주소/],
      [{ exampleUrls: '/Users/marker/a' }, /첫째 주소/],
      [{ exampleUrls: `${ok}\njavascript:marker()` }, /둘째 주소/],
      [{ exampleUrls: 'vscode://file/Users/marker/' }, /끝의 \/를 빼고/],
      [{ exampleUrls: `https://example.com/${'q'.repeat(1981)}` }, /2000자/],
      [{ exampleUrls: `https://example.com/${'가'.repeat(300)}` }, /2000자/],
      [{ exampleUrls: Array(6).fill(ok).join('\n') }, /5개까지/],
      [{ exampleUrls: 'https://marker:secret@example.com/a' }, /비밀번호/],
      [{ translator: '가'.repeat(201) }, /번역가는 200자/],
      [{ publisher: 'marker\u0007' }, /출판사에 받지 않는 글자/],
      [{ isbn: '9780000000003' }, /끝자리의 셈/],
      [{ isbn: '978000000000' }, /13자리/],
      [{ keywordIds: [1] }, /고칠 수 없다/],
      [{ coverColor: 'marker' }, /바탕색은 #과/],
      [{ inkColor: '#ffffff' }, /글자색은 바탕색과 함께/],
    ]
    for (const [body, why] of cases)
      for (const job of [() => patch(id, body), () => save(body)]) {
        const e = await job().then(() => null, (x) => x)
        expect(e).toMatchObject({ status: 400 })
        expect(e.message).toMatch(why)
        expect(e.message).not.toMatch(/marker|secret|example\.com|qqq|978\d/)
      }
    expect([await books(), await edits()]).toEqual(start)
  })
  it('목록으로 바로 보낸 줄바꿈은 저장된 주소에 남지 않는다', async () => {
    const row = await save({ exampleUrls: ['https://example.com/a\nb', ''] })
    expect(row.exampleUrls).toEqual(['https://example.com/ab'])
  })

  it('둘째 벽: 길이 · 수 · 색 · ISBN의 꼴', async () => {
    const add = (column: string, value: unknown) =>
      db.owner.sql.unsafe(`insert into portal.library (title, ${column}) select '목업', ${column} from json_populate_record(null::portal.library, '${JSON.stringify({ [column]: value }).replaceAll("'", "''")}')`).then(() => 'ok', (e: { code?: string }) => e.code)
    const url = (n: number) => `https://example.com/${'q'.repeat(n - 20)}`
    const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
    const cases: [string, unknown[], unknown[]][] = [
      ['translator', ['', '가'.repeat(200), '😀'.repeat(200)], ['가'.repeat(201)]],
      ['publisher', ['', '가'.repeat(200), '😀'.repeat(200)], ['가'.repeat(201)]],
      ['example_urls', [[], [url(2000)], Array(5).fill(url(2000))], [Array(6).fill(url(30)), ...ids(5).map((n) => [...Array(n - 1).fill(url(30)), url(2001)])]],
      ['keyword_ids', [[], ids(20)], [ids(21)]],
      ['cover_color', ['', '#000000', '#e5b301'], ['#E5B301', '#fff', '#0000000', '000000', 'red', '#00000g', '#000000\n', 'var(--x)']],
      ['ink_color', ['', '#ffffff'], ['#FFFFFF', '#fff', 'white', '#ffffff;']],
      ['isbn', ['', '9780000000002', '9790000000001'], ['9770000000000', '978000000000', '97800000000022', '978-0-00-000000-2', '000000000X', '9780000000002\n']],
    ]
    for (const [column, good, bad] of cases) {
      for (const v of good) expect([column, v, await add(column, v)]).toEqual([column, v, 'ok'])
      for (const v of bad) expect([column, v, await add(column, v)]).toEqual([column, v, '23514'])
      for (const v of [null]) expect([column, v, await add(column, v)]).toEqual([column, v, '23502'])
    }
    await db.owner.sql`delete from portal.library where title = '목업'`
  })

  it('code 계정은 읽기만 된다', async () => {
    const [r] = await db.owner.sql`select has_table_privilege('code', 'portal.library', 'SELECT') as read, has_table_privilege('code', 'portal.library', 'INSERT, UPDATE, DELETE, TRUNCATE') as write, has_any_column_privilege('code', 'portal.library', 'INSERT, UPDATE') as cell`
    expect(r).toEqual({ read: true, write: false, cell: false })
  })
})
