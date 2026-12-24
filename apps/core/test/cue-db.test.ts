// Cue 저장 덩이 2 시험 (이슈 #116, docs/plan/plan-cue-store.md 7절 덩이 2 줄 · 8절 6, docs/security/security-cue-store.md C4 · C11 ~ C14).
// 자리 메모는 키워드 · 링크와 같은 보통 Cue다 (plan-cue-store.md 11-6의 26 (나) — C1 · C2 · C3 · C5 · C6을 풂)
// 두 덩이 (received-db.test.ts와 같은 꼴):
// 1. 늘 돈다 — DB 없이: 데이터 길 등록(C4) · 마이그레이션 파일 0014 · 0015 · 서버 규칙(C11 ~ C14)
// 2. 두 DB에서 — 내장 DB로는 늘, 시험용 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT(43900 ~ 43999만)를 준 때만 (db-lab.ts). 사용자의 클러스터 · DB에는 닿지 않는다. 그 DB에서:
//    0000 ~ 0013을 넣고 옛 키워드 · 링크 줄을 둔 뒤 0014 → 0015를 넣어: 옛 줄 그대로 · code 권한(키워드 표와 같음) · 같은 단축키 409 · 비운 what 400 · 휴지통 · 되살리기 ·
//    고친 기록(C4) · 레이블 셈 · 휴지통 · DB check · 되돌리는 SQL(8절 6)
// 돌리는 길 (저장소 맨 위에서, 설치 없이 ligand의 vitest를 빌려 씀):
//   packages/ligand/node_modules/.bin/vitest run --globals --root apps/core/test cue-db
//   임시 클러스터까지: received-db.test.ts 머리와 같음 (임시 폴더에 initdb → pg_ctl start → MADELEINE_TEST_PG_PORT · MADELEINE_TEST_PG_HOST → 끝나면 stop · 지우기)
// DB 시험은 한 파일씩 돌린다 — received-db.test.ts가 남기는 DB 때문에 같은 클러스터에서 이어 돌리거나 함께 돌리면 DROP ROLE code가 2BP01로 실패한다
// 앱 이름 · 단축키 · 자리 메모 글은 모두 지어낸 목업이다 (진짜 자리를 쓰지 않는다 — 기획안 10절)
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PageSchema } from '../../../schemas/page-schema'
import { createRow, listRows, listTrash, restoreRow, trashRow, updateRow } from '../../../packages/db/src/data'
import { EditError } from '../../../packages/db/src/edit-error'
import { normalizeTerm, TABLE_RULES, uniqueViolation } from '../../../packages/db/src/keywords'
import { countUsage, labelUsage, normalizeName } from '../../../packages/db/src/labels'
import { checkPlaceNoteValues } from '../../../packages/db/src/place-notes'
import { appKeyOf, checkShortcutValues } from '../../../packages/db/src/shortcuts'
import { DATA_TABLES, editLogOf, keywords, labels, links, shortcuts, parentEdits, portalEdits } from '../../../packages/db/src/tables/index'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const ch = (n: number) => String.fromCodePoint(n) // 보이지 않는 글자는 숫자로 짓는다
const MIGRATIONS = new URL('../../../packages/db/migrations/', import.meta.url)
const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', MIGRATIONS), 'utf8')) as { entries: { idx: number; tag: string }[] }
const fileOf = (tag: string) => readFileSync(new URL(`${tag}.sql`, MIGRATIONS), 'utf8')
const statementsOf = (text: string) =>
  text
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean)
const openTag = journal.entries.map((e) => e.tag).find((tag) => /GRANT SELECT ON "portal"\."place_notes"/.test(fileOf(tag)))
const cueTag = journal.entries.map((e) => e.tag).find((tag) => /CREATE TABLE "portal"\."place_notes"/.test(fileOf(tag)))

const statusOf = async (p: () => unknown) => {
  try {
    await p()
    return 'no-error'
  } catch (e) {
    return e instanceof EditError ? e.status : 'other'
  }
}
const reasonOf = (p: () => unknown) => {
  try {
    p()
    return 'no-error'
  } catch (e) {
    return e instanceof EditError ? `${e.status} ${e.message}` : `other ${String(e)}`
  }
}

// 데이터 길이 받는 칸 = 그 표를 가리키는 페이지 스키마의 칸. 페이지 스키마 파일(shortcuts.json · place-notes.json)은 덩이 4 — 시험은 지어낸 것으로
const pageOf = (table: string, keys: string[]): PageSchema => ({
  id: `test.${table}`,
  persona: 'ceo',
  route: table,
  title: table,
  view: 'list',
  source: { table },
  cells: keys.map((key) => ({ key, label: key, type: 'text' as const })),
})
const PAGES = [
  pageOf('portal.shortcuts', ['app', 'keys', 'os', 'action', 'note', 'lens', 'labelIds', 'appKey']),
  pageOf('portal.place_notes', ['what', 'where', 'note', 'lens', 'labelIds']),
]

describe('데이터 길 등록 (C4) — DB 없이', () => {
  it('DATA_TABLES에 새 표 둘 · 고친 기록은 portal.edits로 (parent.edits로 떨어지지 않음)', () => {
    expect(Object.hasOwn(DATA_TABLES, 'portal.shortcuts')).toBe(true)
    expect(Object.hasOwn(DATA_TABLES, 'portal.place_notes')).toBe(true)
    expect(editLogOf('portal.shortcuts') === portalEdits).toBe(true)
    expect(editLogOf('portal.place_notes') === portalEdits).toBe(true)
    expect(editLogOf('portal.nope') === parentEdits).toBe(true) // 대조: 적지 않은 표
  })
  it('TABLE_RULES에 새 표 둘', () => {
    expect(typeof TABLE_RULES['portal.shortcuts']).toBe('function')
    expect(typeof TABLE_RULES['portal.place_notes']).toBe('function')
  })
  it('app_key의 같게 보는 규칙 = 키워드 규칙', () => {
    for (const s of ['  Mock   Editor ', 'ＭＯＣＫ editor', 'mock editor']) expect(appKeyOf(s)).toBe(normalizeTerm(s))
    expect(normalizeName('A  b')).toBe(normalizeTerm('A  b'))
  })
})

describe('마이그레이션 파일 0014 (C1)', () => {
  it('자리 메모 표 · 시퀀스 REVOKE가 CREATE 뒤에, 단축키 표는 거두지 않는다', () => {
    expect(typeof cueTag).toBe('string')
    expect(cueTag?.startsWith('0014_')).toBe(true)
    const text = fileOf(cueTag as string)
    expect(text).toContain('REVOKE ALL ON "portal"."place_notes" FROM code;')
    expect(text).toContain('REVOKE ALL ON SEQUENCE "portal"."place_notes_id_seq" FROM code;')
    expect(text).toContain('-- 손으로 더함: code 계정')
    expect(text).toContain('0003의 기본 권한')
    expect(text.indexOf('REVOKE ALL ON "portal"."place_notes"') > text.indexOf('CREATE TABLE "portal"."place_notes"')).toBe(true)
    expect(/REVOKE[^;]*shortcuts/.test(text)).toBe(false)
    expect(text).toContain('CHECK (cardinality("keys") between 1 and 4)')
    expect(text).toContain('CHECK (char_length("where") between 1 and 500)')
    expect(text).toContain('UPDATE "portal"."links" SET "updated_at" = "created_at";')
    expect(text.indexOf('UPDATE "portal"."links"') > text.indexOf('ADD COLUMN "updated_at"')).toBe(true)
  })
})

describe('마이그레이션 파일 0015 — 자리 메모를 보통 Cue로 (26 (나))', () => {
  it('자리 메모 표 · 시퀀스의 SELECT만 code에게 — 다른 표 · 쓰기 · 기본 권한은 건드리지 않는다', () => {
    expect(openTag?.startsWith('0015_')).toBe(true)
    const bare = statementsOf(fileOf(openTag as string)).map((x) => x.replace(/^--.*\n/gm, '').trim())
    expect(bare).toEqual(['GRANT SELECT ON "portal"."place_notes" TO code;', 'GRANT SELECT ON SEQUENCE "portal"."place_notes_id_seq" TO code;'])
  })
})

describe('단축키 규칙 (C11 · C12 · C13) — DB 없이', () => {
  it('새 줄: 키를 다듬어 저장 · app_key는 서버가 · 화면이 보낸 appKey는 버림', () => {
    const v = checkShortcutValues({ app: '  Mock Editor ', keys: ['cmd+shift+p'], action: '명령 팔레트', appKey: 'x' }, null)
    expect(v).toMatchObject({ app: 'Mock Editor', appKey: 'mock editor', keys: ['Shift+Cmd+P'], action: '명령 팔레트' })
  })
  it('windows는 Win — 운영체제만 바꿔도 키를 다시 다듬는다 (11-2)', () => {
    expect(checkShortcutValues({ app: 'Mock OS', keys: ['win+e'], os: 'windows', action: '탐색기' }, null).keys).toEqual(['Win+E'])
    const before = { id: 1, app: 'Mock OS', appKey: 'mock os', keys: ['Cmd+E'], os: 'mac', action: '찾기' }
    expect(checkShortcutValues({ os: 'windows' }, before)).toMatchObject({ os: 'windows', keys: ['Win+E'] })
  })
  it('비운 칸 · 모르는 운영체제 · 틀린 키는 400', () => {
    expect(reasonOf(() => checkShortcutValues({ keys: ['Cmd+K'], action: 'x' }, null))).toMatch(/^400 앱 이름는 비울 수 없다/)
    expect(reasonOf(() => checkShortcutValues({ app: 'a', keys: ['Cmd+K'] }, null))).toMatch(/^400 할 일/)
    expect(reasonOf(() => checkShortcutValues({ app: 'a', action: 'x' }, null))).toMatch(/^400 키는/)
    expect(reasonOf(() => checkShortcutValues({ app: 'a', keys: ['Cmd+K'], action: 'x', os: 'linux' }, null))).toMatch(/^400 운영체제/)
    expect(reasonOf(() => checkShortcutValues({ app: 'a', keys: ['Cmd+K', 'Cmd+K', 'Cmd+K', 'Cmd+K', 'Cmd+K'], action: 'x' }, null))).toMatch(/^400 이어 누름/)
  })
  it('보이지 않는 글자 · 한글 채움 문자 · 태그 글자를 낀 앱 이름은 400 — app_key를 만들기 전에 (C12)', () => {
    for (const n of [0x200b, 0x00ad, 0x3164, 0xe0041, 0xfe0f]) expect(reasonOf(() => checkShortcutValues({ app: `Mock${ch(n)}Editor`, keys: ['Cmd+K'], action: 'x' }, null))).toMatch(/^400 앱 이름에 받지 않는 글자/)
    expect(reasonOf(() => checkShortcutValues({ app: 'a', keys: ['Cmd+K'], action: `줄\n바꿈` }, null))).toMatch(/^400 할 일에 받지 않는 글자/)
  })
  it('길이는 코드 포인트: 앱 50 · 할 일 200 · 메모 500', () => {
    const e = '\u{1F600}'
    expect(reasonOf(() => checkShortcutValues({ app: e.repeat(50), keys: ['Cmd+K'], action: e.repeat(200), note: e.repeat(500) }, null))).toBe('no-error')
    expect(reasonOf(() => checkShortcutValues({ app: e.repeat(51), keys: ['Cmd+K'], action: 'x' }, null))).toMatch(/^400 앱 이름는 50자까지/)
    expect(reasonOf(() => checkShortcutValues({ app: 'a', keys: ['Cmd+K'], action: e.repeat(201) }, null))).toMatch(/^400 할 일는 200자까지/)
  })
  it('고칠 때 보낸 칸만 본다', () => {
    const before = { id: 1, app: 'A', appKey: 'a', keys: ['Cmd+K'], os: 'mac', action: 'x' }
    expect(checkShortcutValues({ note: '한 줄\n둘째 줄' }, before)).toEqual({ note: '한 줄\n둘째 줄' })
  })
})

describe('자리 메모 규칙 (C12 ~ C14) — DB 없이', () => {
  const SECRET = '목업-q7z-서랍'
  it('what 한 줄 · where 여러 줄 · 다듬은 값', () => {
    expect(checkPlaceNoteValues({ what: ' 목업 여권 ', where: '목업 서재\n둘째 칸 ' }, null)).toEqual({ what: '목업 여권', where: '목업 서재\n둘째 칸' })
  })
  it('비운 what · where는 400, 고칠 때는 보낸 칸만', () => {
    expect(reasonOf(() => checkPlaceNoteValues({ where: '목업' }, null))).toMatch(/^400 무엇는 비울 수 없다/)
    expect(reasonOf(() => checkPlaceNoteValues({ what: '목업', where: '  ' }, null))).toMatch(/^400 어디는 비울 수 없다/)
    expect(checkPlaceNoteValues({ note: '메모' }, { id: 1, what: 'a', where: 'b' })).toEqual({ note: '메모' })
  })
  it('까닭 글에 받은 값이 없다 (C14)', () => {
    const tries = [
      () => checkPlaceNoteValues({ what: `${SECRET}\n`, where: 'x' }, null),
      () => checkPlaceNoteValues({ what: 'x', where: SECRET.repeat(60) }, null),
      () => checkPlaceNoteValues({ what: SECRET.repeat(30), where: 'x' }, null),
      () => checkPlaceNoteValues({ what: 'x', where: `${SECRET}${ch(0x3164)}` }, null),
      () => checkPlaceNoteValues({ what: 'x', where: 'y', note: `${SECRET}${ch(0x0009)}` }, null),
      () => checkPlaceNoteValues({ what: 'x', where: 'y', lens: [SECRET] }, null),
    ]
    for (const t of tries) {
      const r = reasonOf(t)
      expect(r.startsWith('400 ')).toBe(true)
      expect(r.includes('q7z')).toBe(false)
    }
  })
})

describe('레이블 셈 (countUsage) — 새 표는 넘길 때만 칸이 생김', () => {
  it('옛 꼴 그대로 · 새 표 셈', () => {
    expect(countUsage([[1]], [[1]])).toEqual({ '1': { keywords: 1, links: 1 } })
    expect(countUsage([[1]], [], { shortcuts: [[1, 2]], placeNotes: [[2], [2]] })).toEqual({
      '1': { keywords: 1, links: 0, shortcuts: 1, placeNotes: 0 },
      '2': { keywords: 0, links: 0, shortcuts: 1, placeNotes: 2 },
    })
    expect(countUsage([], [], { shortcuts: [[3]] })).toEqual({ '3': { keywords: 0, links: 0, shortcuts: 1 } })
  })
})

// ── 두 DB에서 ──
const DBNAME = 'cue_test'

describe.each(LABS)('$name — 0014 · 권한 · 데이터 길 (덩이 2 받아들이는 조건)', (lab) => {
  let db: LabDb
  let owner: LabDb['owner']
  let code: LabDb['code']
  const MOCK_WHAT = '목업-q7z-책'
  const MOCK_WHERE = '목업-q7z-서재 둘째 칸'
  const MOCK_NOTE = '목업-q7z-메모'
  let after0014: { t: boolean; s: boolean }
  let legacy: { keywordId: number; linkId: number; linkCreated: Date }
  const timeOf = (v: unknown) => new Date(v as string).getTime() // postgres.js는 때를 글로 줄 수 있다

  beforeAll(async () => {
    db = await openLab(lab, DBNAME)
    ;({ owner, code } = db)
    const at = TAGS.indexOf(cueTag as string)
    // 0000 ~ 0013 → 옛 키워드 · 링크 줄 → 0014 → 0015 (쓰던 DB에서 일어난 차례 그대로)
    await db.apply(TAGS.slice(0, at))
    const [k] = await owner.sql`insert into portal.keywords (term, term_key, note, lens) values ('DMN', 'dmn', '목업 메모', ${['ceo']}) returning id`
    const [l] = await owner.sql`insert into portal.links (url, label, created_at) values ('https://example.com/mock', '목업 링크', '2026-12-01T00:00:00Z') returning id, created_at`
    legacy = { keywordId: Number(k.id), linkId: Number(l.id), linkCreated: new Date(l.created_at as string) }
    await db.apply([TAGS[at]])
    const [mid] = await owner.sql`select has_table_privilege('code', 'portal.place_notes', 'SELECT') as t, has_sequence_privilege('code', 'portal.place_notes_id_seq', 'SELECT') as s`
    after0014 = { t: mid.t, s: mid.s }
    await db.apply(TAGS.slice(at + 1))
  }, 60_000)

  afterAll(() => db?.drop())

  it('옛 키워드 · 링크 줄이 그대로 · 링크 새 칸은 기본값 (번호도 그대로)', async () => {
    const [k] = await owner.sql`select id, term, note, lens from portal.keywords where id = ${legacy.keywordId}`
    expect(k).toEqual({ id: legacy.keywordId, term: 'DMN', note: '목업 메모', lens: ['ceo'] })
    const [l] = await owner.sql`select id, url, label, note, lens, created_at, updated_at from portal.links where id = ${legacy.linkId}`
    expect([l.id, l.url, l.label, l.note, l.lens]).toEqual([legacy.linkId, 'https://example.com/mock', '목업 링크', '', []])
    expect(timeOf(l.created_at)).toBe(legacy.linkCreated.getTime())
    expect(timeOf(l.updated_at)).toBe(legacy.linkCreated.getTime()) // 옛 링크 줄의 updated_at = created_at (0014의 손 UPDATE)
    const rows = await listRows(owner.db, 'portal.links')
    expect(rows.length).toBe(1)
    expect(rows[0]).toMatchObject({ id: legacy.linkId, note: '', lens: [] })
  })

  it('0014 뒤에는 code가 못 읽고, 0015 뒤에는 키워드 표와 권한이 똑같다 — SELECT만, 쓰기 없음', async () => {
    expect(after0014).toEqual({ t: false, s: false })
    // 표 · 시퀀스 · 칸마다 모든 권한을 하나씩 물어 키워드와 견준다 (권한은 has_*_privilege로)
    const privs = async (name: string) => {
      const out: Record<string, boolean> = {}
      for (const pr of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN', 'SELECT WITH GRANT OPTION']) out[pr] = (await owner.sql`select has_table_privilege('code', ${name}, ${pr}) as ok`)[0].ok
      for (const pr of ['SELECT', 'USAGE', 'UPDATE']) out[`seq ${pr}`] = (await owner.sql`select has_sequence_privilege('code', ${`${name}_id_seq`}, ${pr}) as ok`)[0].ok
      for (const pr of ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) out[`col ${pr}`] = (await owner.sql`select has_any_column_privilege('code', ${name}, ${pr}) as ok`)[0].ok
      return out
    }
    const place = await privs('portal.place_notes')
    expect(place).toEqual(await privs('portal.keywords'))
    expect(Object.keys(place).filter((k) => place[k])).toEqual(['SELECT', 'seq SELECT', 'col SELECT'])
    // code에게 적힌 권한 줄(준 이 · 종류 · 다시 주기)도 같다
    const acl = (name: string) => owner.sql`select a.grantor::regrole::text as by, a.privilege_type as p, a.is_grantable as g from pg_class c, aclexplode(c.relacl) a where c.oid = ${name}::regclass and a.grantee = 'code'::regrole order by 2`
    for (const tail of ['', '_id_seq']) expect([...(await acl(`portal.place_notes${tail}`))]).toEqual([...(await acl(`portal.keywords${tail}`))])
    if (!code) return
    // 실제로도: 읽기는 되고, 쓰기는 읽기 전용 기본값을 풀어도 42501
    expect((await code.sql`select count(*)::int as n from portal.place_notes`)[0].n).toBe(0)
    const codeOf = async (job: Promise<unknown>) => job.then(() => 'no-error', (e: { code?: string }) => e.code)
    expect(await codeOf(code!.sql.begin('read write', (tx) => tx`insert into portal.place_notes (what, "where") values ('목업', '목업')`))).toBe('42501')
    expect(await codeOf(code!.sql.begin('read write', (tx) => tx`update portal.place_notes set note = 'x'`))).toBe('42501')
    expect(await codeOf(code!.sql.begin('read write', (tx) => tx`delete from portal.place_notes`))).toBe('42501')
  })

  it('받은 것 · 서비스 표는 0015 뒤에도 code가 한 칸도 못 읽는다', async () => {
    for (const name of ['portal.received', 'portal.local_services', 'portal.local_mine', 'portal.local_builtin_overrides']) {
      const [r] = await owner.sql`select has_table_privilege('code', ${name}, 'SELECT') as t, has_any_column_privilege('code', ${name}, 'SELECT') as c`
      expect([name, r.t, r.c]).toEqual([name, false, false])
    }
    for (const name of ['portal.local_services_id_seq', 'portal.local_mine_id_seq', 'portal.local_builtin_overrides_id_seq'])
      expect([name, (await owner.sql`select has_sequence_privilege('code', ${name}, 'SELECT') as s`)[0].s]).toEqual([name, false])
  })

  it('단축키: 넣기 → 같은 단축키 409 (대소문자 · 전각 · 휴지통 줄 포함) · 다른 운영체제는 따로', async () => {
    const made = await createRow(owner.db, PAGES, 'portal.shortcuts', { app: 'Mock Editor', keys: ['cmd+shift+p'], action: '명령 팔레트', appKey: '덮으려는 값' })
    expect(made).toMatchObject({ app: 'Mock Editor', appKey: 'mock editor', keys: ['Shift+Cmd+P'], os: 'mac' })
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.shortcuts', { app: 'mock  editor', keys: ['⌘⇧P'], action: '다른 할 일' }))).toBe(409)
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.shortcuts', { app: 'ＭＯＣＫ Editor', keys: ['Shift+Cmd+P'], action: 'x' }))).toBe(409)
    // 보이지 않는 글자로 비켜 가기는 409가 아니라 400 (C12)
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.shortcuts', { app: `Mock${ch(0x3164)} Editor`, keys: ['Shift+Cmd+P'], action: 'x' }))).toBe(400)
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.shortcuts', { app: 'Mock Editor', keys: [`Shift+Cmd+${ch(0x041a)}`], action: 'x' }))).toBe(400)
    const win = await createRow(owner.db, PAGES, 'portal.shortcuts', { app: 'Mock Editor', keys: ['ctrl+shift+p'], os: 'windows', action: '명령 팔레트' })
    expect(win).toMatchObject({ keys: ['Ctrl+Shift+P'], os: 'windows' })
    // 휴지통 줄도 자리를 지킨다
    await trashRow(owner.db, 'portal.shortcuts', Number(made.id))
    let msg = ''
    try {
      await createRow(owner.db, PAGES, 'portal.shortcuts', { app: 'Mock Editor', keys: ['Cmd+Shift+P'], action: 'x' })
    } catch (e) {
      msg = e instanceof EditError ? `${e.status} ${e.message}` : String(e)
    }
    expect(msg).toMatch(/^409 같은 단축키가 이미 있다: 「Mock Editor」 · macOS · Shift\+Cmd\+P .*휴지통/)
    await restoreRow(owner.db, 'portal.shortcuts', Number(made.id))
    // 고치기로 같은 단축키가 되면 409, 운영체제를 바꾸면 키를 다시 다듬음
    expect(await statusOf(() => updateRow(owner.db, PAGES, 'portal.shortcuts', Number(win.id), { os: 'mac', keys: ['Cmd+Shift+P'] }))).toBe(409)
    const moved = await updateRow(owner.db, PAGES, 'portal.shortcuts', Number(win.id), { keys: ['win+e'] })
    expect(moved.row).toMatchObject({ keys: ['Win+E'] })
  })

  it('유일 색인에 바로 걸려도 (규칙 검사를 지난 겹침) 색인마다의 까닭 글로 409 — 두 DB가 같다', async () => {
    // 링크는 규칙이 겹침을 보지 않아 늘 색인에 걸린다
    const link = { url: 'https://example.com/twice' }
    const pages = [pageOf('portal.links', ['url'])]
    const made = await createRow(owner.db, pages, 'portal.links', link)
    const e = (await createRow(owner.db, pages, 'portal.links', link).catch((x: unknown) => x)) as EditError
    expect([e instanceof EditError, e.status, e.message]).toEqual([true, 409, '같은 주소의 링크가 이미 있다'])
    await owner.sql`delete from portal.links where id = ${Number(made.id)}` // 시험 DB에서만
    const twice: [string, (db: typeof owner.db) => Promise<unknown>][] = [
      ['같은 키워드가 이미 있다', (db) => db.insert(keywords).values([1, 2].map(() => ({ term: '겹침', termKey: '겹침' })))],
      ['같은 주소의 링크가 이미 있다', (db) => db.insert(links).values([link, link])],
      ['같은 이름의 레이블이 이미 있다', (db) => db.insert(labels).values([1, 2].map(() => ({ name: '겹침', nameKey: '겹침' })))],
      ['같은 단축키가 이미 있다', (db) => db.insert(shortcuts).values([1, 2].map(() => ({ app: 'a', appKey: 'a', keys: ['F1'], action: 'x' })))],
    ]
    for (const [why, go] of twice) expect([why, uniqueViolation(await go(owner.db).catch((x: unknown) => x))?.message.startsWith(why)]).toEqual([why, true])
  })

  it('자리 메모: 비운 what 400 · 넣기 · 고치기 · 휴지통 · 되살리기', async () => {
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.place_notes', { what: '', where: '목업' }))).toBe(400)
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.place_notes', { what: '   ', where: '목업' }))).toBe(400)
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.place_notes', { where: '목업' }))).toBe(400)
    expect(await statusOf(() => createRow(owner.db, PAGES, 'portal.place_notes', { what: '목업', where: 'x'.repeat(501) }))).toBe(400)
    const made = await createRow(owner.db, PAGES, 'portal.place_notes', { what: MOCK_WHAT, where: `${MOCK_WHERE}\n뒤쪽`, note: MOCK_NOTE, lens: ['parent'] })
    expect(made).toMatchObject({ what: MOCK_WHAT, where: `${MOCK_WHERE}\n뒤쪽`, note: MOCK_NOTE, lens: ['parent'], deletedAt: null })
    const id = Number(made.id)
    const up = await updateRow(owner.db, PAGES, 'portal.place_notes', id, { where: `${MOCK_WHERE} 옆`, note: '' })
    expect(up.changed).toBe(2)
    await trashRow(owner.db, 'portal.place_notes', id)
    expect((await listRows(owner.db, 'portal.place_notes')).length).toBe(0)
    const trashed = await listTrash(owner.db)
    expect(trashed.some((t) => t.table === 'portal.place_notes' && Number(t.row.id) === id)).toBe(true)
    await restoreRow(owner.db, 'portal.place_notes', id)
    expect((await listRows(owner.db, 'portal.place_notes')).map((r) => r.id)).toEqual([id])
  })

  it('자리 메모의 고친 기록에 다른 표처럼 값이 남는다 (전 · 후)', async () => {
    const rows = await owner.sql`select field, before, after, at from portal.edits where "table" = 'portal.place_notes' order by id`
    expect(rows.map((r) => r.field)).toEqual(['(new)', 'where', 'note', '(trash)', '(restore)'])
    expect([rows[0].before, rows[0].after]).toEqual([null, { what: MOCK_WHAT, where: `${MOCK_WHERE}\n뒤쪽`, note: MOCK_NOTE, lens: ['parent'] }])
    expect([rows[1].before, rows[1].after]).toEqual([`${MOCK_WHERE}\n뒤쪽`, `${MOCK_WHERE} 옆`])
    expect([rows[2].before, rows[2].after]).toEqual([MOCK_NOTE, ''])
    expect([rows[3].before, Number.isFinite(timeOf(rows[3].after))]).toEqual([null, true])
    expect([rows[4].before, rows[4].after]).toEqual([rows[3].after, null])
    for (const r of rows) expect(Number.isFinite(timeOf(r.at))).toBe(true)
  })

  it('C4: 단축키의 고친 기록은 portal.edits에 값과 함께 (parent.edits에는 없음)', async () => {
    const rows = await owner.sql`select field, after from portal.edits where "table" = 'portal.shortcuts' order by id`
    expect(rows[0].field).toBe('(new)')
    expect(rows[0].after).toMatchObject({ app: 'Mock Editor', keys: ['Shift+Cmd+P'] })
    expect(rows.some((r) => r.field === 'keys')).toBe(true)
    const [{ n }] = await owner.sql`select count(*)::int as n from parent.edits where "table" in ('portal.shortcuts', 'portal.place_notes')`
    expect(n).toBe(0)
  })

  it.runIf(lab.server)('C14: 자리 메모의 DB 오류는 SQLSTATE 낱말만 (26 (나)가 풀지 않은 조건) — 넣은 값이 오류 글에 없다', async () => {
    let got: unknown = 'no-error'
    try {
      await createRow(code!.db, PAGES, 'portal.place_notes', { what: MOCK_WHAT, where: MOCK_WHERE })
    } catch (e) {
      got = e
    }
    expect(got instanceof EditError).toBe(true)
    const e = got as EditError & { cause?: unknown }
    expect(e.message).toMatch(/^portal\.place_notes: DB 오류 25006$/)
    expect([e.status === 403 || e.status === 500, e.cause, String(e.stack).includes('q7z')]).toEqual([true, undefined, false])
    // 대조: 단축키 표는 원래 오류가 그대로 간다 (값을 싣는 drizzle 오류 — 자리 메모만 감쌈)
    expect(await statusOf(() => createRow(code!.db, PAGES, 'portal.shortcuts', { app: 'Mock X', keys: ['Cmd+Y'], action: 'x' }))).toBe('other')
  })

  it('레이블 셈에 새 표 둘', async () => {
    const label = await createRow(owner.db, [], 'portal.labels', { name: '목업 레이블' })
    const lid = Number(label.id)
    const [s] = await owner.sql`select id from portal.shortcuts order by id limit 1`
    const [p] = await owner.sql`select id from portal.place_notes order by id limit 1`
    await updateRow(owner.db, PAGES, 'portal.shortcuts', Number(s.id), { labelIds: [lid] })
    await updateRow(owner.db, PAGES, 'portal.place_notes', Number(p.id), { labelIds: [lid] })
    expect(await statusOf(() => updateRow(owner.db, PAGES, 'portal.place_notes', Number(p.id), { labelIds: [9999] }))).toBe(400)
    expect((await labelUsage(owner.db))[String(lid)]).toEqual({ keywords: 0, links: 0, shortcuts: 1, placeNotes: 1, library: 0 })
  })

  it('공용 휴지통은 자리 메모를 내고, 받은 것 · 서비스 표는 내지 않는다 — code 계정으로도 돈다', async () => {
    const [p] = await owner.sql`select id from portal.place_notes order by id limit 1`
    await trashRow(owner.db, 'portal.place_notes', Number(p.id))
    await owner.sql`insert into portal.received (id, text, device, sent_at, relayed_at, deleted_at) values (gen_random_uuid(), '목업 받은 글', 'phone', now(), now(), now())`
    for (const c of [owner, ...(code ? [code] : [])]) {
      const tables = (await listTrash(c.db)).map((t) => t.table)
      expect(tables.includes('portal.place_notes')).toBe(true)
      expect(tables.filter((t) => !Object.hasOwn(DATA_TABLES, t))).toEqual([])
      expect(tables.includes('portal.received')).toBe(false)
    }
    await owner.sql`delete from portal.received` // 시험 클러스터에서만
    await restoreRow(owner.db, 'portal.place_notes', Number(p.id))
  })

  it('DB check — 둘째 벽 (규칙을 건너뛴 넣기)', async () => {
    const codeOf = async (q: Promise<unknown>) => {
      try {
        await q
        return 'no-error'
      } catch (e) {
        return (e as { code?: string }).code
      }
    }
    const e = '\u{1F600}'
    expect(await codeOf(owner.sql`insert into portal.shortcuts (app, app_key, keys, action) values ('a', 'a', ${['A', 'B', 'C', 'D', 'E']}, 'x')`)).toBe('23514')
    expect(await codeOf(owner.sql`insert into portal.shortcuts (app, app_key, keys, action) values ('a', 'a', ${[] as string[]}, 'x')`)).toBe('23514')
    expect(await codeOf(owner.sql`insert into portal.shortcuts (app, app_key, keys, os, action) values ('a', 'a', ${['A']}, 'linux', 'x')`)).toBe('23514')
    expect(await codeOf(owner.sql`insert into portal.shortcuts (app, app_key, keys, action) values (${'a'.repeat(51)}, 'a', ${['A']}, 'x')`)).toBe('23514')
    expect(await codeOf(owner.sql`insert into portal.place_notes (what, "where") values ('', 'x')`)).toBe('23514')
    expect(await codeOf(owner.sql`insert into portal.place_notes (what, "where") values ('x', ${'x'.repeat(501)})`)).toBe('23514')
    // 코드 포인트로 센다: 이모지 200개(UTF-16 400) 무엇 · 500개 어디는 들어간다
    expect(await codeOf(owner.sql`insert into portal.place_notes (what, "where") values (${e.repeat(200)}, ${e.repeat(500)})`)).toBe('no-error')
    await owner.sql`delete from portal.place_notes where what = ${e.repeat(200)}` // 시험 클러스터에서만
  })

  it('앱마다 휴지통 (#96 걸음 4): 되살리기의 app — 다른 앱의 줄이면 403이고 줄은 휴지통에 남는다 · 공통 표는 어느 앱에서나', async () => {
    const [s] = await owner.sql`insert into parent.shopping (item) values ('목업-q7z-장보기') returning id`
    const sid = Number(s.id)
    await trashRow(owner.db, 'parent.shopping', sid)
    expect(await statusOf(() => restoreRow(owner.db, 'parent.shopping', sid, 'gliam'))).toBe(403)
    expect(await statusOf(() => restoreRow(owner.db, 'parent.shopping', sid, 'nope'))).toBe(400)
    expect((await listTrash(owner.db)).some((t) => t.table === 'parent.shopping' && Number(t.row.id) === sid)).toBe(true)
    expect((await restoreRow(owner.db, 'parent.shopping', sid, 'cns')).changed).toBe(1)
    const [p] = await owner.sql`select id from portal.place_notes order by id limit 1`
    await trashRow(owner.db, 'portal.place_notes', Number(p.id))
    expect((await restoreRow(owner.db, 'portal.place_notes', Number(p.id), 'gliam')).changed).toBe(1)
    await owner.sql`delete from parent.shopping where id = ${sid}` // 시험 클러스터에서만
  })

  it('되돌리는 SQL (기획안 8절 6): 새 표 둘 · 링크 칸 셋을 지우면 0013 꼴로 돌아간다 — 시험 클러스터에서만', async () => {
    for (const s of [
      'DROP TABLE "portal"."place_notes"',
      'DROP TABLE "portal"."shortcuts"',
      'ALTER TABLE "portal"."links" DROP COLUMN "note"',
      'ALTER TABLE "portal"."links" DROP COLUMN "lens"',
      'ALTER TABLE "portal"."links" DROP COLUMN "updated_at"',
    ])
      await owner.sql.unsafe(s)
    const cols = await owner.sql`select column_name from information_schema.columns where table_schema = 'portal' and table_name = 'links' order by ordinal_position`
    expect(cols.map((c) => c.column_name)).toEqual(['id', 'url', 'label', 'origin', 'fetched_at', 'created_at', 'deleted_at', 'label_ids', 'situation_ids']) // 끝의 하나는 뒤에 더한 칸 (0021)
    const [t] = await owner.sql`select to_regclass('portal.place_notes') as p, to_regclass('portal.shortcuts') as s, to_regclass('portal.place_notes_id_seq') as q`
    expect(t).toEqual({ p: null, s: null, q: null })
    // 코드가 마이그레이션보다 먼저 온 때와 같은 꼴: 링크 읽기 · 휴지통 · 레이블 셈이 그대로 돈다
    expect((await listRows(owner.db, 'portal.links')).map((r) => r.id)).toEqual([legacy.linkId])
    expect(Array.isArray(await listTrash(owner.db))).toBe(true)
    expect(typeof (await labelUsage(owner.db))).toBe('object')
  })
})
