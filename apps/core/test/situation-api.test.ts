// 상황의 목록을 읽는 길과 pnpm schema:check (이슈 #196, docs/security/security-situations.md SI4 ~ SI7).
// 사용자의 실제 폴더는 보지 않는다 — 모두 시험마다 새로 만든 임시 폴더이고, 변수를 주지 않는 시험은 개발 사이트이거나 집 폴더가 임시 폴더다
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountPages } from '../../core-api/src/pages'
import part from '../../core-api/src/parts/situations'
import { SITES } from '../../core-api/src/site'
import { isSituationRoute, mySituationsDir, SITUATION_READ_REASON } from '../../core-api/src/situations'
import { situationHome } from '../../../schemas/situation-home'
import type { Db } from '../../../packages/db/src/client'
import { keywords } from '../../../packages/db/src/tables/portal/keywords'
import { links } from '../../../packages/db/src/tables/portal/links'
import { situationsDirOf } from '../../../packages/db/src/situation-file'
import { USER_FOLDER } from '../../../packages/db/src/user-folder'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'situation-api-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
afterEach(() => void vi.unstubAllEnvs())
let n = 0
const fresh = () => {
  const d = join(TMP, String(n++))
  mkdirSync(d)
  return d
}
const put = (dir: string, id: string, over: object | string = {}) => writeFileSync(join(dir, `${id}.json`), typeof over === 'string' ? over : JSON.stringify({ id, kind: 'situation', label: '목업', draws: ['writer'], ...over }))

// 상황이 없으면 DB에 묻지 않는다 — 닿으면 던진다 (SI7)
const untouchable = new Proxy({}, {
  get() {
    throw new Error('DB에 닿으면 안 된다')
  },
}) as unknown as Db
// 세는 물음이 어느 표에 갔는지 적고 지어낸 수를 준다. 실제 DB에서 세는 것은 situation-db.test.ts
const asked: unknown[] = []
let counts: { links: object[]; keywords: object[] } = { links: [], keywords: [] }
const counting = {
  select: () => ({ from: (t: unknown) => (asked.push(t), { innerJoin: () => ({ where: () => ({ groupBy: async () => (t === links ? counts.links : counts.keywords) }) }) }) }),
} as unknown as Db
const SCREEN = { 'sec-fetch-site': 'same-origin' }
function apiOf(id: 'author' | 'team', dir: string | undefined, db: Db = counting) {
  if (id === 'author' && dir === undefined) throw new Error('쓰는 사이트의 시험에는 폴더를 꼭 준다 — 사용자의 진짜 폴더를 읽게 된다')
  vi.stubEnv('MADELEINE_SITUATIONS_DIR', dir)
  const own = part.open(db, { id, pressed: () => null })
  const app = new Hono().basePath('/api')
  const door = own.routes['GET /situations']
  app.get('/situations', async (c, next) => {
    const why = 'deny' in door ? door.deny({ method: 'GET', secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') }) : '문 없음'
    return why ? c.json({ detail: why }, 403) : next()
  })
  own.mount({ get: (p: string, b: never) => app.get(p, b), post: () => undefined } as never) // 담는 길은 situation-items.test.ts
  return async (headers: Record<string, string> = SCREEN) => {
    const res = await app.request('/api/situations', { headers })
    const text = await res.text()
    return { status: res.status, cache: res.headers.get('cache-control'), text, body: JSON.parse(text) }
  }
}
const EMPTY = { situations: [], problems: [] }

describe('GET /api/situations', () => {
  it('파일 다섯(쓰는 중 둘 · 치워 둠 · 지움 · 틀림)에서 셋이 오고 까닭이 하나다', async () => {
    const dir = fresh()
    put(dir, 's-aaaaaa', { label: '출간 준비' })
    put(dir, 's-bbbbbb', { label: '이사', badge: '집' })
    put(dir, 's-cccccc', { label: '여행', away: '2026-12-01' })
    put(dir, 's-dddddd', { label: '지운 것', away: '2026-12-01', deleted: '2026-12-02T03:04:05Z' })
    put(dir, 's-eeeeee', { draws: [] })
    const r = await apiOf('author', dir)()
    const none = { links: 0, keywords: 0 }
    const seen = expect.stringMatching(/^[0-9a-f]{64}$/)
    expect([r.status, r.cache]).toEqual([200, 'no-store'])
    expect(r.body).toEqual({
      situations: [{ id: 's-aaaaaa', label: '출간 준비', badge: '출', seen, held: none }, { id: 's-bbbbbb', label: '이사', badge: '집', seen, held: none }, { id: 's-cccccc', label: '여행', badge: '여', away: '2026-12-01', seen, held: none }],
      problems: ['s-eeeeee.json: draws가 비었다 — 페르소나를 하나 이상 적는다'],
    })
    const [first] = r.body.situations
    put(dir, 's-aaaaaa', { label: '출간 준비', note: '한 줄' })
    expect((await apiOf('author', dir)()).body.situations[0].seen).not.toBe(first.seen) // 지문은 파일의 것
  })
  it('없는 폴더는 빈 목록이고 폴더가 생기지 않는다', async () => {
    const dir = join(fresh(), 'none')
    expect((await apiOf('author', dir, untouchable)()).body).toEqual(EMPTY)
    expect(existsSync(dir)).toBe(false)
  })
  it('held: 링크와 키워드 두 표에만 묻고, 모르는 id의 수는 버린다. 보일 상황이 없으면 묻지 않는다 (SI7)', async () => {
    const dir = fresh()
    put(dir, 's-dddddd', { away: '2026-12-01', deleted: '2026-12-02T03:04:05Z' })
    expect((await apiOf('author', dir, untouchable)()).status).toBe(200)
    put(dir, 's-aaaaaa')
    put(dir, 's-bbbbbb', { away: '2026-12-01' })
    counts = { links: [{ id: 's-aaaaaa', n: 2 }, { id: 's-zzzzzz', n: 9 }], keywords: [{ id: 's-aaaaaa', n: 1 }, { id: 's-bbbbbb', n: 3 }, { id: 's-dddddd', n: 4 }] }
    asked.length = 0
    const r = await apiOf('author', dir)()
    counts = { links: [], keywords: [] }
    expect(r.body.situations.map((s: { id: string; held: object }) => [s.id, s.held])).toEqual([['s-aaaaaa', { links: 2, keywords: 1 }], ['s-bbbbbb', { links: 0, keywords: 3 }]])
    expect([asked.length, asked.includes(links), asked.includes(keywords)]).toEqual([2, true, true])
    expect(/s-zzzzzz|s-dddddd/.test(r.text)).toBe(false)
  })
  it('DB가 답하지 않으면 500이고 오류 글을 싣지 않는다', async () => {
    const dir = fresh()
    put(dir, 's-aaaaaa')
    const r = await apiOf('author', dir, untouchable)()
    expect([r.status, r.cache, r.body]).toEqual([500, 'no-store', { detail: '상황을 읽지 못했다' }])
  })
  it('읽은 앞뒤로 폴더가 바이트까지 같고, 터미널에 아무것도 남지 않고, 까닭에 이름 · 경로가 없다 (SI5 · SI7)', async () => {
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    const dir = fresh()
    const MARK = '표식이름'
    const texts = { label: MARK, badge: `${MARK}넘침`, note: MARK }
    put(dir, 's-aaaaaa', { label: MARK })
    put(dir, 's-bbbbbb', { ...texts, away: MARK, deleted: MARK })
    put(dir, 's-cccccc', { ...texts, label: MARK.repeat(20) })
    put(dir, 's-dddddd', `{ "label": "${MARK}", `)
    put(dir, 's-ffffff', { ...texts, id: 's-gggggg' })
    symlinkSync(join(dir, 's-aaaaaa.json'), join(dir, 's-hhhhhh.json'))
    const look = () => readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8'), statSync(join(dir, f)).mtimeMs])
    const before = look()
    const r = await apiOf('author', dir)()
    expect(look()).toEqual(before)
    expect(r.body.situations.map((s: { label: string }) => s.label)).toEqual([MARK])
    expect(r.body.problems.length).toBeGreaterThanOrEqual(5)
    expect(r.body.problems.filter((p: string) => p.includes(MARK))).toEqual([])
    expect(r.text).not.toContain(TMP)
    expect(said.map((s) => s.mock.calls.length)).toEqual([0, 0, 0, 0])
    said.forEach((s) => s.mockRestore())
  })
  it('상황 파일을 읽는 코드는 이 길과 schema:check뿐이다 — 다른 길의 답에 이름이 실리지 않는다 (SI5)', () => {
    const walk = (dir: string): string[] => (existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' ? [] : e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.ts') ? [`${dir}/${e.name}`] : [])) : [])
    const files = ['apps/core-api', 'apps/gliam/api', 'apps/studio/api', 'packages/db'].flatMap(walk)
    expect(files.some((f) => f.startsWith('apps/studio/api/'))).toBe(existsSync(join(ROOT, 'apps/studio/api'))) // 있는데 세지 않으면 떨어진다
    const uses = files.filter((f) => /\breadSituations\(/.test(readFileSync(join(ROOT, f), 'utf8')))
    expect(uses.sort()).toEqual(['apps/core-api/src/situations.ts', 'packages/db/scripts/schema-check.ts', 'packages/db/src/situation-file.ts'])
  })
})

describe('문과 자리 (SI4)', () => {
  it('이 화면에서 연 것만. 길의 꼴은 정확히', async () => {
    const dir = fresh()
    put(dir, 's-aaaaaa')
    for (const id of ['author', 'team'] as const) {
      const ask = apiOf(id, dir)
      for (const headers of [{}, { 'sec-fetch-site': 'none' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site', origin: 'http://other.test' }] as Record<string, string>[]) {
        const r = await ask(headers)
        expect([r.status, r.body]).toEqual([403, { detail: SITUATION_READ_REASON }])
      }
      expect((await ask()).body.situations.length).toBe(1)
    }
    expect([part.screenOnly, part.noStore]).toEqual([true, true])
    expect(isSituationRoute('GET', '/api/situations')).toBe(true)
    for (const [m, p] of [['POST', ''], ['HEAD', ''], ['GET', '/'], ['GET', '/s-aaaaaa'], ['DELETE', '']]) expect([m, p, isSituationRoute(m, `/api/situations${p}`)]).toEqual([m, p, false])
  })
  it('개발 사이트: 변수가 없으면 빈 목록 — 거절이 아니다. 저장소 안을 적은 것도', async () => {
    for (const dir of [undefined, ROOT, join(ROOT, 'schemas')]) {
      const r = await apiOf('team', dir, untouchable)()
      expect([r.status, r.body]).toEqual([200, EMPTY])
    }
  })
  it('자리: 개발 사이트는 자료 폴더 · 그 안 · 그리로 가는 고리 · 저장소 안이면 없는 것. 쓰는 사이트는 정해진 자리나 적은 자리', () => {
    const home = fresh()
    const mine = join(home, USER_FOLDER)
    mkdirSync(join(mine, 'situations'), { recursive: true })
    const links = fresh()
    symlinkSync(join(mine, 'situations'), join(links, 'dir'))
    for (const dir of [undefined, mine, join(mine, 'situations'), join(mine, 'situations/deep'), join(links, 'dir'), ROOT, join(ROOT, 'nope')]) expect([dir, mySituationsDir(SITES.team, dir, home)]).toEqual([dir, null])
    expect(mySituationsDir(SITES.team, links, home)).toBe(links)
    expect([mySituationsDir(SITES.author, undefined, home), mySituationsDir(SITES.author, links, home)]).toEqual([join(mine, 'situations'), links])
  })
  it('상대 경로 · 빈 값이면 기본 자리로 가지 않고 켤 때 멈춘다', () => {
    for (const bad of ['', 'situations', './x']) {
      expect(() => situationsDirOf(bad, '/mock')).toThrow('절대 경로')
      for (const id of ['author', 'team'] as const) expect(() => apiOf(id, bad)).toThrow('MADELEINE_SITUATIONS_DIR')
    }
  })
})

describe('pnpm schema:check (SI6)', () => {
  // 집 폴더를 임시 폴더로 바꾸고, 그 "진짜" 자리에 틀린 파일을 둔다 — 읽었으면 드러난다
  const home = fresh()
  mkdirSync(join(home, USER_FOLDER, 'situations'), { recursive: true })
  put(join(home, USER_FOLDER, 'situations'), 's-aaaaaa', '{')
  const go = (env: Record<string, string>, ...args: string[]) => {
    const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts'), ...args], { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ...env }, encoding: 'utf8' })
    return { code: r.status, out: r.stdout + r.stderr }
  }
  const NOT_READ = '상황 파일은 읽지 않았다'
  it('홈 폴더만 주면 상황은 읽지 않고 그렇다고 말한다 — Claude Code 세션이 아니어도', () => {
    for (const env of [{ CLAUDECODE: '1' }, {}] as Record<string, string>[]) {
      const r = go({ ...env, MADELEINE_HOME_DIR: fresh() })
      expect([r.code, r.out.includes(NOT_READ), r.out.includes('s-aaaaaa')]).toEqual([0, true, false])
    }
  }, 30_000)
  it('Claude Code 세션: 둘 다 안 주거나 상황 폴더만 주면 아무것도 읽지 않고 멈춘다. --my-home이면 읽는다', () => {
    for (const env of [{}, { MADELEINE_SITUATIONS_DIR: fresh() }] as Record<string, string>[]) {
      const r = go({ CLAUDECODE: '1', ...env })
      expect([r.code, r.out.includes('아무것도 읽지 않았다'), r.out.includes('상황 파일')]).toEqual([2, true, false])
    }
    const mine = go({ CLAUDECODE: '1' }, '--my-home')
    expect([mine.code, mine.out.includes('상황 s-aaaaaa.json: JSON이 아니다')]).toEqual([1, true])
  }, 30_000)
  it('둘 다 주면 그 폴더를 검사한다. 이름은 출력하지 않는다', () => {
    const dir = fresh()
    put(dir, 's-aaaaaa', { label: '표식이름' })
    put(dir, 's-bbbbbb', { label: '표식이름', away: '2026-12-01' })
    put(dir, 's-cccccc', { label: '표식이름', away: '2026-12-01', deleted: '2026-12-02T03:04:05Z' })
    const env = { CLAUDECODE: '1', MADELEINE_HOME_DIR: fresh(), MADELEINE_SITUATIONS_DIR: dir }
    const ok = go(env)
    expect([ok.code, ok.out.includes(`상황 파일 3개 맞음 (쓰는 중 1 · 치워 둠 1 · 지움 1) — ${dir}/<상황 id>.json`), ok.out.includes('표식이름')]).toEqual([0, true, false])
    put(dir, 's-dddddd', { label: '표식이름', deleted: '2026-12-02T03:04:05Z' })
    const bad = go(env)
    expect([bad.code, bad.out.includes('상황 s-dddddd.json: deleted가 있는데 away가 없다'), bad.out.includes('표식이름')]).toEqual([1, true, false])
  }, 30_000)
})

describe('GET /api/pages?persona=<상황 id> (걸음 2-2)', () => {
  const app = new Hono()
  let dirs = 0
  mountPages(app as never, () => (dirs++, null))
  const pagesOf = async (persona: string) => (await app.request(`/pages?persona=${persona}`)).json() as Promise<{ pages: object[]; homes: { persona: string }[]; borrowed?: { id: string; route: string }[] }>
  it('기본 홈 하나와 빌린 화면 둘. 겹치는 카드 파일은 situation-cards.test.ts', async () => {
    const got = await pagesOf('s-aaaaaa')
    expect([got.pages, got.homes, got.borrowed!.map((p) => [p.route, p.id]), dirs]).toEqual([[], [situationHome('s-aaaaaa')], [['/links', 'ceo.links'], ['/keywords', 'ceo.keywords']], 1])
  })
  it('페르소나와 모르는 글의 답은 그대로다', async () => {
    const ceo = await pagesOf('ceo')
    expect([ceo.homes.map((x) => x.persona), ceo.borrowed]).toEqual([['ceo'], undefined])
    for (const id of ['student-middle', 'nope', 'S-AAAAAA', '../s-aaaaaa']) expect([id, await pagesOf(encodeURIComponent(id))].slice(0, 2)).toMatchObject([id, { pages: [], homes: [] }])
  })
})
