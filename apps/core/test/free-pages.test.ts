// 자유 페이지의 파일을 읽는 길 (이슈 #240 단위 1 · 2의 서버 쪽, docs/security/security-free-pages.md FP1 ~ FP9). 화면은 free-pages-screen.test.ts
// 사용자의 실제 폴더는 보지 않는다 — 모두 시험마다 새로 만든 임시 폴더이고, 변수를 주지 않는 시험은 개발 사이트이거나 집 폴더가 임시 폴더다. 이름은 지어낸 것
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { FREE_PAGE_READ_REASON, isFreePageRoute, isFreePagesRoute, myFreePagesDir, NO_FREE_PAGE } from '../../core-api/src/free-pages'
import part from '../../core-api/src/parts/free-pages'
import { SITES } from '../../core-api/src/site'
import { loadPages } from '../../../packages/db/src/data'
import type { Db } from '../../../packages/db/src/client'
import { freePageCards, freePagesDirOf, openFreePage, readFreePages } from '../../../packages/db/src/free-page-file'
import { bindContext, bindProblems } from '../../../packages/db/src/home-bind'
import { isMemoPersona, parseMemoPut } from '../../../packages/db/src/memo-rules'
import { USER_FOLDER } from '../../../packages/db/src/user-folder'
import { checkFreePage, FREE_PAGE_KEYS, FREE_PAGE_LIMITS, freePageBoard } from '../../../schemas/free-page-schema'
import { FREE_PAGE_ID, isFreePageId, isPersonaId } from '../../../schemas/my-persona-schema'
import type { HomeSection } from '../../../schemas/page-schema'
import { has } from './assembly/parts-out'
import { checkSituation, looksLikeSituation } from '../../../schemas/situation-schema'

// 폴더와 파일을 여는 호출을 센다. 하는 일은 그대로다
const opened = vi.hoisted(() => [] as string[])
vi.mock('node:fs', async (load) => {
  const real = await load<typeof import('node:fs')>()
  const counted = <F extends (...a: never[]) => unknown>(f: F) => ((...a: Parameters<F>) => (opened.push(String(a[0])), f(...a))) as F
  return { ...real, readdirSync: counted(real.readdirSync), openSync: counted(real.openSync) }
})

const ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'free-pages-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
afterEach(() => void vi.unstubAllEnvs())
let n = 0
const fresh = () => {
  const d = join(TMP, String(n++))
  mkdirSync(d)
  return d
}
const [A, B, C] = ['b-aaaaaaaa', 'b-bbbbbbbb', 'b-cccccccc']
const DELETED = '2026-12-02T03:04:05Z'
const put = (dir: string, id: string, over: object | string = {}) => writeFileSync(join(dir, `${id}.json`), typeof over === 'string' ? over : JSON.stringify({ id, owner: 'ceo', label: '지어낸 페이지', order: 1, ...over }))
const putCards = (dir: string, id: string, owner: string, cards: object[]) => {
  mkdirSync(join(dir, id), { recursive: true })
  writeFileSync(join(dir, id, `${owner}.json`), JSON.stringify({ persona: owner, cards }))
}
const card = (id: string, source: object, over: object = {}) => ({ id, title: `카드 ${id}`, source, ...over })
const LINKS = { kind: 'table', table: 'portal.links', row: { text: 'label' } }
const HEADING = { kind: 'heading' }

const { pages, homes } = loadPages()
// DB에 닿으면 던진다
const untouchable = new Proxy({}, {
  get() {
    throw new Error('DB에 닿으면 안 된다')
  },
}) as unknown as Db
const SCREEN = { 'sec-fetch-site': 'same-origin' }
function apiOf(id: 'author' | 'team', dir: string | undefined, livePersona?: (x: unknown) => boolean) {
  if (id === 'author' && dir === undefined) throw new Error('쓰는 사이트의 시험에는 폴더를 꼭 준다 — 사용자의 진짜 폴더를 읽게 된다')
  vi.stubEnv('MADELEINE_FREE_PAGES_DIR', dir)
  const own = part.open(untouchable, { id, pressed: () => null, livePersona })
  const app = new Hono().basePath('/api')
  own.mount({
    post: () => undefined, // 쓰는 길은 free-pages-write.test.ts
    get: (p: string, body: never) => {
      const door = own.routes[`GET ${p}` as keyof typeof own.routes] as { deny: (a: object) => string | null }
      app.get(p, async (c, next) => {
        const why = door.deny({ method: 'GET', secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') })
        return why ? c.json({ detail: why }, 403) : next()
      })
      app.get(p, body)
    },
  } as never)
  return async (path = '', headers: Record<string, string> = SCREEN) => {
    const res = await app.request(`/api/free-pages${path}`, { headers })
    const text = await res.text()
    return { status: res.status, cache: res.headers.get('cache-control'), text, body: JSON.parse(text) }
  }
}
const EMPTY = { pages: [], problems: [] }

describe('문과 자리 (FP1)', () => {
  it('이 화면에서 연 것만 — 머리 없음 · none · same-site · cross-site는 403. 길의 꼴은 정확히', async () => {
    const dir = fresh()
    put(dir, A)
    for (const id of ['author', 'team'] as const) {
      const ask = apiOf(id, dir)
      for (const path of ['', '?deleted=1', `/${A}?owner=ceo`]) {
        for (const headers of [{}, { 'sec-fetch-site': 'none' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site', origin: 'http://other.test' }] as Record<string, string>[]) {
          const r = await ask(path, headers)
          expect([r.status, r.body]).toEqual([403, { detail: FREE_PAGE_READ_REASON }])
        }
      }
      const r = await ask()
      expect([r.status, r.cache, r.body]).toEqual([200, 'no-store', { pages: [{ id: A, owner: 'ceo', label: '지어낸 페이지', order: 1, seen: expect.stringMatching(/^[0-9a-f]{64}$/) }], problems: [] }])
    }
    expect([part.screenOnly, part.noStore, part.prefixes, part.env]).toEqual([true, true, ['/free-pages'], ['FREE_PAGES_DIR']])
    const { routes } = part.open(untouchable, { id: 'team', pressed: () => null })
    expect(Object.entries(routes).filter(([k]) => k.startsWith('GET')).map(([k, d]) => [k, d.kind, 'team' in d && d.team])).toEqual([['GET /free-pages', 'opened', 'always'], ['GET /free-pages/:id', 'opened', 'always']])
    expect([isFreePagesRoute('GET', '/api/free-pages'), isFreePageRoute('GET', `/api/free-pages/${A}`)]).toEqual([true, true])
    for (const [m, p] of [['POST', ''], ['HEAD', ''], ['GET', '/'], ['GET', '/ceo'], ['GET', '/b-7f3k2a'], ['GET', `/${A}/`], ['GET', `/${A}/cards`], ['POST', `/${A}`]]) expect([m, p, isFreePagesRoute(m, `/api/free-pages${p}`) || isFreePageRoute(m, `/api/free-pages${p}`)]).toEqual([m, p, false])
  })
  it('개발 사이트: 변수 없음 · 자료 폴더 · 그리로 가는 고리 · 저장소 안 → 빈 목록이고 여는 호출 0', async () => {
    const home = fresh()
    const mine = join(home, USER_FOLDER, 'free-pages')
    mkdirSync(mine, { recursive: true })
    put(mine, A)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    const links = fresh()
    symlinkSync(mine, join(links, 'dir'))
    for (const dir of [undefined, mine, join(home, USER_FOLDER), join(links, 'dir'), ROOT, join(ROOT, 'schemas')]) {
      const ask = apiOf('team', dir)
      opened.length = 0
      const [list, one] = [await ask(), await ask(`/${A}?owner=ceo`)]
      expect([dir, list.status, list.body, one.status, opened]).toEqual([dir, 200, EMPTY, 404, []])
    }
    const r = await apiOf('author', mine)() // 세는 것이 실제로 세는지
    expect([r.body.pages.length, opened]).toEqual([1, [mine, join(mine, `${A}.json`)]])
  })
  it('견주기는 요청마다 다시 — 켠 뒤에 자료 폴더로 가는 고리로 바뀌면 그때부터 빈 목록', async () => {
    const home = fresh()
    mkdirSync(join(home, USER_FOLDER, 'free-pages'), { recursive: true })
    put(join(home, USER_FOLDER, 'free-pages'), B)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    const top = fresh()
    mkdirSync(join(top, 'x/free-pages'), { recursive: true })
    put(join(top, 'x/free-pages'), A)
    const ask = apiOf('team', join(top, 'x/free-pages'))
    expect((await ask()).body.pages.length).toBe(1)
    rmSync(join(top, 'x'), { recursive: true })
    symlinkSync(join(home, USER_FOLDER), join(top, 'x'))
    opened.length = 0
    expect([(await ask()).body, opened]).toEqual([EMPTY, []])
  })
  it('쓰는 사이트는 정해진 자리나 적은 자리. 상대 경로 · 빈 값이면 켤 때 멈춘다. 다른 폴더의 변수에서 짐작하지 않는다', () => {
    const [home, other] = [fresh(), fresh()]
    for (const k of ['HOME', 'SITUATIONS', 'PERSONAS']) vi.stubEnv(`MADELEINE_${k}_DIR`, other)
    expect([myFreePagesDir(SITES.author, undefined, home), myFreePagesDir(SITES.author, other, home), myFreePagesDir(SITES.team, undefined, home)]).toEqual([join(home, USER_FOLDER, 'free-pages'), other, null])
    for (const bad of ['', 'free-pages', './x']) {
      expect(() => freePagesDirOf(bad, '/mock')).toThrow('절대 경로')
      for (const id of ['author', 'team'] as const) expect(() => apiOf(id, bad)).toThrow('MADELEINE_FREE_PAGES_DIR')
    }
  })
})

describe('id의 꼴과 아는 칸 (FP2)', () => {
  const check = (over: object | string) => checkFreePage(typeof over === 'string' ? JSON.parse(over) : { id: A, owner: 'ceo', label: '지어낸 페이지', order: 1, ...over }, A)
  it('b- + 여덟 자만. 페르소나도 상황도 아니다', () => {
    for (const id of [A, 'b-7f3k2a9c', 'b-00000000']) expect([id, isFreePageId(id), isPersonaId(id), looksLikeSituation(id)]).toEqual([id, true, false, false])
    for (const id of ['b-7f3k2a', 'B-7F3K2A9C', 'b-7f3k2a9cd', 'b-7f3k2a9c\n', 'p-7f3k2a9c', 'x-b-7f3k2a9c', 'ceo', '', null, 7, [A]]) expect([id, isFreePageId(id)]).toEqual([id, false])
    const dir = fresh()
    for (const id of ['b-7f3k2a', 'B-7F3K2A9C', 'b-7f3k2a9cd', 'ceo']) put(dir, id)
    expect(readFreePages(dir)).toEqual({ pages: [], wrong: 4, problems: ['이름이 틀린 파일 4개는 읽지 않았다 — 파일 이름은 b- + 소문자나 숫자 여덟 자.json'] })
    expect([check({ id: B }), check({ id: 'b-7f3k2a9c\n' })]).toEqual([['id가 파일 이름과 다르다'], ['id: b- + 소문자나 숫자 여덟 자여야 한다']])
  })
  it('owner는 꼴로만 — 상황 · 페이지 · 없는 이름은 틀리고, 지운 만든 페르소나의 id도 맞다. 페르소나 폴더를 열지 않는다', () => {
    opened.length = 0
    for (const owner of ['ceo', 'writer', 'student-middle', 'p-7f3k2a9c']) expect([owner, check({ owner })]).toEqual([owner, []])
    for (const owner of ['s-7f3k2a', B, 'nobody', '__proto__', '', undefined, null, ['ceo']]) expect([owner, check({ owner })]).toEqual([owner, ['owner: 페르소나의 id여야 한다']])
    expect(opened).toEqual([])
  })
  it('order는 유한한 수. 같은 값이면 id 차례', () => {
    for (const order of [0, -3, 1.5]) expect(check({ order })).toEqual([])
    for (const over of [{ order: '1' }, { order: null }, { order: undefined }, `{"id":"${A}","owner":"ceo","label":"지어낸 페이지","order":1e999}`]) expect([over, check(over)]).toEqual([over, ['order: 수여야 한다']])
    const dir = fresh()
    put(dir, A, { order: 2 })
    put(dir, C, { order: 1 })
    put(dir, B, { order: 1 })
    expect(readFreePages(dir).pages.map((p) => p.id)).toEqual([B, C, A])
  })
  it('모르는 칸 · 이름의 한도 · 없는 때 → 틀림. 칸의 이름은 되풀이하지 않는다', () => {
    for (const key of ['badge', 'color', 'cards', 'app', 'note', 'persona']) expect(check({ [key]: 'x' })).toEqual([`모르는 칸 1개 — 쓸 수 있는 것: ${FREE_PAGE_KEYS.join(' · ')}`])
    expect([check({ label: '가'.repeat(40) }), check({ deleted: DELETED }), check({ $schema: '../x.json' })]).toEqual([[], [], []])
    for (const over of [{ label: '가'.repeat(41) }, { label: '지\u202e음' }, { label: ' ' }, { label: undefined }, { deleted: true }, { deleted: '2026-02-30T00:00:00Z' }, { $schema: 1 }]) expect([over, check(over).length]).toEqual([over, 1])
    for (const raw of ['[]', 'null', '"x"']) expect(check(raw)).toEqual(['{ }로 감싼 글이어야 한다'])
  })
  it('설명 파일(free-page.schema.json)이 코드와 같다', () => {
    const doc = JSON.parse(readFileSync(join(ROOT, 'schemas/free-page.schema.json'), 'utf8'))
    expect([Object.keys(doc.properties), doc.properties.id.pattern, doc.additionalProperties, doc.required]).toEqual([[...FREE_PAGE_KEYS], FREE_PAGE_ID.source, false, ['id', 'owner', 'label', 'order']])
  })
})

describe('읽는 양과 이름 (FP3)', () => {
  it('고리 · 관(FIFO) · 폴더 · 16KB + 1 · UTF-8 아님 · 깨진 JSON을 섞어도 맞는 것은 나온다', () => {
    const dir = fresh()
    const sized = (id: string, size: number) => JSON.stringify({ id, owner: 'ceo', label: 'mock', order: 0 }).padEnd(size)
    put(dir, A)
    put(dir, B, sized(B, FREE_PAGE_LIMITS.bytes))
    put(dir, C, sized(C, FREE_PAGE_LIMITS.bytes + 1))
    const away = fresh()
    put(away, 'b-dddddddd')
    symlinkSync(join(away, 'b-dddddddd.json'), join(dir, 'b-dddddddd.json'))
    execFileSync('mkfifo', [join(dir, 'b-eeeeeeee.json')])
    mkdirSync(join(dir, 'b-ffffffff.json'))
    writeFileSync(join(dir, 'b-gggggggg.json'), Buffer.from([0x7b, 0xff, 0x7d]))
    put(dir, 'b-hhhhhhhh', '{ "id": ')
    mkdirSync(join(dir, A)) // 카드 폴더는 정의가 아니다
    const r = readFreePages(dir)
    expect([r.pages.map((p) => p.id), r.wrong]).toEqual([[B, A], 6])
    expect(r.problems).toEqual([
      `${C}.json: 너무 크다 — 16KB까지`,
      'b-dddddddd.json: 연결 파일(심볼릭 링크)은 읽지 않는다 — 보통 파일로 둔다',
      'b-eeeeeeee.json: 보통 파일이 아니다',
      'b-ffffffff.json: 보통 파일이 아니다',
      'b-gggggggg.json: UTF-8 글이 아니다',
      expect.stringMatching(/^b-hhhhhhhh\.json: JSON이 아니다/),
    ])
  })
  it('치운 것까지 300개. 301번째는 열지 않는다', () => {
    const dir = fresh()
    const ids = Array.from({ length: 301 }, (_, i) => `b-${String(i).padStart(8, '0')}`)
    for (const id of ids) put(dir, id, { deleted: DELETED })
    opened.length = 0
    const r = readFreePages(dir)
    expect([r.pages.length, r.wrong, r.problems, opened.length, opened.some((p) => p.includes(ids[300]))]).toEqual([300, 0, ['페이지 파일 301개는 너무 많다 — 300개까지 — 이름 차례로 앞의 것만 읽었다'], 301, false])
  })
  it('폴더가 고리면 읽지 않는다. 없으면 빈 목록이고 만들지 않는다', () => {
    const top = fresh()
    mkdirSync(join(top, 'real'))
    put(join(top, 'real'), A)
    symlinkSync(join(top, 'real'), join(top, 'link'))
    opened.length = 0
    expect(readFreePages(join(top, 'link'))).toEqual({ pages: [], wrong: 0, problems: ['페이지 폴더가 연결(심볼릭 링크)이다 — 읽지 않는다'] })
    expect([openFreePage(join(top, 'link'), A), readFreePages(join(top, 'none')), existsSync(join(top, 'none')), opened]).toEqual([null, { ...EMPTY, wrong: 0 }, false, []])
  })
  it('치운 것은 ?deleted=1에만. 다른 물음은 400', async () => {
    const dir = fresh()
    put(dir, A)
    put(dir, B, { label: '치운 것', deleted: DELETED })
    const ask = apiOf('author', dir)
    const now = await ask()
    expect([now.body.pages.map((p: { id: string }) => p.id), now.text.includes('치운 것')]).toEqual([[A], false])
    expect((await ask('?deleted=1')).body).toEqual({ pages: [{ id: B, owner: 'ceo', label: '치운 것', order: 1, deleted: DELETED, seen: expect.any(String) }], problems: [] })
    for (const q of ['?deleted=0', '?deleted', '?deleted=1&deleted=1', '?x=1']) expect([q, (await ask(q)).status]).toEqual([q, 400])
  })
  it('파일 이름 · 이름 · 모르는 칸 · 틀린 주인의 글이 까닭과 터미널에 없다. 폴더 경로도', async () => {
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    const written = [process.stdout, process.stderr].map((s) => vi.spyOn(s, 'write'))
    const dir = fresh()
    const MARK = '표식'
    put(dir, `${MARK}가`)
    put(dir, A, { label: `${MARK}다`.repeat(20), owner: `${MARK}라`, order: `${MARK}마`, deleted: `${MARK}바`, $schema: [`${MARK}사`], [`${MARK}아`]: `${MARK}자` })
    put(dir, B, `{ "label": "${MARK}타", `)
    const r = await apiOf('author', dir)()
    expect([r.status, r.body.pages, r.body.problems.length, r.text.includes(MARK), r.text.includes(TMP)]).toEqual([200, [], 3, false, false])
    expect([...said, ...written].map((s) => s.mock.calls.length)).toEqual([0, 0, 0, 0, 0, 0])
    ;[...said, ...written].forEach((s) => s.mockRestore())
  })
  it('읽다가 오류가 나면 고정 글이다', async () => {
    const ask = apiOf('author', fresh())
    vi.stubEnv('MADELEINE_FREE_PAGES_DIR', 'mark-relative') // 켠 뒤에 자리가 틀려짐
    for (const path of ['', `/${A}?owner=ceo`]) {
      const r = await ask(path)
      expect([r.status, r.cache, r.body]).toEqual([500, 'no-store', { detail: '페이지를 읽지 못했다' }])
    }
  })
})

describe('pnpm schema:check와 시험의 명령 (FP4)', () => {
  // 집 폴더를 임시 폴더로 바꾸고, 진짜 폴더 넷에 닿는 호출을 세는 글을 먼저 싣는다
  const home = fresh()
  const FOLDERS = ['home', 'situations', 'personas', 'free-pages']
  for (const f of FOLDERS) mkdirSync(join(home, USER_FOLDER, f), { recursive: true })
  put(join(home, USER_FOLDER, 'free-pages'), A, { label: '표식이름' })
  const spy = join(home, 'spy.mjs')
  writeFileSync(
    spy,
    `import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const hit = Object.fromEntries(${JSON.stringify(FOLDERS)}.map((f) => [f, 0]))
for (const k of ['readdirSync', 'openSync', 'readFileSync', 'lstatSync']) {
  const real = fs[k]
  fs[k] = (...a) => {
    for (const f of Object.keys(hit)) if (String(a[0]).startsWith(${JSON.stringify(join(home, USER_FOLDER))} + '/' + f)) hit[f]++
    return real(...a)
  }
}
syncBuiltinESMExports()
process.on('exit', () => fs.writeSync(2, 'OPENED ' + JSON.stringify(hit) + '\\n'))
`,
  )
  const go = (env: Record<string, string>, ...args: string[]) => {
    const r = spawnSync(process.execPath, ['--import', spy, join(ROOT, 'packages/db/scripts/schema-check.ts'), ...args], { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ...env }, encoding: 'utf8' })
    const out = r.stdout + r.stderr
    return { code: r.status, out, opened: JSON.parse(/^OPENED (.*)$/m.exec(out)![1]) as Record<string, number> }
  }
  const VARS = ['HOME', 'SITUATIONS', 'PERSONAS', 'FREE_PAGES'].map((k) => `MADELEINE_${k}_DIR`)
  const NONE = { home: 0, situations: 0, personas: 0, 'free-pages': 0 }
  it('폴더를 하나만 주면 나머지 진짜 폴더를 여는 호출이 0이다 — Claude Code 세션이든 아니든', () => {
    for (const v of VARS)
      for (const cc of [{ CLAUDECODE: '1' }, {}] as Record<string, string>[]) {
        const r = go({ ...cc, [v]: fresh() })
        const stops = 'CLAUDECODE' in cc && v !== VARS[0] // 홈 폴더를 안 적은 Claude Code 세션은 아무것도 읽기 전에 멈춘다
        expect([v, cc, r.code, r.opened, r.out.includes('표식이름'), r.out.includes('페이지 파일은 읽지 않았다')]).toEqual([v, cc, stops ? 2 : 0, NONE, false, !stops && v !== VARS[3]])
        if (stops) for (const name of VARS) expect(r.out).toContain(`${name}=<임시 폴더의 절대 경로>`)
      }
  }, 90_000)
  it('진짜 폴더는 --my-home이거나 사람이 아무것도 안 주고 친 때만. 이름은 출력에 없다', () => {
    for (const [env, args] of [[{ CLAUDECODE: '1' }, ['--my-home']], [{}, []]] as [Record<string, string>, string[]][]) {
      const r = go(env, ...args)
      expect([r.code, r.opened['free-pages'] > 0, r.out.includes('페이지 파일: 맞음 1 · 치움 0 · 틀림 0'), r.out.includes('표식이름')]).toEqual([0, true, true, false])
    }
  }, 60_000)
  it('정의는 수만, 카드는 까닭까지 말한다. 틀린 것이 있으면 끝 코드 1', () => {
    const dir = fresh()
    put(dir, A, { label: '표식이름' })
    put(dir, B, { label: '표식이름', deleted: DELETED })
    putCards(dir, A, 'ceo', [card('links', LINKS)])
    const env = { CLAUDECODE: '1', MADELEINE_HOME_DIR: fresh(), MADELEINE_FREE_PAGES_DIR: dir }
    const ok = go(env)
    expect([ok.code, ok.out.includes('페이지 파일: 맞음 1 · 치움 1 · 틀림 0'), ok.out.includes(`${A}/ceo.json  카드 1`), ok.out.includes('표식')]).toEqual([0, true, true, false])
    putCards(dir, A, 'ceo', [card('mine', { kind: 'file', table: 'services' })])
    put(dir, C, { 표식칸: 1 })
    const bad = go(env)
    expect([bad.code, bad.out.includes('✗ 페이지 파일: 맞음 1 · 치움 1 · 틀림 1'), bad.out.includes(`✗ 페이지 카드 ${A}/ceo.json: 카드 "mine"`), /표식|b-cccccccc/.test(bad.out)]).toEqual([1, true, true, false])
  }, 60_000)
  it.runIf(existsSync(join(ROOT, 'scripts/without.mjs')))('시험을 돌리는 스크립트 둘이 새 변수를 임시 폴더로 준다', () => {
    const text = (f: string) => readFileSync(join(ROOT, 'scripts', f), 'utf8')
    expect(text('without.mjs')).toMatch(/const freePages = join\(copy, [^)]+\)[\s\S]*MADELEINE_FREE_PAGES_DIR: freePages,/)
    expect(text('guard-check.mjs')).toMatch(/const env = \{[^}]*MADELEINE_FREE_PAGES_DIR: join\(home, 'free-pages'\)/)
  })
})

describe('카드의 자리 (FP5)', () => {
  it('페이지의 폴더에서 주인의 이름으로 읽는다. 폴더가 없으면 빈 페이지', () => {
    const dir = fresh()
    putCards(dir, A, 'ceo', [card('one', HEADING)])
    putCards(dir, A, 'writer', [card('two', HEADING)])
    const ids = (id: string, owner: string) => freePageCards(dir, { id, owner }, pages).home.sections.map((s) => s.id)
    expect([ids(A, 'ceo'), ids(A, 'writer'), ids(A, 'parent'), ids(B, 'ceo'), existsSync(join(dir, B))]).toEqual([['one'], ['two'], [], [], false])
  })
  it('폴더나 확인 사본의 폴더가 고리면 카드 0장과 까닭이고, 가리킨 것을 연 수 0', () => {
    const real = fresh()
    writeFileSync(join(real, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [card('real', HEADING)] }))
    const dir = fresh()
    symlinkSync(real, join(dir, A))
    putCards(dir, B, 'ceo', [card('one', HEADING)])
    symlinkSync(real, join(dir, B, '.confirmed'))
    writeFileSync(join(dir, C), '')
    for (const id of [A, B, C]) {
      opened.length = 0
      const { home } = freePageCards(dir, { id, owner: 'ceo' }, pages)
      expect([id, home.sections, home.problems, opened]).toEqual([id, [], [expect.stringContaining('카드 폴더가 보통 폴더가 아니다')], []])
    }
  })
})

describe('주인으로 읽는다 (FP6)', () => {
  it('답의 판은 주인의 것이고, 빌리는 화면과 갈 화면도 주인의 홈과 같다', async () => {
    const dir = fresh()
    put(dir, A, { owner: 'writer', label: '표식이름' })
    putCards(dir, A, 'writer', [card('links', LINKS), card('count', { kind: 'table', table: 'portal.links', show: 'count' })])
    const r = await apiOf('author', dir)(`/${A}?owner=writer`)
    expect([r.status, r.cache, r.body.home.persona, r.body.home.sections.map((s: HomeSection) => [s.id, s.activity])]).toEqual([200, 'no-store', 'writer', [['links', '/links'], ['count', '/links']]])
    expect([r.body.borrowed.map((p: { persona: string; route: string }) => [p.persona, p.route]), r.body.pages.every((p: { persona: string }) => p.persona === 'writer')]).toEqual([[['writer', '/links'], ['writer', '/keywords']], true])
  })
  it('부모의 자료는 CEO의 페이지에서 읽지 못한다', () => {
    const dir = fresh()
    putCards(dir, A, 'ceo', [card('meals', { kind: 'table', table: 'parent.meals', show: 'count' })])
    expect(freePageCards(dir, { id: A, owner: 'ceo' }, pages).problems).toEqual([expect.stringContaining('이을 수 있는 자료가 아니다')])
  })
})

describe('CEO 홈에만 두는 카드 (FP7)', () => {
  const FILES = homes.find((h) => h.persona === 'ceo')!.sections.filter((s) => bindProblems(s, bindContext('ceo', pages)).length)
  it.runIf(has('issue-turns', 'services'))('CEO 홈의 제 자료 카드는 페이지에 놓으면 모두 까닭이고 그리지 않는다. CEO 홈에서는 그대로다', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(3)
    const dir = fresh()
    putCards(dir, A, 'ceo', FILES)
    const my = freePageCards(dir, { id: A, owner: 'ceo' }, pages)
    expect(my.home.sections.map((s) => [s.id, s.source.table, s.problems?.length])).toEqual(FILES.map((s) => [s.id, undefined, 1]))
    expect(my.problems.every((m) => m.includes('ceo 페르소나의 홈에서만 쓴다'))).toBe(true)
    for (const s of FILES) expect(bindProblems(s, bindContext('ceo', pages, [], 'ceo.home'))).toEqual([])
  })
  it('판을 안 준 문맥 · 페이지의 판은 홈이 아니다', () => {
    expect([bindContext('ceo', pages).home, bindContext('ceo', pages, [], freePageBoard({ id: A, owner: 'ceo' }).id).home, bindContext('ceo', pages, [], 'writer.home').home, bindContext('ceo', pages, [], 'ceo.home').home]).toEqual([false, false, false, true])
    expect(homes.map((h) => h.id)).toEqual(homes.map((h) => `${h.persona}.home`))
  })
})

describe('제 길로 준다 (FP8)', () => {
  it('없는 id · 치운 것 · 틀린 정의 · 다른 페르소나의 주소 · 주인을 안 적음 · 지금 없는 주인은 같은 404이고 카드를 읽지 않는다', async () => {
    const dir = fresh()
    put(dir, A)
    put(dir, B, { deleted: DELETED })
    put(dir, C, { order: 'x' })
    put(dir, 'b-dddddddd', { owner: 'p-7f3k2a9c' })
    for (const id of [A, B, C]) putCards(dir, id, 'ceo', [card('one', HEADING)])
    const ask = apiOf('author', dir)
    for (const path of ['/b-zzzzzzzz?owner=ceo', `/${B}?owner=ceo`, `/${C}?owner=ceo`, `/${A}?owner=writer`, `/${A}`, '/b-dddddddd?owner=p-7f3k2a9c']) {
      opened.length = 0
      const r = await ask(path)
      expect([path, r.status, r.body, opened.some((p) => p.endsWith('/ceo.json'))]).toEqual([path, 404, { detail: NO_FREE_PAGE }, false])
    }
    expect((await apiOf('author', dir, () => true)('/b-dddddddd?owner=p-7f3k2a9c')).status).toBe(200)
  })
  it('답에 페이지의 이름이 없다', async () => {
    const dir = fresh()
    put(dir, A, { label: '표식이름' })
    putCards(dir, A, 'ceo', [card('one', HEADING), { id: 'two', 표식: 1 }])
    const [list, one] = [await apiOf('author', dir)(), await apiOf('author', dir)(`/${A}?owner=ceo`)]
    expect([list.text.includes('표식이름'), one.status, one.text.includes('표식이름'), one.text.includes(TMP)]).toEqual([true, 200, false, false])
  })
})

describe('페이지 id는 페르소나 자리에 들어가지 않는다 (FP9)', () => {
  it('메모의 저장이 거절하고, 상황의 draws에도 못 들어간다', () => {
    const memo = (persona: string) => parseMemoPut({ persona, text: '지어낸 글', createdAt: DELETED, updatedAt: DELETED, base: null }, new Date())
    expect([isMemoPersona('b-7f3k2a9c'), memo('b-7f3k2a9c').ok, memo('ceo').ok, memo('p-7f3k2a9c').ok]).toEqual([false, false, true, true])
    const situation = { id: 's-aaaaaa', kind: 'situation', label: '지어낸 상황', draws: ['b-7f3k2a9c'] }
    expect(checkSituation(situation, 's-aaaaaa', { apps: ['cns'], personas: ['ceo'], made: isPersonaId }).length).toBeGreaterThan(0)
  })
})
