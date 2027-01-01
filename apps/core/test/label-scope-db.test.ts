// 마이그레이션 0024 — 책 레이블을 따로 (이슈 #211, docs/plan/plan-bookshelf.md 15절). 책 · 레이블은 지어낸 것이다.
// 옮기기 앞뒤로 책장이 같은지, 다른 표가 그대로인지, 그 뒤 두 쪽이 섞이지 않는지. 내장 DB로 늘, 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT를 준 때만 (db-lab.ts)
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lookCapture, saveCapture } from '../../../packages/db/src/capture'
import { countRows, createRow, listRows, listTrash, loadPages, restoreRow, trashRow, updateRow } from '../../../packages/db/src/data'
import { labelTrashPage, labelUsage, orderLabels } from '../../../packages/db/src/labels'
import { byPosition, toLabel, type Label } from '../src/entities/label'
import { byTitle, toBook } from '../src/widgets/schema-views/expand/libraryRows'
import { rowsOf } from '../src/widgets/schema-views/expand/library/rows'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const TAG = '0024_label_scope'
const text = readFileSync(new URL(`../../../packages/db/migrations/${TAG}.sql`, import.meta.url), 'utf8')
const { pages } = loadPages()
const OTHERS = ['keywords', 'links', 'shortcuts', 'place_notes', 'memos']

describe.each(LABS)('0023 → 0024 — $name', (lab) => {
  let db: LabDb
  type Any = Record<string, unknown>
  const all = async (q: string) => (await (db.owner.sql.unsafe(q) as unknown as Promise<Any[] | { rows: Any[] }[]>).then((r) => ((r[0] as { rows?: Any[] })?.rows ?? r) as Any[])).map((r) => ({ ...r }))
  const without = (r: Any, ...keys: string[]) => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k)))
  const others = async () => Object.fromEntries(await Promise.all(OTHERS.map(async (t) => [t, await all(`select * from portal.${t} order by id`)])))
  // 책마다 붙은 레이블을 눈에 보이는 것으로 (번호 없이). 휴지통의 책과 레이블도
  const worn = () => all(`select b.title, b.deleted_at, (select json_agg(json_build_array(l.name, l.color, l.description, l.position, l.deleted_at) order by l.position, l.name) from portal.labels l where l.id = any (b.label_ids)) as labels from portal.library b order by b.id`)
  // 화면의 셈 그대로 선반을 세운다. scope가 비어 오면 아직 가르지 않은 것이다
  const shelf = async () => {
    const mine = byPosition((await listRows(db.owner.db, 'portal.labels')).filter((l) => (l.scope ?? 'books') === 'books').map((l) => toLabel(l))) as Label[]
    const books = byTitle((await listRows(db.owner.db, 'portal.library')).map((r) => toBook(r as never, r.labelIds as number[])))
    return rowsOf(books, mine).map((r) => [r.label?.name ?? null, r.label?.color ?? null, r.books.map((b) => b.title)])
  }
  const shape = async () => [
    await all(`select table_name as t, column_name as c, data_type as d, is_nullable as n, column_default as v from information_schema.columns where table_schema in ('writer', 'portal', 'parent') and not (table_name = 'labels' and column_name = 'scope') order by 1, ordinal_position`),
    await all(`select indexdef as d from pg_indexes where schemaname in ('writer', 'portal', 'parent') and indexname not like 'labels_%name_key_unique' order by 1`),
    await all(`select c.oid::regclass::text as t, c.relacl::text as a from pg_class c where c.relnamespace::regnamespace::text in ('writer', 'portal', 'parent') and c.relkind in ('r', 'S') order by 1`),
  ]
  const seen = async () => ({ labels: await all('select * from portal.labels order by id'), books: await all('select * from portal.library order by id'), others: await others(), worn: await worn(), shelf: await shelf(), shape: await shape(), edits: await all('select * from portal.edits order by id') })
  let before: Awaited<ReturnType<typeof seen>>

  beforeAll(async () => {
    db = await openLab(lab, 'label_scope_test')
    await db.apply(TAGS.slice(0, TAGS.indexOf(TAG)))
    // 1 요리(책 · 링크) · 2 소설(책에만) · 3 도구(키워드에만) · 4 옛것(휴지통, 책에 붙음) · 5 항해(휴지통의 책에만) · 6 빈것
    await db.owner.sql.unsafe(`
      insert into portal.labels (name, name_key, color, description, position, deleted_at) values
        ('요리', '요리', 'red', '부엌', 3, null), ('소설', '소설', 'blue', '', 1, null), ('Tools', 'tools', 'teal', '', 0, null),
        ('옛것', '옛것', 'gray', '', 2, now()), ('항해', '항해', 'pink', '', 5, null), ('빈것', '빈것', 'green', '', 4, null);
      insert into portal.library (title, label_ids, updated_at, deleted_at) values
        ('목업 가', '{1,2}', '2026-01-02', null), ('목업 나', '{2}', '2026-01-03', null), ('목업 다', '{}', '2026-01-04', null),
        ('목업 라', '{1,4}', '2026-01-05', null), ('목업 마', '{5,2}', '2026-01-06', now()), ('목업 바', '{1,99}', '2026-01-07', null);
      insert into portal.keywords (term, term_key, label_ids) values ('목업 말', '목업 말', '{1,3}');
      insert into portal.links (url, label, label_ids, deleted_at) values ('https://example.com/a', '가', '{1}', null), ('https://example.com/b', '나', '{2,3}', now());
      insert into portal.shortcuts (app, app_key, keys, os, action, label_ids) values ('Mock', 'mock', '{K}', 'mac', '목업', '{1}');
      insert into portal.place_notes (what, "where", label_ids) values ('목업', '서랍', '{2}');
      insert into portal.memos (uid, text, label_ids, created_at, updated_at) values (gen_random_uuid(), '목업 글', '{1,2,3}', now(), now());`)
  }, 60_000)
  afterAll(() => db?.drop())

  it('새 코드가 먼저 켜져도 읽기는 지금과 같고, 레이블이 드는 저장은 줄을 바꾸지 않고 실패한다', async () => {
    before = await seen()
    expect([before.labels.length, before.books.length, ...OTHERS.map((t) => before.others[t].length)]).toEqual([6, 6, 1, 2, 1, 1, 1])
    const D = db.owner.db
    expect((await listRows(D, 'portal.labels')).every((l) => l.scope === null)).toBe(true)
    expect(await countRows(D, 'portal.links', { filter: ['labelIds:label:요리'] })).toEqual({ count: 1 })
    expect((await listTrash(D)).filter((t) => t.table === 'portal.labels').map((t) => labelTrashPage(t.row).title)).toEqual(['레이블'])
    for (const job of [
      () => createRow(D, pages, 'portal.labels', { name: '새것' }),
      () => updateRow(D, pages, 'portal.labels', 1, { name: '새것' }),
      () => updateRow(D, pages, 'portal.library', 1, { labelIds: [1] }),
      () => updateRow(D, pages, 'portal.links', 1, { labelIds: [3] }),
      () => orderLabels(D, { ids: [3, 2, 1, 6, 5] }),
    ])
      await expect(job()).rejects.toThrow()
    // 레이블이 들지 않는 저장은 된다
    expect((await updateRow(D, pages, 'portal.library', 3, { place: '거실' })).changed).toBe(1)
    await db.owner.sql.unsafe(`update portal.library set place = '', updated_at = '2026-01-04' where id = 3; delete from portal.edits`)
    before.edits = []
    expect(await seen()).toEqual(before)
  })

  const parts = text.split('--> statement-breakpoint').filter((s) => s.trim())
  it('한 묶음으로 돌다 어디서 멈춰도 앞의 모습 그대로다', async () => {
    expect(parts.length).toBe(6)
    for (let n = 1; n <= parts.length; n++) {
      await expect(db.owner.db.transaction(async (tx) => {
        for (const s of parts.slice(0, n)) await tx.execute(s)
        await tx.execute('select 1 / 0')
      })).rejects.toThrow()
      expect(await seen()).toEqual(before)
    }
    await all(`select setval('portal.labels_id_seq', 6)`) // 되돌린 때에도 번호는 앞으로 갔다. 아래에서 번호로 적으려고
  })

  it('옮긴 뒤: 책마다 레이블의 이름 · 색 · 수가 같고 선반도 같다. 원래 레이블과 다른 표는 한 줄도 그대로다', async () => {
    await db.apply([TAG])
    const now = await seen()
    expect(now.shelf).toEqual(before.shelf)
    expect(before.shelf.map((r) => r[0])).toEqual(['요리', '소설', null])
    expect(now.worn).toEqual(before.worn)
    expect(now.others).toEqual(before.others)
    expect(now.shape).toEqual(before.shape)
    // 책은 번호만 바뀐다 (고친 때도 그대로). 붙은 차례는 그대로, 없는 번호는 빠진다
    expect(now.books.map((b) => without(b, 'label_ids'))).toEqual(before.books.map((b) => without(b, 'label_ids')))
    expect(now.books.map((b) => b.label_ids)).toEqual([[7, 8], [8], [], [7, 9], [10, 8], [7]])
    const [old, made] = [now.labels.slice(0, 6), now.labels.slice(6)]
    expect(old).toEqual(before.labels.map((l) => ({ ...l, scope: 'words' })))
    const same = (l: Any) => without(l, 'id', 'scope', 'created_at', 'updated_at')
    expect(made.map(same)).toEqual([0, 1, 3, 4].map((i) => same(before.labels[i])))
    expect(made.map((l) => l.scope)).toEqual(Array(4).fill('books'))
  })

  it('새로 만든 레이블과 책마다의 앞뒤 번호가 고친 기록에 남고, 그것으로 되짚을 수 있다', async () => {
    const edits = await all('select "table" as t, row_id, field, before, after from portal.edits order by id')
    expect(edits.filter((e) => e.t === 'portal.labels').map((e) => [e.row_id, e.field, e.before, (e.after as Any).copiedFrom, (e.after as Any).scope])).toEqual([[7, 1], [8, 2], [9, 4], [10, 5]].map(([id, from]) => [id, '(new)', null, from, 'books']))
    const moved = edits.filter((e) => e.t === 'portal.library')
    expect(moved.map((e) => [e.row_id, e.field, e.before, e.after])).toEqual([[1, [1, 2], [7, 8]], [2, [2], [8]], [4, [1, 4], [7, 9]], [5, [5, 2], [10, 8]], [6, [1, 99], [7]]].map(([id, a, b]) => [id, 'labelIds', a, b]))
    expect(edits.length).toBe(4 + 5)
    for (const e of moved) expect(e.before).toEqual(before.books.find((b) => b.id === e.row_id)!.label_ids)
  })

  it('이름은 같은 쪽에서만 하나다. 한쪽을 고쳐도 다른 쪽은 그대로다', async () => {
    const D = db.owner.db
    const one = async (id: number) => (await all(`select name, color, position from portal.labels where id = ${id}`))[0]
    const was = await one(7)
    await updateRow(D, pages, 'portal.labels', 1, { name: '레시피', color: 'purple' })
    expect(await one(7)).toEqual(was)
    await updateRow(D, pages, 'portal.labels', 7, { color: 'brown' })
    expect(await one(1)).toEqual({ name: '레시피', color: 'purple', position: 3 })
    await updateRow(D, pages, 'portal.labels', 1, { name: '요리' })
    for (const scope of [undefined, 'words', 'books']) await expect(createRow(D, pages, 'portal.labels', { name: ' 요리 ', ...(scope && { scope }) })).rejects.toMatchObject({ status: 409 })
    // 휴지통의 줄도 제 쪽의 자리만 지킨다
    await expect(createRow(D, pages, 'portal.labels', { name: '옛것', scope: 'books' })).rejects.toMatchObject({ status: 409 })
    // 규칙을 지나쳐도 색인이 막고, 셋째 쪽은 DB가 막는다
    await expect(all(`insert into portal.labels (name, name_key, scope) values ('요리', '요리', 'books')`)).rejects.toThrow()
    await expect(all(`insert into portal.labels (name, name_key, scope) values ('딴것', '딴것', 'memos')`)).rejects.toThrow()
    await expect(createRow(D, pages, 'portal.labels', { name: '딴것', scope: 'memos' })).rejects.toMatchObject({ status: 400 })
    await expect(updateRow(D, pages, 'portal.labels', 1, { scope: 'books' })).rejects.toMatchObject({ status: 400 })
  })

  it('다른 쪽의 번호를 보내면 400이고 줄이 그대로다', async () => {
    const D = db.owner.db
    const rows = async () => [await others(), await all('select * from portal.library order by id'), (await all('select count(*)::int as n from portal.edits'))[0]]
    const was = await rows()
    for (const [table, id, labelIds] of [['portal.links', 1, [1, 7]], ['portal.keywords', 1, [8]], ['portal.shortcuts', 1, [7]], ['portal.place_notes', 1, [7]], ['portal.library', 1, [7, 1]], ['portal.library', 3, [3]]] as const)
      await expect(updateRow(D, pages, table, id, { labelIds })).rejects.toMatchObject({ status: 400 })
    await expect(createRow(D, pages, 'portal.links', { url: 'https://example.com/z', labelIds: [7] })).rejects.toMatchObject({ status: 400 })
    await expect(createRow(D, pages, 'portal.library', { title: '목업 사', labelIds: [1] })).rejects.toMatchObject({ status: 400 })
    expect(await rows()).toEqual(was)
    expect((await updateRow(D, pages, 'portal.library', 3, { labelIds: [8] })).changed).toBe(1)
    await updateRow(D, pages, 'portal.library', 3, { labelIds: [] })
  })

  it('책은 붙인 차례대로 저장되고 읽힌다. 차례만 바꿔도 남고, 휴지통에 다녀와도 그대로다. 링크는 작은 수부터', async () => {
    const D = db.owner.db
    const ids = async () => (await listRows(D, 'portal.library')).find((r) => r.id === 1)!.labelIds
    expect((await updateRow(D, pages, 'portal.library', 1, { labelIds: ['8', '7', '8'] })).changed).toBe(1)
    expect((await all(`select before, after from portal.edits order by id desc limit 1`))[0]).toEqual({ before: [7, 8], after: [8, 7] })
    expect(await ids()).toEqual([8, 7])
    expect((await updateRow(D, pages, 'portal.library', 1, { labelIds: [8, 7] })).changed).toBe(0)
    await trashRow(D, 'portal.library', 1)
    await restoreRow(D, 'portal.library', 1)
    expect(await ids()).toEqual([8, 7])
    const made = await createRow(D, pages, 'portal.library', { title: '목업 차례', labelIds: [10, 7].reverse().concat(8) })
    expect(made.labelIds).toEqual([7, 10, 8])
    await all(`delete from portal.library where id = ${made.id}`)
    expect((await updateRow(D, pages, 'portal.links', 1, { labelIds: [2, 1] })).row.labelIds).toEqual([1, 2])
    await updateRow(D, pages, 'portal.links', 1, { labelIds: [1] })
    await updateRow(D, pages, 'portal.library', 1, { labelIds: [7, 8] })
  })

  it('차례는 한쪽의 것만 모두 보낸다. 새 레이블은 제 쪽의 끝에, 제 쪽에서 안 쓴 색으로', async () => {
    const D = db.owner.db
    const at = async (scope: string) => (await all(`select id from portal.labels where scope = '${scope}' and deleted_at is null order by position, id`)).map((r) => r.id)
    expect([await at('words'), await at('books')]).toEqual([[3, 2, 1, 6, 5], [8, 7, 10]])
    const done = await orderLabels(D, { ids: [7, 8, 10] })
    expect(done.rows.map((r) => r.id)).toEqual([7, 8, 10])
    expect([await at('words'), await at('books')]).toEqual([[3, 2, 1, 6, 5], [7, 8, 10]])
    for (const ids of [[7, 8, 10, 1], [7, 8], [3, 2, 1, 6, 5, 7], [], [99]]) await expect(orderLabels(D, { ids })).rejects.toMatchObject({ status: 400 })
    const made = await createRow(D, pages, 'portal.labels', { name: '여행', scope: 'books' })
    expect(made).toMatchObject({ scope: 'books', position: 3, color: 'gray' })
    expect(await createRow(D, pages, 'portal.labels', { name: '여행' })).toMatchObject({ scope: 'words', position: 6 })
  })

  it('이름이 양쪽에 있어도 링크 담기와 홈의 거름은 레이블 쪽을 집는다', async () => {
    const D = db.owner.db
    const count = (name: string) => countRows(D, 'portal.links', { filter: [`labelIds:label:${name}`] })
    expect(await count('요리')).toEqual({ count: 1 })
    await createRow(D, pages, 'portal.labels', { name: '항로', scope: 'books' })
    await expect(count('항로')).rejects.toMatchObject({ status: 404 })
    const asked = 'https://example.com/new #요리 #항로'
    const { plan, seal } = await lookCapture(D, asked)
    expect([plan.labels.map((l) => l.id), plan.fresh]).toEqual([[1], ['항로']])
    expect((await saveCapture(D, asked, seal)).result).toBe('saved')
    const [link] = await all(`select label_ids from portal.links where url = 'https://example.com/new'`)
    const twins = await all(`select id, scope from portal.labels where name = '항로' order by id`)
    expect(twins.map((t) => t.scope)).toEqual(['books', 'words'])
    expect(link.label_ids).toEqual([1, twins[1].id])
    // 거름 "레이블 없음"도 이쪽만 본다
    await all(`update portal.links set label_ids = '{7}' where url = 'https://example.com/new'`)
    expect(await countRows(D, 'portal.links', { filter: ['labelIds:empty'] })).toEqual({ count: 1 })
  })

  it('붙은 수는 쪽마다, 휴지통에는 책 레이블로 적히고 되살리면 책에 돌아온다', async () => {
    const D = db.owner.db
    const usage = await labelUsage(D)
    expect([usage[2], usage[8]]).toMatchObject([{ library: 0 }, { keywords: 0, links: 0, library: 2 }])
    await trashRow(D, 'portal.labels', 8)
    await trashRow(D, 'portal.labels', 2)
    const listed = (await listTrash(D)).filter((t) => t.table === 'portal.labels' && t.row.name === '소설').map((t) => [t.row.id, labelTrashPage(t.row).title, labelTrashPage(t.row).id])
    expect(listed.sort()).toEqual([[2, '레이블', 'portal.labels'], [8, '책 레이블', 'portal.labels.books']])
    await restoreRow(D, 'portal.labels', 8)
    expect((await all('select label_ids, deleted_at from portal.library where id = 2'))[0].label_ids).toEqual([8])
  })
})
