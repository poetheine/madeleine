// 만든 페르소나를 쓰는 길 (이슈 #21 걸음 4, docs/security/security-persona-create.md PC20 ~ PC23): 만들기 · 고치기 · 지우기 · 되돌리기.
// 묶음(parts/personas.ts)의 길과 문을 그대로 걸고, 파일은 임시 폴더에, 켬은 지어낸 줄에서 읽는다. 사용자의 폴더 · DB에는 닿지 않는다. 이름은 지어낸 것이다
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { ORIGINS } from '../../core-api/src/gate/origin'
import { REAL_IO } from '../../core-api/src/home/store'
import { newPersonaId, PERSONA_ACTIONS, PERSONA_REASONS, personaStoreOf } from '../../core-api/src/persona-store'
import part from '../../core-api/src/parts/personas'
import { isPersonaAction, isPersonaCreate } from '../../core-api/src/personas'
import type { Db } from '../../../packages/db/src/client'
import { savePersonaPrefs, type PersonaPref } from '../../../packages/db/src/personas'
import { isMyPersonaId, MY_PERSONA_LIMITS } from '../../../schemas/my-persona-schema'

const [A, B, C] = ['p-aaaaaaaa', 'p-bbbbbbbb', 'p-cccccccc']
const MARK = '표식이름'
const R = PERSONA_REASONS
const DELETED = '2026-12-02T03:04:05Z'
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'my-persona-write-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))

let n = 0
let dir = ''
let prefs: PersonaPref[] | null = [] // null = DB를 읽지 못한다
let touched: string[] = []
let onRead: (() => void) | null = null // 켬을 읽은 바로 뒤에
const pref = (id: string, enabled: boolean): PersonaPref => ({ id, enabled, position: 0, isDefault: false })
// 켬을 읽는 것 말고는 무엇을 불러도 적고 던진다
const db = new Proxy({} as Record<string, unknown>, {
  get(_, key) {
    if (key !== 'select') return (touched.push(String(key)), () => { throw new Error('DB에 쓰면 안 된다') })
    return () => ({
      from: (table: unknown) => {
        touched.push(`select ${(table as Record<symbol, string>)[Symbol.for('drizzle:Name')]}`)
        return { orderBy: async () => { if (!prefs) throw new Error(`연결 끊김 ${MARK}`); const now = prefs; onRead?.(); return now } }
      },
    })
  },
}) as unknown as Db

const file = (id: string) => join(dir, `${id}.json`)
const raw = (id: string) => JSON.parse(readFileSync(file(id), 'utf8'))
const put = (id: string, over: object | string = {}) => writeFileSync(file(id), typeof over === 'string' ? over : JSON.stringify({ $schema: '../x.json', id, label: `${MARK} ${id.at(-1)}`, ...over }), { mode: 0o600 })
const look = () => (existsSync(dir) ? readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')]) : null)
const store = (writable = true, own = false) => personaStoreOf(() => dir, () => writable, own)

const PRESSED = { 'sec-fetch-site': 'same-origin', origin: [...ORIGINS][0], 'content-type': 'application/json' }
// 묶음을 연다. 길마다 선언한 문을 앞에 세운다. moved = 변수로 옮긴 자리를 준다
function api(id: 'author' | 'team' = 'team', moved = true) {
  vi.stubEnv('MADELEINE_PERSONAS_DIR', moved ? dir : undefined)
  const own = part.open(db, { id, pressed: () => { throw new Error('DB 쓰기 스위치를 보면 안 된다') } })
  const app = new Hono().basePath('/api')
  app.use('*', async (c, next) => {
    const door = Object.values(own.routes).find((d) => 'shape' in d && d.shape(c.req.method, c.req.path))
    const why = door && 'deny' in door ? door.deny({ method: c.req.method, secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') }) : '없는 길'
    return why ? c.json({ detail: why }, 403) : next()
  })
  own.mount(app as never)
  return async (method: string, path = '', body?: unknown, headers: Record<string, string> = PRESSED) => {
    const res = await app.request(`/api/personas${path}`, { method, headers, ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }) })
    const text = await res.text()
    if (method === 'POST') expect([text.includes(MARK), text.includes(TMP)]).toEqual([false, false]) // 이름은 읽는 길의 답에만 (PC5)
    return { status: res.status, cache: res.headers.get('cache-control'), body: JSON.parse(text) }
  }
}
type Send = ReturnType<typeof api>
const listed = async (send: Send, deleted = false) => (await send('GET', deleted ? '?deleted=1' : '')).body.personas as { id: string; seen: string }[]
const seenOf = async (send: Send, id: string) => [...(await listed(send)), ...(await listed(send, true))].find((p) => p.id === id)?.seen ?? 'x'
const act = async (send: Send, id: string, action: string, more: object = {}) => send('POST', `/${id}/${action}`, { seen: await seenOf(send, id), ...more })

const said: ReturnType<typeof vi.spyOn>[] = []
beforeEach(() => {
  dir = join(TMP, String(n++))
  mkdirSync(dir, { mode: 0o700 })
  prefs = []
  touched = []
  said.push(...(['log', 'info', 'warn', 'error'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined)))
})
afterEach(() => {
  expect(said.map((s) => s.mock.calls.length)).toEqual([0, 0, 0, 0])
  said.splice(0).forEach((s) => s.mockRestore())
  vi.unstubAllEnvs()
})

describe('만들기 (PC20)', () => {
  it('파일 하나가 0600으로 생긴다. id는 서버가 짓는 p- + 여덟 자이고, 답에는 이름이 없다', async () => {
    const send = api()
    const r = await send('POST', '', { label: `  ${MARK}  `, color: 'leaf' })
    const id = r.body.id as string
    expect([r.status, r.cache, Object.keys(r.body).sort(), isMyPersonaId(id), readdirSync(dir)]).toEqual([201, 'no-store', ['id', 'seen'], true, [`${id}.json`]])
    expect([raw(id), statSync(file(id)).mode & 0o777]).toEqual([{ id, label: MARK, color: 'leaf' }, 0o600])
    expect((await listed(send)).map((p) => [p.id, p.seen])).toEqual([[id, r.body.seen]])
    const ids = Array.from({ length: 500 }, newPersonaId)
    expect([ids.every(isMyPersonaId), new Set(ids).size, touched]).toEqual([true, 500, []])
  })
  it('본문: id를 보내거나 모르는 칸 · 모르는 색 · 틀린 이름이면 400이고 파일이 생기지 않는다', async () => {
    const send = api()
    for (const body of [{}, [], 'null', '{', { label: MARK, id: A }, { label: MARK, badge: '표' }, { label: MARK, deleted: DELETED }, { label: '' }, { label: '  ' }, { label: 'x'.repeat(41) }, { label: `${MARK}\u200b` }, { label: 3 }, { label: MARK, color: 'red' }, { label: MARK, color: null }]) expect([body, (await send('POST', '', body)).status]).toEqual([body, 400])
    expect((await send('POST', '', { label: MARK }, { ...PRESSED, 'content-type': 'text/plain' })).status).toBe(415)
    expect((await send('POST', '', { label: 'x'.repeat(17 * 1024) })).status).toBe(413)
    expect(look()).toEqual([])
  })
  it('100개는 지운 것과 틀린 것까지 센다: 409이고 폴더는 그대로다', async () => {
    const send = api()
    for (let i = 0; i < MY_PERSONA_LIMITS.files - 2; i++) put(`p-${String(i).padStart(8, '0')}`, i % 2 ? { deleted: DELETED } : {})
    put(A, '{')
    expect((await send('POST', '', { label: MARK })).status).toBe(201)
    const before = look()
    const r = await send('POST', '', { label: MARK })
    expect([r.status, r.body.detail, look()]).toEqual([409, R.full, before])
  })
  it('있는 파일을 덮지 않는다: 겹치면 다시 짓고, 그사이 생긴 것도 그대로 둔다', () => {
    put(A, { deleted: DELETED })
    const ids = [A, A, B]
    expect(store().create({ label: 'x' }, REAL_IO, () => ids.shift()!).id).toBe(B)
    expect(() => store().create({ label: 'x' }, { ...REAL_IO, beforeSwap: () => put(C) }, () => C)).toThrow(R.changed)
    expect(raw(C).label).toBe(`${MARK} c`)
  })
  it('폴더가 없으면 이때 0700으로 만든다. 고리 · 남이 고칠 수 있는 폴더에는 쓰지 않는다', () => {
    const top = dir
    dir = join(top, 'data', 'personas')
    store(true, true).create({ label: 'x' })
    expect([statSync(dir).mode & 0o777, readdirSync(dir).length]).toEqual([0o700, 1])
    const real = dir
    dir = join(top, 'link')
    symlinkSync(real, dir)
    expect(() => store().create({ label: 'x' })).toThrow(R.dir)
    dir = join(top, 'loose')
    mkdirSync(dir)
    chmodSync(dir, 0o777)
    expect(() => store().create({ label: 'x' })).toThrow(R.dir)
    expect([readdirSync(dir), readdirSync(real).length]).toEqual([[], 1])
  })
})

describe('고치기 (PC20)', () => {
  it('맡은 칸만 바뀐다. 안 보낸 배지와 색은 있던 그대로, 배지 null은 뺀다', async () => {
    const send = api()
    put(A, { badge: '표', color: 'rose' })
    const start = raw(A)
    expect((await act(send, A, 'edit', { label: ` ${MARK} 둘 ` })).status).toBe(200)
    expect(raw(A)).toEqual({ ...start, label: `${MARK} 둘` })
    await act(send, A, 'edit', { label: MARK, badge: '새', color: 'leaf' })
    expect(raw(A)).toEqual({ ...start, label: MARK, badge: '새', color: 'leaf' })
    await act(send, A, 'edit', { label: MARK, badge: null })
    const { badge: _, ...plain } = start
    expect([raw(A), statSync(file(A)).mode & 0o777, readdirSync(dir), touched]).toEqual([{ ...plain, label: MARK, color: 'leaf' }, 0o600, [`${A}.json`], []])
    const before = look()
    for (const more of [{}, { label: MARK, id: B }, { label: MARK, badge: '세글자' }, { label: MARK, color: 'red' }, { label: MARK, deleted: DELETED }]) expect([more, (await act(send, A, 'edit', more)).status]).toEqual([more, 400])
    expect((await send('POST', `/${A}/edit`, { label: MARK })).status).toBe(400) // 지문 없이는 고치지 않는다
    expect(look()).toEqual(before)
  })
  it('두 창에서 고치면 나중 것은 409이고 앞 것이 남는다', async () => {
    const send = api()
    put(A)
    const seen = await seenOf(send, A)
    expect((await send('POST', `/${A}/edit`, { seen, label: '먼저' })).status).toBe(200)
    const before = look()
    for (const [action, more] of [['edit', { label: '나중' }], ['delete', {}]] as const) {
      prefs = [pref(A, false)]
      const r = await send('POST', `/${A}/${action}`, { seen, ...more })
      expect([action, r.status, r.body.detail]).toEqual([action, 409, R.changed])
    }
    expect([look(), raw(A).label]).toEqual([before, '먼저'])
  })
  it('틀린 파일은 덮지 않고, 쓰다 끊기거나 그사이 바뀌면 앞 파일 그대로다', async () => {
    const send = api()
    put(A, '{')
    put(B, { more: 1 })
    put(C)
    const before = look()
    prefs = [pref(A, false), pref(B, false)]
    for (const id of [A, B]) for (const [action, more] of [['edit', { label: 'x' }], ['delete', {}], ['restore', {}]] as const) expect([id, action, (await send('POST', `/${id}/${action}`, { seen: 'x', ...more })).body.detail]).toEqual([id, action, R.bad])
    expect((await send('POST', '/p-zzzzzzzz/edit', { seen: 'x', label: 'x' })).status).toBe(404)
    const seen = await seenOf(send, C)
    const boom = () => { throw new Error('끊김') }
    for (const io of [{ ...REAL_IO, write: boom }, { ...REAL_IO, rename: boom }]) expect(() => store().change(C, seen, { action: 'edit', label: 'x' }, io)).toThrow(R.write)
    expect(look()).toEqual(before) // 남은 임시 파일도 없다
    expect(() => store().change(C, seen, { action: 'edit', label: 'x' }, { ...REAL_IO, beforeSwap: () => put(C, { badge: '새' }) })).toThrow(R.changed)
    expect(raw(C).badge).toBe('새')
  })
})

describe('문과 자리 (PC21)', () => {
  it('머리 없음 · 다른 자리 · 다른 Origin → 403이고 파일이 생기지 않는다', async () => {
    const send = api()
    put(A)
    const before = look()
    const type = { 'content-type': 'application/json' }
    for (const headers of [type, { ...PRESSED, 'sec-fetch-site': 'cross-site' }, { ...PRESSED, 'sec-fetch-site': 'none' }, { ...PRESSED, origin: 'http://other.test' }, { ...type, 'sec-fetch-site': 'same-origin' }])
      for (const path of ['', ...PERSONA_ACTIONS.map((a) => `/${A}/${a}`)]) expect([headers, path, (await send('POST', path, { seen: 'x', label: 'x' }, headers)).status]).toEqual([headers, path, 403])
    expect([look(), touched]).toEqual([before, []])
  })
  it('개발 사이트는 폴더를 적을 때만, 쓰는 사이트는 정해진 자리에만. DB 쓰기 스위치는 보지 않는다', async () => {
    expect((await api('team')('POST', '', { label: MARK })).status).toBe(201) // 스위치를 보면 api()가 던진다
    const before = look()
    for (const [id, moved] of [['team', false], ['author', true]] as const) {
      const r = await api(id, moved)('POST', '', { label: MARK })
      expect([r.status, r.body.detail]).toEqual([403, R.closed])
    }
    expect([look(), touched]).toEqual([before, []])
    expect(() => store(false).create({ label: 'x' })).toThrow(R.closed)
  })
  it('길의 꼴은 정확히', () => {
    expect([isPersonaCreate('POST', '/api/personas'), isPersonaCreate('POST', '/api/personas/'), isPersonaCreate('GET', '/api/personas')]).toEqual([true, false, false])
    for (const a of PERSONA_ACTIONS) expect(isPersonaAction('POST', `/api/personas/${A}/${a}`)).toBe(true)
    for (const [m, p] of [['GET', `${A}/edit`], ['PUT', `${A}/edit`], ['POST', A], ['POST', `${A}/edit/`], ['POST', '%2e%2e/edit'], ['POST', 'ceo/edit'], ['POST', 's-aaaaaa/delete'], ['POST', `${A}/purge`]]) expect([m, p, isPersonaAction(m, `/api/personas/${p}`)]).toEqual([m, p, false])
  })
})

describe('지우기와 되돌리기 (PC22 · PC23)', () => {
  it('켜져 있거나 줄이 없으면 409, DB를 못 읽으면 500이고 까닭에 오류 글이 없다. 파일은 그대로다', async () => {
    const send = api()
    put(A)
    const before = look()
    for (const [state, status, detail] of [[[pref(A, true)], 409, R.on], [[], 409, R.on], [[pref(B, false)], 409, R.on], [null, 500, '저장하지 못했다']] as const) {
      prefs = state && [...state]
      const r = await act(send, A, 'delete')
      expect([state, r.status, r.body.detail]).toEqual([state, status, detail])
    }
    expect(look()).toEqual(before)
  })
  it('지우고 되돌린 앞뒤가 같다. 지운 때만 적고, 켬은 바꾸지 않고, 메모의 표는 읽지 않는다', async () => {
    const send = api()
    put(A, { badge: '표', color: 'rose' })
    put(B)
    prefs = [pref(A, false)]
    const [before, list] = [look(), await listed(send)]
    const r = await act(send, A, 'delete')
    expect([r.status, Object.keys(r.body).sort(), raw(A)]).toEqual([200, ['deleted', 'id', 'seen'], { ...JSON.parse(before![0][1]), deleted: r.body.deleted }])
    expect([(await listed(send)).map((p) => p.id), (await listed(send, true)).map((p) => p.id)]).toEqual([[B], [A]])
    for (const [action, more] of [['edit', { label: 'x' }], ['delete', {}]] as const) expect([action, (await act(send, A, action, more)).body.detail]).toEqual([action, R.gone])
    expect((await act(send, A, 'restore')).status).toBe(200)
    expect([raw(A), (await listed(send)).map(({ seen: _, ...p }) => p)]).toEqual([JSON.parse(before![0][1]), list.map(({ seen: _, ...p }) => p)])
    expect((await act(send, A, 'restore')).body.detail).toBe(R.kept)
    expect([...new Set(touched)]).toEqual(['select personas']) // 켬을 읽는 것뿐이다
  })
  it('켬 저장과 지우기가 겹치면 먼저 온 것부터 하나씩 한다 — 켜진 채 지워지지 않는다', async () => {
    const send = api()
    const list = [pref('ceo', true), { ...pref(A, true), position: 1 }]
    const live = () => readdirSync(dir).map((f) => f.slice(0, -5)).filter((id) => raw(id).deleted === undefined)
    // 저장이 먼저: 다 적힌 뒤에 지우기가 켬을 본다
    put(A)
    prefs = [pref(A, false)]
    const seen = await seenOf(send, A)
    const hold = Promise.withResolvers<void>()
    const slow = { transaction: async () => (await hold.promise, (prefs = list)), select: (db as unknown as { select: unknown }).select } as unknown as Db
    const saving = savePersonaPrefs(slow, list, live)
    const deleting = send('POST', `/${A}/delete`, { seen })
    await new Promise((r) => setTimeout(r, 30))
    hold.resolve()
    await saving
    expect([(await deleting).body.detail, raw(A).deleted]).toEqual([R.on, undefined])
    // 지우기가 먼저: 켬을 읽고 파일에 적기 전에 온 저장은 지운 뒤의 목록을 본다
    prefs = [pref(A, false)]
    let late: Promise<unknown> | undefined
    onRead = () => {
      onRead = null
      late = savePersonaPrefs(slow, list, live).catch((e: unknown) => e)
    }
    const first = send('POST', `/${A}/delete`, { seen })
    expect([(await first).status, await late]).toMatchObject([200, { status: 409 }])
    expect([typeof raw(A).deleted, prefs]).toEqual(['string', [pref(A, false)]])
  })
  it('켬을 저장할 때 지금 없는 만든 페르소나는 받지 않는다 — 옛 목록을 든 창이 지운 것을 켜 두지 못한다', async () => {
    const all = [pref('ceo', true), { ...pref(A, true), position: 1 }]
    await expect(savePersonaPrefs(db, all, () => [B])).rejects.toMatchObject({ status: 409 })
    expect(touched).toEqual([])
    const done = vi.fn(async () => undefined)
    const open = { transaction: done, select: (db as unknown as { select: unknown }).select } as unknown as Db
    await savePersonaPrefs(open, all, () => [A])
    await savePersonaPrefs(open, [pref('ceo', true)], () => { throw new Error('만든 것이 없으면 폴더를 읽지 않는다') })
    expect(done).toHaveBeenCalledTimes(2)
  })
})
