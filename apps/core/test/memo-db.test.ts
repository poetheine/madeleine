// 메모 표와 길 (이슈 #170, docs/plan/plan-memo-cue.md 9절 "받아들이는 조건", docs/security/security-memos.md M1 ~ M8 · M20 · F1). 글은 지어낸 것이다.
// DB 시험은 내장 DB로 늘, 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT를 준 때만 (db-lab.ts · 띄우는 법은 같은 파일)
import { readFileSync } from 'node:fs'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { isMemoRoute, MEMO_OFF_REASON, MEMO_READ_REASON } from '../../core-api/src/memos'
import memoPart from '../../core-api/src/parts/memos'
import type { Db } from '../../../packages/db/src/client'
import { createRow, hasStarted, listRows, restoreRow, singleRow, trashRow, updateRow } from '../../../packages/db/src/data'
import { EditError } from '../../../packages/db/src/edit-error'
import { isMemoList, MEMO_BODY_MAX, MEMO_TEXT_MAX, memoTextProblem, parseMemoMove, parseMemoPut } from '../../../packages/db/src/memo-rules'
import { anyMemo, listMemos, putMemo, restoreMemo, trashMemo } from '../../../packages/db/src/memos'
import { DATA_TABLES, editLogOf, memos, parentEdits, TABLE_APPS } from '../../../packages/db/src/tables/index'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const untouchable = new Proxy({}, {
  get() {
    throw new Error('DB에 닿으면 안 된다')
  },
}) as unknown as Db
const uidOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const AT = '2026-12-01T00:00:00.000Z'
const NOW = new Date('2026-12-20T00:00:00Z')
const body = (text: unknown, more: object = {}) => ({ persona: 'ceo', text, createdAt: AT, updatedAt: AT, base: null, ...more })
const put = (text: string, more: object = {}) => {
  const r = parseMemoPut(body(text, more))
  if (!r.ok) throw new Error(r.why)
  return r.value
}
const NUL = String.fromCharCode(0)
const HALF = String.fromCharCode(0xd83d)

describe('규칙 — DB 없이 (M4 · M5)', () => {
  it('글: 친 그대로 받고, 거절은 담을 수 없는 글자와 길이뿐이다. 길이는 한글 · 이모지 하나를 한 자로', () => {
    for (const ok of [' 앞뒤 \n', '\t탭', '⚠\ufe0f', '👨\u200d👩\u200d👧', 'x', '가'.repeat(MEMO_TEXT_MAX), '😀'.repeat(MEMO_TEXT_MAX), String.fromCharCode(1).repeat(MEMO_TEXT_MAX)]) expect(memoTextProblem(ok)).toBe(null)
    for (const bad of ['', 7, null, undefined, `가${NUL}`, HALF, `${HALF}가`, '가'.repeat(MEMO_TEXT_MAX + 1), '😀'.repeat(MEMO_TEXT_MAX + 1)]) expect(memoTextProblem(bad)).not.toBe(null)
    const biggest = JSON.stringify(body(String.fromCharCode(1).repeat(MEMO_TEXT_MAX)))
    expect(Buffer.byteLength(biggest)).toBeLessThan(MEMO_BODY_MAX)
  })
  it('칸은 다섯뿐이고 모두 있어야 한다', () => {
    expect(parseMemoPut(body('글')).ok).toBe(true)
    for (const extra of ['origin', 'made', 'homeAt', 'home_at', 'labelIds', 'rev', 'id', 'uid']) expect([extra, parseMemoPut(body('글', { [extra]: 1 })).ok]).toEqual([extra, false])
    for (const missing of ['persona', 'text', 'createdAt', 'updatedAt', 'base']) {
      const b: Record<string, unknown> = body('글')
      delete b[missing]
      expect([missing, parseMemoPut(b).ok]).toEqual([missing, false])
    }
    for (const b of [null, [], '글', 1]) expect(parseMemoPut(b).ok).toBe(false)
  })
  it('페르소나 · 때 · base', () => {
    for (const persona of [null, 'ceo', 'student-high', 'a'.repeat(32)]) expect(parseMemoPut(body('글', { persona })).ok).toBe(true)
    for (const persona of ['@widget-bar', '', 'CEO', 'a'.repeat(33), '1a', 'ceo\n', 3, undefined]) expect([persona, parseMemoPut(body('글', { persona })).ok]).toEqual([persona, false])
    for (const base of [null, 1, 2147483647]) expect(parseMemoPut(body('글', { base })).ok).toBe(true)
    for (const base of [0, -1, 1.5, '1', 2147483648, Infinity]) expect([base, parseMemoPut(body('글', { base })).ok]).toEqual([base, false])
    for (const createdAt of ['1999-12-31T23:59:59.000Z', '어제', '2026-13-01T00:00:00.000Z', 1, '2026-12-01']) expect([createdAt, parseMemoPut(body('글', { createdAt })).ok]).toEqual([createdAt, false])
    const ahead = parseMemoPut(body('글', { updatedAt: '2031-01-01T00:00:00.000Z' }), NOW)
    expect(ahead.ok && ahead.value.updatedAt).toEqual(NOW)
    expect([parseMemoMove({ base: 3 }).ok, parseMemoMove({ base: null }).ok, parseMemoMove({}).ok, parseMemoMove({ base: 0 }).ok, parseMemoMove({ base: 1, x: 1 }).ok]).toEqual([true, true, false, false, false])
  })
  it('까닭 글에 받은 값이 없다 (M6)', () => {
    const secret = 'q7z-secret'
    const whys = [body('글', { persona: `@${secret}` }), body(`${secret}${NUL}`), body('글', { createdAt: secret }), body('글', { base: secret }), body('글', { [secret]: 1 })].map((b) => parseMemoPut(b))
    for (const r of whys) expect(r.ok === false && !r.why.includes('q7z')).toBe(true)
  })
})

describe('데이터 길 밖 (M2) — DB 없이', () => {
  it('목록에 없고, 보통 데이터 길의 여섯 함수가 DB에 닿기 전에 404', async () => {
    expect([Object.keys(DATA_TABLES), Object.keys(TABLE_APPS)].flat().filter((t) => t.includes('memo'))).toEqual([])
    expect(editLogOf('portal.memos')).toBe(parentEdits) // 따로 적은 줄이 없다
    const name = 'portal.memos'
    for (const run of [() => listRows(untouchable, name), () => singleRow(untouchable, name), () => createRow(untouchable, [], name, { text: 'x' }), () => updateRow(untouchable, [], name, 1, { text: 'x' }), () => trashRow(untouchable, name, 1), () => restoreRow(untouchable, name, 1)]) {
      const e = await Promise.resolve().then(run).catch((x: unknown) => x)
      expect(e instanceof EditError && e.status).toBe(404)
    }
  })
  it('만드는 마이그레이션 안에서 표와 시퀀스를 거둔다 (M1). 더하기만 한다', () => {
    const tag = TAGS.find((t) => /CREATE TABLE "portal"\."memos"/.test(sqlOf(t)))!
    const text = sqlOf(tag).replace(/^--(?!> ).*$/gm, '')
    expect(text).toContain('REVOKE ALL ON "portal"."memos" FROM code;')
    expect(text).toContain('REVOKE ALL ON SEQUENCE "portal"."memos_id_seq" FROM code;')
    expect(text.split('--> statement-breakpoint').map((s) => s.trim().split(/\s+/).slice(0, 2).join(' '))).toEqual(['CREATE TABLE', 'REVOKE ALL', 'REVOKE ALL'])
  })
})
const sqlOf = (tag: string) => readFileSync(new URL(`../../../packages/db/migrations/${tag}.sql`, import.meta.url), 'utf8')
const MADE = TAGS.findIndex((t) => sqlOf(t).includes('CREATE TABLE "portal"."memos"'))

// ── 길 ── 묶음의 선언 그대로 걸되, 어느 사이트인지는 시험이 준다
const SCREEN = { 'sec-fetch-site': 'same-origin', origin: 'http://screen.test', 'content-type': 'application/json' }
function apiOf(db: Db, id: 'author' | 'team') {
  const pressed = (a: { secFetchSite?: string; origin?: string }) => (a.secFetchSite !== 'same-origin' ? '누른 것만' : a.origin !== SCREEN.origin ? 'Origin' : null)
  const part = memoPart.open(db, { id, pressed: pressed as never })
  const app = new Hono().basePath('/api')
  for (const [route, door] of Object.entries(part.routes)) {
    const [method, path] = route.split(' ')
    app.on(method, path, async (c, next) => {
      const why = 'deny' in door ? door.deny({ method: c.req.method, secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') }) : '문 없음'
      return why ? c.json({ detail: why }, 403) : next()
    })
  }
  part.mount({ get: (p: string, b: never) => app.get(p, b), put: (p: string, b: never) => app.put(p, b), post: (p: string, b: never) => app.post(p, b), patch: (p: string, b: never) => app.patch(p, b) } as never)
  const ask = async (method: string, path: string, sent?: unknown, headers: Record<string, string> = SCREEN) => {
    const res = await app.request(`/api/memos${path}`, { method, headers, ...(sent !== undefined && { body: typeof sent === 'string' ? sent : JSON.stringify(sent) }) })
    return { status: res.status, cache: res.headers.get('cache-control'), body: (await res.json()) as any }
  }
  return { ask, part }
}

describe('문 — DB 없이 (M3)', () => {
  it('개발 사이트에서는 무엇으로도 열리지 않고, DB 손잡이를 쥐지 않는다', async () => {
    const { ask, part } = apiOf(untouchable, 'team')
    for (const [method, path] of [['GET', '?persona=ceo'], ['PUT', `/${uidOf(1)}`], ['POST', `/${uidOf(1)}/trash`], ['POST', `/${uidOf(1)}/restore`]]) expect((await ask(method, path, method === 'GET' ? undefined : body('글'))).body.detail).toBe(MEMO_OFF_REASON)
    expect(await part.started!('same-origin')).toBe(false)
    expect([memoPart.screenOnly, memoPart.noStore, Object.values(part.routes).every((d) => 'team' in d && d.team === 'never')]).toEqual([true, true, true])
  })
  it('쓰는 사이트에서도 이 화면에서 온 것만. 길의 꼴은 정확히', async () => {
    const { ask } = apiOf(untouchable, 'author')
    for (const site of [undefined, 'none', 'cross-site', 'same-site']) {
      const headers = site ? { ...SCREEN, 'sec-fetch-site': site } : { 'content-type': 'application/json' }
      expect((await ask('GET', '?persona=ceo', undefined, headers)).body.detail).toBe(MEMO_READ_REASON)
      expect((await ask('PUT', `/${uidOf(1)}`, body('글'), headers)).status).toBe(403)
    }
    expect((await ask('PUT', `/${uidOf(1)}`, body('글'), { ...SCREEN, origin: 'http://other.test' })).status).toBe(403)
    expect([['GET', ''], ['PUT', `/${uidOf(1)}`], ['POST', `/${uidOf(1)}/trash`], ['POST', `/${uidOf(1)}/restore`]].map(([m, p]) => isMemoRoute(m, `/api/memos${p}`))).toEqual([true, true, true, true])
    for (const [m, p] of [['GET', `/${uidOf(1)}`], ['PUT', '/1'], ['PUT', ''], ['POST', `/${uidOf(1)}`], ['POST', `/${uidOf(1)}/purge`], ['PATCH', `/${uidOf(1)}`], ['DELETE', `/${uidOf(1)}`], ['PUT', `/${uidOf(1)}/`], ['HEAD', '']]) expect([m, p, isMemoRoute(m, `/api/memos${p}`)]).toEqual([m, p, false])
  })
  it('본문의 한도와 꼴: DB에 닿기 전에 (M4)', async () => {
    const { ask } = apiOf(untouchable, 'author')
    const at = `/${uidOf(1)}`
    expect((await ask('PUT', at, body('글', { origin: 'received' }))).status).toBe(400)
    expect((await ask('PUT', at, '{깨짐')).status).toBe(400)
    expect((await ask('PUT', at, body('가'.repeat(MEMO_TEXT_MAX + 1)))).status).toBe(400)
    expect((await ask('PUT', at, body('가'.repeat(MEMO_BODY_MAX / 2)))).status).toBe(413)
    expect((await ask('PUT', at, body('글'), { ...SCREEN, 'content-type': 'text/plain' })).status).toBe(415)
    expect((await ask('POST', `${at}/trash`, { base: 1, text: 'x' })).status).toBe(400)
    expect((await ask('POST', `${at}/trash`, { base: 1, pad: 'x'.repeat(2000) })).status).toBe(413)
    for (const q of ['', '?persona=%40widget-bar', '?persona=CEO']) expect((await ask('GET', q)).status).toBe(400)
  })
})

describe.each(LABS)('$name', (lab) => {
  let db: LabDb
  let D: Db
  beforeAll(async () => {
    db = await openLab(lab, 'memo_test')
    D = db.owner.db
    await db.apply(TAGS.slice(0, MADE))
  }, 60_000)
  afterAll(() => db?.drop())
  const count = async () => Number((await db.owner.sql`select count(*)::int as n from portal.memos`)[0].n)
  const wipe = () => db.owner.sql.unsafe('truncate portal.memos restart identity')

  it('표가 아직 없으면 길은 "아직 없음"이라 답하고, "넣은 적이 있나"는 거짓으로 지나간다', async () => {
    const { ask, part } = apiOf(D, 'author')
    for (const r of [await ask('GET', '?persona=ceo'), await ask('PUT', `/${uidOf(1)}`, body('글')), await ask('POST', `/${uidOf(1)}/trash`, { base: 1 })]) expect([r.status, r.body.notYet, r.cache]).toEqual([503, true, 'no-store'])
    expect(await part.started!('same-origin')).toBe(false)
    await db.apply(TAGS.slice(MADE)) // 뒤의 것이 이 표를 고친다 (0021)
    expect((await ask('GET', '?persona=ceo')).body).toEqual({ items: [], more: false, live: [], trash: [] })
  })

  it('code 계정은 표 · 칸 · 시퀀스를 하나도 못 읽는다. 기본 권한은 살아 있다 (M1)', async () => {
    const [r] = await db.owner.sql`select has_table_privilege('code', 'portal.memos', 'SELECT') as t, has_any_column_privilege('code', 'portal.memos', 'SELECT') as c, has_sequence_privilege('code', 'portal.memos_id_seq', 'SELECT, USAGE') as s, has_table_privilege('code', 'portal.labels', 'SELECT') as other`
    expect(r).toEqual({ t: false, c: false, s: false, other: true })
    if (!db.code) return
    for (const run of [db.code.sql`select count(*) from portal.memos`, db.code.sql`select last_value from portal.memos_id_seq`]) expect(await run.then(() => 'no-error', (e: { code?: string }) => e.code)).toBe('42501')
  })

  it('같은 요청 열 번 → 한 줄이고 rev 그대로. 넣은 번호는 1부터 건너뛰지 않는다', async () => {
    for (let i = 0; i < 10; i++) expect(await putMemo(D, uidOf(1), put('한 글'))).toEqual({ state: 'saved', rev: 1 })
    expect(await putMemo(D, uidOf(2).toUpperCase(), put('둘째'))).toEqual({ state: 'saved', rev: 1 })
    expect([...(await db.owner.sql`select id, uid, rev, origin, label_ids, made, home_at from portal.memos order by id`)]).toEqual([1, 2].map((n) => ({ id: n, uid: uidOf(n), rev: 1, origin: 'hand', label_ids: [], made: [], home_at: null })))
    const both = await Promise.all([1, 2, 3, 4].map(() => putMemo(D, uidOf(3), put('함께 넣기'))))
    expect([both.map((r) => r.state), await count()]).toEqual([['saved', 'saved', 'saved', 'saved'], 3])
  })

  it('차례: 페르소나 다름 → 휴지통 → 같은 글 → base 맞음 → 그 밖 (M7)', async () => {
    await wipe()
    const [a, b] = [uidOf(1), uidOf(2)]
    await putMemo(D, a, put('처음'))
    expect(await putMemo(D, a, put('고침', { base: 1 }))).toEqual({ state: 'saved', rev: 2 })
    expect(await putMemo(D, a, put('고침', { base: 1 }))).toEqual({ state: 'saved', rev: 2 }) // 답을 못 받고 다시
    expect(await putMemo(D, a, put('늦은 고침', { base: 1 }))).toMatchObject({ state: 'conflict', row: { text: '고침', rev: 2, deletedAt: null } })
    expect(await putMemo(D, a, put('모르는 글'))).toMatchObject({ state: 'conflict' })
    for (const persona of ['parent', null]) expect(await putMemo(D, a, put('고침', { persona, base: 2 }))).toMatchObject({ state: 'conflict', row: { persona: 'ceo' } })
    expect(await trashMemo(D, a, 2)).toEqual({ state: 'saved', rev: 2 })
    for (const text of ['고침', '다른 글']) expect((await putMemo(D, a, put(text, { base: 2 })) as any).row.deletedAt).toMatch(/^\d{4}-/)
    expect(await putMemo(D, b, put('되돌린 DB', { base: 7 }))).toEqual({ state: 'saved', rev: 1 }) // base가 있어도 없는 줄이면 넣는다
    const [was] = await db.owner.sql`select created_at::text as at from portal.memos where uid = ${b}`
    await putMemo(D, b, put('또', { base: 1, createdAt: '2026-12-05T00:00:00.000Z' }))
    expect((await db.owner.sql`select created_at::text as at from portal.memos where uid = ${b}`)[0].at).toBe(was.at)
  })

  it('두 고침이 함께 와도 하나만 성공하고 하나는 409 — 진 글이 이긴 글을 덮지 않는다', async () => {
    for (let n = 10; n < 20; n++) {
      await putMemo(D, uidOf(n), put('처음'))
      const two = await Promise.all(['가', '나'].map((t) => putMemo(D, uidOf(n), put(t, { base: 1 }))))
      expect(two.map((r) => r.state).sort()).toEqual(['conflict', 'saved'])
      const won = two[0].state === 'saved' ? '가' : '나'
      expect((two.find((r) => r.state === 'conflict') as any).row).toMatchObject({ text: won, rev: 2 })
    }
  })

  it('휴지통 · 되살리기: 번호가 그대로이고, 그사이 고친 글이면 옮기지 않고 지금 줄을 준다', async () => {
    await wipe()
    const a = uidOf(1)
    await putMemo(D, a, put('처음'))
    const idOf = async () => (await db.owner.sql`select id from portal.memos where uid = ${a}`)[0].id
    const id = await idOf()
    await putMemo(D, a, put('다른 곳의 고침', { base: 1 }))
    expect(await trashMemo(D, a, 1)).toMatchObject({ state: 'conflict', row: { text: '다른 곳의 고침', deletedAt: null } })
    for (let i = 0; i < 2; i++) expect(await trashMemo(D, a, 2)).toEqual({ state: 'saved', rev: 2 })
    expect(await listMemos(D, 'ceo')).toMatchObject({ items: [], live: [], trash: [{ uid: a, rev: 2 }], more: false })
    expect([await anyMemo(D), await hasStarted(D)]).toEqual([true, false]) // 휴지통에 있는 것도 넣은 것이다
    expect(await restoreMemo(D, a, 1)).toMatchObject({ state: 'conflict' })
    for (const move of [trashMemo, restoreMemo]) expect(await move(D, a, null)).toMatchObject({ state: 'conflict', row: { rev: 2 } }) // 모르면 옮기지 않고 지금 줄을 준다
    expect(await restoreMemo(D, a, 2)).toEqual({ state: 'saved', rev: 3 })
    expect(await restoreMemo(D, a, 2)).toMatchObject({ state: 'conflict', row: { rev: 3, deletedAt: null } })
    expect(await trashMemo(D, a, 2)).toMatchObject({ state: 'conflict', row: { deletedAt: null } }) // 되살리기 앞에 떠난 지우기가 늦게 왔다
    expect(await restoreMemo(D, a, 3)).toEqual({ state: 'saved', rev: 4 }) // 살아 있어도 올린다 — 아직 오지 않은 지우기를 막는다
    expect(await idOf()).toBe(id)
    expect([await trashMemo(D, uidOf(9), 1), await restoreMemo(D, uidOf(9), null)]).toEqual([{ state: 'none' }, { state: 'none' }])
  })

  it('5만 자: 탭 · ⚠\ufe0f · 가족 이모지 · 앞뒤 빈칸이 글자 하나 다르지 않게 나온다', async () => {
    await wipe()
    const text = ` \n\t${'⚠\ufe0f 👨\u200d👩\u200d👧\t가나다\r\n'.repeat(4000)}끝  \n`
    expect([...text].length).toBeGreaterThan(50_000)
    const { ask } = apiOf(D, 'author')
    expect((await ask('PUT', `/${uidOf(1)}`, body(text))).body).toEqual({ uid: uidOf(1), rev: 1 })
    expect((await ask('GET', '?persona=ceo')).body.items[0].text === text).toBe(true)
  })

  it('서버의 검사를 지난 경계값은 DB의 제약에 걸리지 않고, 제약 자체는 산다 (M5)', async () => {
    await wipe()
    const edge = [put('x'), put('😀'.repeat(MEMO_TEXT_MAX)), put(String.fromCharCode(1).repeat(MEMO_TEXT_MAX)), put('글', { persona: null }), put('글', { persona: `a${'-'.repeat(31)}` }), put('글', { createdAt: '2000-01-01T00:00:00.000Z' }), put('글', { updatedAt: '2099-01-01T00:00:00.000Z' }), put('글', { base: 2147483647 })]
    for (const [i, v] of edge.entries()) expect((await putMemo(D, uidOf(i), v)).state).toBe('saved')
    const bad = { uid: uidOf(99), text: '글', createdAt: new Date(), updatedAt: new Date() }
    for (const v of [{ text: '' }, { text: 'x'.repeat(MEMO_TEXT_MAX + 1) }, { persona: '@widget-bar' }, { rev: 0 }, { origin: 'other' }, { made: Array(21).fill('link:1') }]) {
      const e = (await D.insert(memos).values({ ...bad, ...v }).catch((x: unknown) => x)) as { cause?: { code?: string } }
      expect(e.cause?.code).toBe('23514')
    }
  })

  it('목록: 페르소나마다 따로 · 최근 것부터 · 줄 수와 바이트 한도 · 더 있음 (M20)', async () => {
    await wipe()
    for (let n = 0; n < 6; n++) await putMemo(D, uidOf(n), put(`글 ${n}`, { updatedAt: `2026-12-0${n + 1}T00:00:00.000Z` }))
    await putMemo(D, uidOf(50), put('공통', { persona: null }))
    const all = await listMemos(D, 'ceo')
    expect([all.items.map((m) => m.text), all.more, all.live.length]).toEqual([['글 5', '글 4', '글 3', '글 2', '글 1', '글 0'], false, 6])
    expect((await listMemos(D, null)).items.map((m) => m.text)).toEqual(['공통'])
    const few = await listMemos(D, 'ceo', { rows: 2 })
    expect([few.items.length, few.more, few.live.length, isMemoList(few, 'ceo'), isMemoList(few, 'parent')]).toEqual([2, true, 6, true, false])
    for (let n = 0; n < 3; n++) await putMemo(D, uidOf(60 + n), put(String.fromCharCode(1).repeat(1000), { persona: 'parent' })) // JSON에서 여섯 배
    const tight = await listMemos(D, 'parent', { bytes: 13_000 })
    expect([tight.items.length, tight.more, tight.live.length]).toEqual([2, true, 3])
    expect((await listMemos(D, 'parent', { bytes: 10 })).items.length).toBe(1) // 하나는 늘 준다
  })

  it('409의 답은 그 한 줄의 칸 일곱뿐이고 no-store. 없는 메모는 없다고 (M8)', async () => {
    await wipe()
    const { ask } = apiOf(D, 'author')
    const at = `/${uidOf(1)}`
    await ask('PUT', at, body('표의 글'))
    await ask('PUT', `/${uidOf(2)}`, body('다른 메모'))
    const r = await ask('PUT', at, body('내 글'))
    expect([r.status, r.cache, Object.keys(r.body).sort(), Object.keys(r.body.row).sort()]).toEqual([409, 'no-store', ['detail', 'row'], ['createdAt', 'deletedAt', 'persona', 'rev', 'text', 'uid', 'updatedAt']])
    expect([JSON.stringify(r.body).includes('다른 메모'), r.body.detail.includes('글'), r.body.row.uid]).toEqual([false, false, uidOf(1)])
    expect((await ask('POST', `/${uidOf(9)}/trash`, { base: 1 })).body).toMatchObject({ uid: uidOf(9), gone: true })
    expect((await ask('POST', `${at}/trash`, { base: 1 })).body).toEqual({ uid: uidOf(1), rev: 1 })
    const trashed = await ask('PUT', at, body('표의 글'))
    expect([trashed.status, trashed.body.detail, typeof trashed.body.row.deletedAt]).toEqual([409, '휴지통에 있는 메모다', 'string'])
  })

  it('"넣은 적이 있나"는 이 화면에서 물을 때만 메모를 본다', async () => {
    const { part } = apiOf(D, 'author')
    expect([await part.started!('same-origin'), await part.started!(undefined), await part.started!('none')]).toEqual([true, false, false])
  })

  it('고친 기록에 아무것도 남지 않는다 (M2)', async () => {
    for (const t of ['portal.edits', 'parent.edits']) expect(Number((await db.owner.sql.unsafe(`select count(*)::int as n from ${t}`) as any).at(-1)?.rows?.[0]?.n ?? (await db.owner.sql.unsafe(`select count(*)::int as n from ${t}`) as any)[0]?.n)).toBe(0)
  })

  it('DB가 실패해도 답 · 터미널 · 오류 객체에 메모 글이 없다 (M6)', async () => {
    const secret = 'q7z-secret-memo'
    const said: string[] = []
    const spies = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a) => void said.push(a.map(String).join(' '))))
    await db.owner.sql.unsafe(`alter table portal.memos add constraint planted check ("text" !~ 'q7z')`)
    try {
      const raw = await D.insert(memos).values({ uid: uidOf(77), text: secret, createdAt: new Date(), updatedAt: new Date() }).catch((e: unknown) => e)
      expect(String(raw).includes('q7z')).toBe(true) // 대조: 원래 오류에는 글이 실린다
      const e = (await putMemo(D, uidOf(77), put(secret)).catch((x: unknown) => x)) as Error & { code: string }
      expect([e.message, e.code, e.cause, `${e.stack}${JSON.stringify(e)}`.includes('q7z')]).toEqual(['portal.memos: DB 오류 23514', '23514', undefined, false])
      const r = await apiOf(D, 'author').ask('PUT', `/${uidOf(77)}`, body(secret))
      expect([r.status, r.cache, JSON.stringify(r.body).includes('q7z'), said.join('').includes('q7z')]).toEqual([500, 'no-store', false, false])
    } finally {
      await db.owner.sql.unsafe('alter table portal.memos drop constraint planted')
      for (const s of spies) s.mockRestore()
    }
  })

  // 되돌리는 글: 사람이 백업한 뒤에 돌린다. 표에만 있는 메모는 함께 사라진다.
  // 실제 DB에서는 이어서 drizzle.__drizzle_migrations의 마지막 줄(0019)도 지운다
  it('되돌리는 SQL: 표를 지우면 앞의 꼴이고, 다시 넣으면 그대로 선다', async () => {
    const tables = async () => (await db.owner.sql`select table_name as t from information_schema.tables where table_schema = 'portal' order by 1`).map((r) => r.t)
    const before = await tables()
    await db.owner.sql.unsafe('DROP TABLE "portal"."memos"')
    expect(before.filter((t) => t !== 'memos')).toEqual(await tables())
    await db.apply(TAGS.filter((t) => t.endsWith('_memos'))) // 메모 표를 만든 마이그레이션 (그 뒤에 다른 것이 더해져도)
    expect(await tables()).toEqual(before)
    expect((await db.owner.sql`select has_table_privilege('code', 'portal.memos', 'SELECT') as t`)[0].t).toBe(false)
  })
})
