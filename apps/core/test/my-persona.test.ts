// 만든 페르소나의 파일을 읽는 길 (이슈 #21 걸음 1, docs/security/security-persona-create.md PC1 ~ PC7).
// 사용자의 실제 폴더는 보지 않는다 — 모두 시험마다 새로 만든 임시 폴더이고, 변수를 주지 않는 시험은 개발 사이트이거나 집 폴더가 임시 폴더다. 이름은 지어낸 것
// 문의 표(PC1)와 "이름은 한 길의 답에만"(PC5)의 나머지는 assembly-api.test.ts · 자료 폴더의 막이는 rename-guards.test.ts
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import part from '../../core-api/src/parts/personas'
import { isPersonasRoute, myPersonasDir, PERSONA_READ_REASON } from '../../core-api/src/personas'
import { SITES } from '../../core-api/src/site'
import { checkMyPersona, isAppPersona, isMyPersonaId, isPersonaId, MY_PERSONA_COLORS, MY_PERSONA_ID, MY_PERSONA_KEYS } from '../../../schemas/my-persona-schema'
import { PERSONA_IDS } from '../../../schemas/persona-schema'
import { isSituationId, looksLikeSituation } from '../../../schemas/situation-schema'
import type { Db } from '../../../packages/db/src/client'
import { isMemoPersona } from '../../../packages/db/src/memo-rules'
import { isLivePersona, personasDirOf, readPersonas } from '../../../packages/db/src/persona-file'
import { USER_FOLDER } from '../../../packages/db/src/user-folder'

// 폴더를 여는 호출을 센다. 하는 일은 그대로다
const opened = vi.hoisted(() => [] as string[])
vi.mock('node:fs', async (load) => {
  const real = await load<typeof import('node:fs')>()
  const counted = <F extends (...a: never[]) => unknown>(f: F) => ((...a: Parameters<F>) => (opened.push(String(a[0])), f(...a))) as F
  return { ...real, readdirSync: counted(real.readdirSync), openSync: counted(real.openSync) }
})

const ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'my-persona-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
afterEach(() => void vi.unstubAllEnvs())
let n = 0
const fresh = () => {
  const d = join(TMP, String(n++))
  mkdirSync(d)
  return d
}
const A = 'p-aaaaaaaa'
const put = (dir: string, id: string, over: object | string = {}) => writeFileSync(join(dir, `${id}.json`), typeof over === 'string' ? over : JSON.stringify({ id, label: '정원사', ...over }))
const DELETED = '2026-12-02T03:04:05Z'

// DB에 닿으면 던진다
const untouchable = new Proxy({}, {
  get() {
    throw new Error('DB에 닿으면 안 된다')
  },
}) as unknown as Db
const SCREEN = { 'sec-fetch-site': 'same-origin' }
function apiOf(id: 'author' | 'team', dir: string | undefined) {
  if (id === 'author' && dir === undefined) throw new Error('쓰는 사이트의 시험에는 폴더를 꼭 준다 — 사용자의 진짜 폴더를 읽게 된다')
  vi.stubEnv('MADELEINE_PERSONAS_DIR', dir)
  const own = part.open(untouchable, { id, pressed: () => null })
  const app = new Hono().basePath('/api')
  const door = own.routes['GET /personas']
  app.get('/personas', async (c, next) => {
    const why = 'deny' in door ? door.deny({ method: 'GET', secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') }) : '문 없음'
    return why ? c.json({ detail: why }, 403) : next()
  })
  own.mount({ get: (p: string, b: never) => app.get(p, b), post: () => undefined } as never) // 여기서 보는 것은 읽는 길. 쓰는 길은 my-persona-write.test.ts
  return async (query = '', headers: Record<string, string> = SCREEN) => {
    const res = await app.request(`/api/personas${query}`, { headers })
    const text = await res.text()
    return { status: res.status, cache: res.headers.get('cache-control'), text, body: JSON.parse(text) }
  }
}
const SEEN = expect.stringMatching(/^[0-9a-f]{64}$/) // 파일의 지문
const EMPTY = { personas: [], problems: [] }

describe('문과 자리 (PC1)', () => {
  it('이 화면에서 연 것만 — 머리 없음 · none · same-site · cross-site는 403. 길의 꼴은 정확히', async () => {
    const dir = fresh()
    put(dir, A)
    for (const id of ['author', 'team'] as const) {
      const ask = apiOf(id, dir)
      for (const headers of [{}, { 'sec-fetch-site': 'none' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site', origin: 'http://other.test' }] as Record<string, string>[]) {
        const r = await ask('', headers)
        expect([r.status, r.body]).toEqual([403, { detail: PERSONA_READ_REASON }])
      }
      const r = await ask()
      expect([r.status, r.cache, r.body]).toEqual([200, 'no-store', { personas: [{ id: A, label: '정원사', badge: '정', seen: SEEN }], problems: [] }])
    }
    expect([part.screenOnly, part.noStore, part.prefixes, part.env]).toEqual([true, true, ['/personas'], ['PERSONAS_DIR']])
    expect(part.open(untouchable, { id: 'team', pressed: () => null }).routes).toMatchObject({ 'GET /personas': { kind: 'opened', team: 'always' } })
    expect(isPersonasRoute('GET', '/api/personas')).toBe(true)
    for (const [m, p] of [['POST', ''], ['HEAD', ''], ['GET', '/'], ['GET', `/${A}`], ['DELETE', '']]) expect([m, p, isPersonasRoute(m, `/api/personas${p}`)]).toEqual([m, p, false])
  })
  it('개발 사이트: 변수 없음 · 자료 폴더 · 그리로 가는 고리 · 저장소 안 → 빈 목록이고 폴더를 여는 호출 0', async () => {
    const home = fresh()
    const mine = join(home, USER_FOLDER, 'personas')
    mkdirSync(mine, { recursive: true })
    put(mine, A)
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    const links = fresh()
    symlinkSync(mine, join(links, 'dir'))
    for (const dir of [undefined, mine, join(home, USER_FOLDER), join(links, 'dir'), ROOT, join(ROOT, 'schemas')]) {
      const ask = apiOf('team', dir)
      opened.length = 0
      const r = await ask()
      expect([dir, r.status, r.body, opened]).toEqual([dir, 200, EMPTY, []])
    }
    // 세는 것이 실제로 세는지: 같은 폴더를 쓰는 사이트로 열면 폴더 하나와 파일 하나
    const r = await apiOf('author', mine)()
    expect([r.body.personas.length, opened]).toEqual([1, [mine, join(mine, `${A}.json`)]])
  })
  it('견주기는 요청마다 다시 — 켠 뒤에 자료 폴더로 가는 고리로 바뀌면 그때부터 빈 목록', async () => {
    const home = fresh()
    const mine = join(home, USER_FOLDER, 'personas')
    mkdirSync(mine, { recursive: true })
    put(mine, 'p-bbbbbbbb')
    vi.stubEnv('HOME', home)
    vi.stubEnv('USERPROFILE', home)
    const top = fresh()
    mkdirSync(join(top, 'x/personas'), { recursive: true })
    put(join(top, 'x/personas'), A)
    const ask = apiOf('team', join(top, 'x/personas'))
    expect((await ask()).body.personas.map((p: { id: string }) => p.id)).toEqual([A])
    rmSync(join(top, 'x'), { recursive: true })
    symlinkSync(join(home, USER_FOLDER), join(top, 'x'))
    opened.length = 0
    expect([(await ask()).body, opened]).toEqual([EMPTY, []])
  })
  it('쓰는 사이트는 정해진 자리나 적은 자리. 상대 경로 · 빈 값이면 켤 때 멈춘다. 홈 폴더의 변수에서 짐작하지 않는다', () => {
    const [home, other] = [fresh(), fresh()]
    vi.stubEnv('MADELEINE_HOME_DIR', other)
    expect([myPersonasDir(SITES.author, undefined, home), myPersonasDir(SITES.author, other, home), myPersonasDir(SITES.team, undefined, home)]).toEqual([join(home, USER_FOLDER, 'personas'), other, null])
    for (const bad of ['', 'personas', './x']) {
      expect(() => personasDirOf(bad, '/mock')).toThrow('절대 경로')
      for (const id of ['author', 'team'] as const) expect(() => apiOf(id, bad)).toThrow('MADELEINE_PERSONAS_DIR')
    }
  })
})

describe('읽는 양에 끝이 있다 (PC2)', () => {
  it('고리 · 관(FIFO) · 폴더 · 16KB + 1 · UTF-8 아님 · 깨진 JSON을 섞어도 맞는 것은 나오고, 까닭은 파일마다 한 줄이고, 폴더는 그대로다', () => {
    const dir = fresh()
    const good = (id: string, size: number) => JSON.stringify({ id, label: 'mock' }).padEnd(size)
    put(dir, A)
    put(dir, 'p-bbbbbbbb', good('p-bbbbbbbb', 16 * 1024))
    put(dir, 'p-cccccccc', good('p-cccccccc', 16 * 1024 + 1))
    const away = fresh()
    put(away, 'p-dddddddd')
    symlinkSync(join(away, 'p-dddddddd.json'), join(dir, 'p-dddddddd.json'))
    execFileSync('mkfifo', [join(dir, 'p-eeeeeeee.json')])
    mkdirSync(join(dir, 'p-ffffffff.json'))
    writeFileSync(join(dir, 'p-gggggggg.json'), Buffer.from([0x7b, 0xff, 0x7d]))
    put(dir, 'p-hhhhhhhh', '{ "id": ')
    put(dir, 'p-iiiiiiii', { label: undefined, badge: '세글자' }) // 까닭이 둘
    writeFileSync(join(dir, 'notes.txt'), '보지 않는다')
    mkdirSync(join(dir, 'deep'))
    put(join(dir, 'deep'), 'p-jjjjjjjj')
    const look = () => readdirSync(dir).sort().map((f) => [f, lstatSync(join(dir, f)).mtimeMs, lstatSync(join(dir, f)).isFile() ? readFileSync(join(dir, f)).toString('hex') : ''])
    const before = look()
    const r = readPersonas(dir)
    expect(look()).toEqual(before)
    expect([r.personas.map((p) => p.id), r.wrong]).toEqual([[A, 'p-bbbbbbbb'], 7])
    expect(r.problems).toEqual([
      'p-cccccccc.json: 너무 크다 — 16KB까지',
      'p-dddddddd.json: 연결 파일(심볼릭 링크)은 읽지 않는다 — 보통 파일로 둔다',
      'p-eeeeeeee.json: 보통 파일이 아니다',
      'p-ffffffff.json: 보통 파일이 아니다',
      'p-gggggggg.json: UTF-8 글이 아니다',
      expect.stringMatching(/^p-hhhhhhhh\.json: JSON이 아니다/),
      'p-iiiiiiii.json: label는 글자여야 한다 / badge는 2자까지 (3자)',
    ])
  })
  it('이름 차례로 앞의 100개까지. 101번째는 열지 않는다', () => {
    const dir = fresh()
    const ids = Array.from({ length: 101 }, (_, i) => `p-${String(i).padStart(8, '0')}`)
    for (const id of [...ids].reverse()) put(dir, id)
    opened.length = 0
    const r = readPersonas(dir)
    expect([r.personas.map((p) => p.id), r.wrong, r.problems]).toEqual([ids.slice(0, 100), 0, ['페르소나 파일 101개는 너무 많다 — 100개까지 — 이름 차례로 앞의 것만 읽었다']])
    expect([opened.length, opened.some((p) => p.includes(ids[100]))]).toEqual([101, false])
  })
  it('폴더가 고리거나 파일이면 읽지 않는다. 없으면 빈 목록이고 만들지 않는다. 상대 경로는 던진다', () => {
    const top = fresh()
    mkdirSync(join(top, 'real'))
    put(join(top, 'real'), A)
    symlinkSync(join(top, 'real'), join(top, 'link'))
    writeFileSync(join(top, 'file'), '')
    opened.length = 0
    expect(readPersonas(join(top, 'link'))).toEqual({ personas: [], wrong: 0, problems: ['페르소나 폴더가 연결(심볼릭 링크)이다 — 읽지 않는다'] })
    expect(readPersonas(join(top, 'file'))).toEqual({ personas: [], wrong: 0, problems: ['페르소나 폴더 자리에 폴더가 아닌 것이 있다'] })
    expect(readPersonas(join(top, 'none'))).toEqual({ personas: [], wrong: 0, problems: [] })
    expect([opened, existsSync(join(top, 'none'))]).toEqual([[], false])
    for (const bad of ['', 'personas']) expect(() => readPersonas(bad)).toThrow('절대 경로')
  })
})

const ODD_IDS = ['p-7f3k2a', 'team-leader', 'ceo', 'P-7F3K2A9C', 'p-7f3k2a9cd', 'p-7f3k2a9c\n', 'p-7f3k2a9', 'x-p-7f3k2a9c', '']
describe('id의 꼴 (PC3)', () => {
  it('p- + 여덟 자만. 그 꼴은 상황이 아니고 메모의 주인이 된다', () => {
    for (const id of ['p-7f3k2a9c', 'p-00000000', A]) expect([id, isMyPersonaId(id), isSituationId(id), looksLikeSituation(id), isMemoPersona(id)]).toEqual([id, true, false, false, true])
    for (const id of [...ODD_IDS, null, undefined, 7, ['p-7f3k2a9c']]) expect([id, isMyPersonaId(id)]).toEqual([id, false])
  })
  it('파일 이름과 파일 안의 id도 같은 식. 둘이 다르면 틀린 파일이다', () => {
    const dir = fresh()
    for (const id of ['p-7f3k2a', 'team-leader', 'ceo', 'p-7f3k2a9cd', 'P-7F3K2A9C']) put(dir, id)
    expect(readPersonas(dir)).toEqual({ personas: [], wrong: 5, problems: ['이름이 틀린 파일 5개는 읽지 않았다 — 파일 이름은 p- + 소문자나 숫자 여덟 자.json'] })
    for (const id of [...ODD_IDS, undefined, 7]) expect([id, checkMyPersona({ id, label: '정원사' }, A)]).toEqual([id, ['id: p- + 소문자나 숫자 여덟 자여야 한다']])
    expect([checkMyPersona({ id: 'p-bbbbbbbb', label: '정원사' }, A), checkMyPersona({ id: A, label: '정원사' }, A)]).toEqual([['id가 파일 이름과 다르다'], []])
  })
})

describe('아는 칸만 (PC4)', () => {
  const check = (over: object | string) => checkMyPersona(typeof over === 'string' ? JSON.parse(over) : { id: A, label: '정원사', ...over }, A)
  it('예가 지나고, 이름과 배지만 다듬어 나온다', () => {
    const dir = fresh()
    put(dir, A, { $schema: '../x.json', label: '정원사'.normalize('NFD'), badge: '정', color: 'leaf', deleted: DELETED })
    expect(readPersonas(dir)).toEqual({ personas: [{ id: A, label: '정원사', badge: '정', color: 'leaf', deleted: DELETED, seen: SEEN }], wrong: 0, problems: [] })
  })
  it('활동 · 화면 · 앱 · 색 값 · 그 밖의 모르는 칸 → 틀림. 칸의 이름은 되풀이하지 않는다', () => {
    const KNOWN = '쓸 수 있는 것: $schema · id · label · badge · color · deleted'
    for (const key of ['activities', 'pages', 'app', 'accent', 'settings', 'reads', 'home', 'kind', 'note']) expect([key, check({ [key]: 'x' })]).toEqual([key, [`모르는 칸 1개 — ${KNOWN}`]])
    expect(check(`{ "id": "${A}", "label": "정원사", "__proto__": {}, "constructor": 1 }`)).toEqual([`모르는 칸 2개 — ${KNOWN}`])
  })
  it('색은 정해진 이름만 — CSS의 색 · url · __proto__ → 틀림. 정해진 이름은 CSS의 색 이름이 아니다', () => {
    for (const color of MY_PERSONA_COLORS) expect([color, check({ color })]).toEqual([color, []])
    for (const color of ['red', '#fff', 'url(https://example.invalid/x)', '__proto__', 'constructor', 'Leaf', 'leaf ', '', null, 0, ['leaf']]) expect([color, check({ color })]).toEqual([color, [`color: 정해진 이름이 아니다 — 쓸 수 있는 것: ${MY_PERSONA_COLORS.join(' · ')}`]])
    const CSS = 'aqua black blue brown coral crimson cyan gold gray green grey indigo ivory khaki lavender lime linen magenta maroon navy olive orange orchid peru pink plum purple red salmon sienna silver snow tan teal thistle tomato turquoise violet wheat white yellow'.split(' ')
    expect(MY_PERSONA_COLORS.filter((c) => CSS.includes(c))).toEqual([])
  })
  it('이름 41자 · 배지 세 자 · 방향 바꿈 글자 · 빈 글 · 없는 때 → 틀림', () => {
    expect([check({ label: '가'.repeat(40) }), check({ badge: '정원' }), check({ deleted: DELETED })]).toEqual([[], [], []])
    for (const over of [{ label: '가'.repeat(41) }, { badge: '세글자' }, { label: '정원\u202e사' }, { badge: '\u200b' }, { label: ' ' }, { label: undefined }, { deleted: '2026-02-30T00:00:00Z' }, { deleted: true }, { $schema: 1 }]) expect([over, check(over).length]).toEqual([over, 1])
    for (const raw of ['[]', 'null', '"x"', '7']) expect([raw, check(raw)]).toEqual([raw, ['{ }로 감싼 글이어야 한다']])
  })
  it('설명 파일(my-persona.schema.json)이 코드와 같다', () => {
    const doc = JSON.parse(readFileSync(join(ROOT, 'schemas/my-persona.schema.json'), 'utf8'))
    expect([Object.keys(doc.properties), doc.properties.id.pattern, doc.properties.color.enum, doc.additionalProperties]).toEqual([[...MY_PERSONA_KEYS], MY_PERSONA_ID.source, [...MY_PERSONA_COLORS], false])
  })
})

describe('이름은 답에만 (PC5)', () => {
  it('지운 것은 ?deleted=1에만. 다른 물음은 400', async () => {
    const dir = fresh()
    put(dir, A, { badge: '원' })
    put(dir, 'p-bbbbbbbb', { label: '지운 것', color: 'rose', deleted: DELETED })
    const ask = apiOf('author', dir)
    const now = await ask()
    expect([now.body, now.text.includes('지운 것')]).toEqual([{ personas: [{ id: A, label: '정원사', badge: '원', seen: SEEN }], problems: [] }, false])
    expect((await ask('?deleted=1')).body).toEqual({ personas: [{ id: 'p-bbbbbbbb', label: '지운 것', badge: '지', color: 'rose', deleted: DELETED, seen: SEEN }], problems: [] })
    for (const q of ['?deleted=0', '?deleted', '?deleted=1&deleted=1', '?x=1']) expect([q, (await ask(q)).status]).toEqual([q, 400])
  })
  it('파일 이름 · 이름 · 배지 · 색 · 모르는 칸 · 틀린 id의 글이 까닭과 터미널에 없다. 폴더 경로도', async () => {
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    const written = [process.stdout, process.stderr].map((s) => vi.spyOn(s, 'write'))
    const dir = fresh()
    const MARK = '표식'
    put(dir, `${MARK}가`)
    put(dir, 'mark-na')
    put(dir, 'p-bbbbbbbb', { label: `${MARK}다`.repeat(20), badge: `${MARK}라마`, color: `${MARK}바`, deleted: `${MARK}사`, $schema: [`${MARK}아`], [`${MARK}자`]: `${MARK}차` })
    put(dir, 'p-cccccccc', { id: 'mark-ka' })
    put(dir, 'p-dddddddd', { id: 'p-markmark' })
    put(dir, 'p-eeeeeeee', `{ "label": "${MARK}타", `)
    put(dir, 'p-ffffffff', `${MARK}파`)
    const r = await apiOf('author', dir)()
    expect([r.status, r.body.personas, r.body.problems.length]).toEqual([200, [], 6])
    expect([r.text.includes(MARK), /mark/i.test(r.text), r.text.includes(TMP)]).toEqual([false, false, false])
    expect([...said, ...written].map((s) => s.mock.calls.length)).toEqual([0, 0, 0, 0, 0, 0])
    ;[...said, ...written].forEach((s) => s.mockRestore())
  })
  it('읽다가 오류가 나면 고정 글이다', async () => {
    const dir = fresh()
    const ask = apiOf('author', dir)
    vi.stubEnv('MADELEINE_PERSONAS_DIR', 'mark-relative') // 켠 뒤에 자리가 틀려짐
    const r = await ask()
    expect([r.status, r.cache, r.body]).toEqual([500, 'no-store', { detail: '페르소나를 읽지 못했다' }])
  })
  it('페르소나 파일을 읽는 코드는 이 길과 schema:check뿐이다', () => {
    const walk = (dir: string): string[] => (existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' ? [] : e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.ts') ? [`${dir}/${e.name}`] : [])) : [])
    const files = ['apps/core-api', 'apps/gliam/api', 'apps/studio/api', 'apps/dev/api', 'packages/db'].flatMap(walk)
    expect(files.some((f) => f.startsWith('apps/studio/api/'))).toBe(existsSync(join(ROOT, 'apps/studio/api'))) // 있는데 세지 않으면 떨어진다
    const uses = files.filter((f) => /\breadPersonas\(/.test(readFileSync(join(ROOT, f), 'utf8')))
    expect(uses.sort()).toEqual(['apps/core-api/src/personas.ts', 'packages/db/scripts/schema-check.ts', 'packages/db/src/persona-file.ts'])
  })
})

describe('pnpm schema:check와 시험의 명령 (PC6)', () => {
  // 집 폴더를 임시 폴더로 바꾸고, 여는 호출을 세는 글을 먼저 싣는다
  const home = fresh()
  const mine = join(home, USER_FOLDER, 'personas')
  mkdirSync(mine, { recursive: true })
  put(mine, A, { label: '표식이름' })
  const spy = join(home, 'spy.mjs')
  writeFileSync(
    spy,
    `import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
let n = 0
for (const k of ['readdirSync', 'openSync', 'readFileSync', 'lstatSync']) {
  const real = fs[k]
  fs[k] = (...a) => (String(a[0]).startsWith(${JSON.stringify(mine)}) && n++, real(...a))
}
syncBuiltinESMExports()
process.on('exit', () => fs.writeSync(2, 'OPENED ' + n + '\\n'))
`,
  )
  const go = (env: Record<string, string>, ...args: string[]) => {
    const r = spawnSync(process.execPath, ['--import', spy, join(ROOT, 'packages/db/scripts/schema-check.ts'), ...args], { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ...env }, encoding: 'utf8' })
    const out = r.stdout + r.stderr
    return { code: r.status, out, opened: Number(/^OPENED (\d+)$/m.exec(out)?.[1]) }
  }
  const NOT_READ = '페르소나 파일은 읽지 않았다'
  it('홈 폴더만 · 상황 폴더까지 주면 페르소나 폴더를 여는 호출이 0이고 그렇다고 한 줄 말한다 — Claude Code 세션이 아니어도', () => {
    const tries: Record<string, string>[] = [{ MADELEINE_HOME_DIR: fresh() }, { MADELEINE_HOME_DIR: fresh(), MADELEINE_SITUATIONS_DIR: fresh() }]
    for (const env of [...tries.map((t) => ({ CLAUDECODE: '1', ...t })), ...tries, { MADELEINE_SITUATIONS_DIR: fresh() }] as Record<string, string>[]) {
      const r = go(env)
      expect([Object.keys(env), r.code, r.opened, r.out.split(NOT_READ).length - 1, r.out.includes('표식이름')]).toEqual([Object.keys(env), 0, 0, 1, false])
    }
  }, 60_000)
  it('진짜 폴더는 --my-home이거나 사람이 아무것도 안 주고 친 때만. Claude Code 세션에서는 멈추고, 멈추는 글에 새 변수가 있다', () => {
    for (const [env, args] of [[{ CLAUDECODE: '1' }, ['--my-home']], [{}, []]] as [Record<string, string>, string[]][]) {
      const r = go(env, ...args)
      expect([r.code, r.opened > 0, r.out.includes('페르소나 파일: 맞음 1 · 지움 0 · 틀림 0'), r.out.includes('표식이름')]).toEqual([0, true, true, false])
    }
    for (const env of [{ CLAUDECODE: '1' }, { CLAUDECODE: '1', MADELEINE_PERSONAS_DIR: fresh() }] as Record<string, string>[]) {
      const r = go(env)
      expect([r.code, r.opened, r.out.includes('MADELEINE_PERSONAS_DIR=<임시 폴더의 절대 경로>')]).toEqual([2, 0, true])
    }
  }, 60_000)
  it('폴더를 주면 수만 말한다. 틀린 것이 있거나 폴더를 다 못 읽으면 끝 코드 1', () => {
    const dir = fresh()
    put(dir, A, { label: '표식이름' })
    put(dir, 'p-bbbbbbbb', { label: '표식이름', deleted: DELETED })
    const env = { CLAUDECODE: '1', MADELEINE_HOME_DIR: fresh(), MADELEINE_PERSONAS_DIR: dir }
    const said = (r: { out: string }) => r.out.split('\n').filter((l) => l.includes('페르소나 파일'))
    const ok = go(env)
    expect([ok.code, said(ok)]).toEqual([0, ['페르소나 파일: 맞음 1 · 지움 1 · 틀림 0']])
    put(dir, '표식파일')
    put(dir, 'p-cccccccc', { 표식칸: 1 })
    const bad = go(env)
    expect([bad.code, said(bad), /표식|p-cccccccc/.test(bad.out)]).toEqual([1, ['  ✗ 페르소나 파일: 맞음 1 · 지움 1 · 틀림 2'], false])
    symlinkSync(dir, join(TMP, 'link-dir'))
    const link = go({ ...env, MADELEINE_PERSONAS_DIR: join(TMP, 'link-dir') })
    expect([link.code, said(link)]).toEqual([1, ['  ✗ 페르소나 파일: 맞음 0 · 지움 0 · 틀림 0 — 폴더를 다 읽지 못했다']])
  }, 60_000)
  it.runIf(existsSync(join(ROOT, 'scripts/without.mjs')))('시험을 돌리는 스크립트 둘이 새 변수를 임시 폴더로 준다', () => {
    const text = (f: string) => readFileSync(join(ROOT, 'scripts', f), 'utf8')
    expect(text('without.mjs')).toMatch(/const personas = join\(copy, [^)]+\)[\s\S]*MADELEINE_PERSONAS_DIR: personas,/)
    expect(text('guard-check.mjs')).toMatch(/const env = \{[^}]*MADELEINE_PERSONAS_DIR: join\(home, 'personas'\)/)
  })
})

describe('물음 셋 (PC7)', () => {
  it('앱에 든 id · 페르소나 id의 꼴 — 둘째는 파일을 읽지 않는다', () => {
    opened.length = 0
    for (const id of PERSONA_IDS) expect([id, isAppPersona(id), isPersonaId(id)]).toEqual([id, true, true])
    expect([isAppPersona('p-7f3k2a9c'), isPersonaId('p-7f3k2a9c')]).toEqual([false, true])
    for (const id of [...ODD_IDS.filter((x) => x !== 'ceo'), 'nobody', '__proto__', null, 7]) expect([id, isAppPersona(id), isPersonaId(id)]).toEqual([id, false, false])
    expect(opened).toEqual([])
    expect(readFileSync(join(ROOT, 'schemas/my-persona-schema.ts'), 'utf8')).not.toMatch(/from 'node:/)
  })
  it('지금 있는 페르소나 — 지움 · 틀림 · 없음 · 폴더 없음 · 못 여는 폴더에서 거짓. 그때도 꼴의 답은 같다', () => {
    const dir = fresh()
    put(dir, A)
    put(dir, 'p-bbbbbbbb', { deleted: DELETED })
    put(dir, 'p-cccccccc', { app: 'cns' })
    put(dir, 'p-7f3k2a')
    const shut = fresh()
    put(shut, A)
    chmodSync(shut, 0)
    const asks: [string | null, unknown, boolean][] = [[dir, A, true], [dir, 'ceo', true], [null, 'ceo', true], [shut, 'ceo', true], [dir, 'p-bbbbbbbb', false], [dir, 'p-cccccccc', false], [dir, 'p-dddddddd', false], [dir, 'p-7f3k2a', false], [dir, `../${A}`, false], [join(dir, 'none'), A, false], [shut, A, process.getuid?.() === 0], [null, A, false]]
    const got = asks.map(([d, id]) => isLivePersona(d, id))
    chmodSync(shut, 0o700)
    expect(got).toEqual(asks.map((a) => a[2]))
    expect(['p-bbbbbbbb', 'p-cccccccc', 'p-dddddddd', A].map(isPersonaId)).toEqual([true, true, true, true])
  })
})
