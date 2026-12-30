// 받은 사람의 판을 임시 폴더에 놓고 실제로 켠다 (docs/spec/spec-public-start.md 받아들이는 조건, docs/security/security-public-start.md ST3 ~ ST8 · ST12).
// 홈은 지어낸 폴더이고 이름에 표지 낱말(CANARY)이 들어 있다 — 터미널의 글에 한 번도 나오지 않아야 한다. 번호는 43900 ~ 43929의 빈 다섯 (43950부터는 함께 도는 다른 시험의 가짜 서버가 무작위로 고른다)
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AGAIN, greeting } from '../../core-api/start/greet.ts'
import { portTaken } from '../../core-api/start/ports-free.ts'
import { LAYOUT_FILE, USER_MARK } from '../../../packages/db/src/user-dir.ts'
import { plantSeat } from './key-seat'
import { LEASH_ENV } from './leash'
import { publicCopy } from './public-copy'

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 }) // 다른 시험과 함께 돌면 몇 배로 걸린다
const posix = process.platform !== 'win32'
const CANARY = 'canary-user'
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'public-start-')))
const COPY = join(TMP, 'copy')
const all = new Set<ChildProcess>()
let n = 0
let P = 0
const home = (files: Record<string, string> | null = { 'config.json': `{ "port": ${P} }` }) => {
  const h = join(TMP, `h${n++}`, CANARY)
  mkdirSync(files ? join(h, '.madeleine') : h, { recursive: true })
  for (const [f, text] of Object.entries(files ?? {})) writeFileSync(join(h, '.madeleine', f), text)
  return h
}

beforeAll(async () => {
  mkdirSync(COPY)
  publicCopy(COPY)
  for (P = 43900; P < 43930; P += 5) if ((await Promise.all([0, 1, 2, 3, 4].map((i) => portTaken(P + i)))).every((t) => t === null)) return
  throw new Error('빈 번호 다섯이 없다')
})
afterAll(() => {
  for (const c of all) c.kill('SIGKILL')
  rmSync(TMP, { recursive: true, force: true })
})

// 열쇠 (docs/security/security-local-key.md KEY19): 홈마다 자료 폴더 밖의 임시 열쇠 폴더 하나, 켤 때마다 그 사이트의 브라우저 자리 하나. 아래 ask가 번호에 맞는 자리를 싣는다
const keyDirs = new Map<string, string>()
const seats = new Map<number, Record<string, string>>()
const keysOf = (h: string) => keyDirs.get(h) ?? (keyDirs.set(h, join(TMP, 'keys', String(keyDirs.size))), keyDirs.get(h)!)

// 켠다. 다 켜졌거나 끝났을 때 돌려준다
async function start(h: string, env: Record<string, string> = {}, args = ['apps/core-api/start/start.cjs'], upWhen = AGAIN) {
  const team = args.some((a) => a.endsWith('server.ts')) && env.MADELEINE_SITE !== 'author'
  const seat = plantSeat(keysOf(h), team ? 'team' : 'author', team ? P + 3 : P)
  for (const port of team ? [P + 3, P + 4] : [P, P + 1]) seats.set(port, seat)
  const c = spawn(process.execPath, args, { cwd: COPY, env: { ...LEASH_ENV, PATH: process.env.PATH!, HOME: h, USERPROFILE: h, MADELEINE_KEYS_DIR: keysOf(h), ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  all.add(c)
  let out = ''
  const done = new Promise<number | string | null>((r) => c.once('close', (code, signal) => r(code ?? signal)))
  const up = new Promise<boolean>((r) => {
    for (const s of [c.stdout!, c.stderr!]) s.on('data', (d: Buffer) => ((out += d), out.includes(upWhen) && r(true)))
    void done.then(() => r(false))
  })
  return { pid: c.pid!, up: await up, out: () => out, done, signal: (s: NodeJS.Signals) => c.kill(s) }
}
type Run = Awaited<ReturnType<typeof start>>
const NOTICE = process.platform === 'darwin' || process.platform === 'win32' ? '' : `아직 시험하지 않은 운영체제다 (${process.platform}). 이어 간다\n`
const shown = (r: Run) => {
  expect(r.out()).not.toContain(CANARY)
  return r.out().replace(NOTICE, '').replace(/(\(|· )\d+초\)/g, '$1N초)').replace(/#k=[A-Za-z0-9_-]{43}/g, '#k=KEY')
}
// 이 판에 문서 프로그램이 있으면 처음 켤 때 문서도 짓고, 안내가 문서 주소를 가리킨다
const DOCS = () => existsSync(join(COPY, 'apps/docs-server/build.ts')) // 사본을 만든 뒤에 본다
const hello = (data: string, guide: boolean) => greeting({ name: 'Madeleine', address: `http://127.0.0.1:${P}`, open: `http://127.0.0.1:${P}/#k=KEY`, ...(DOCS() && { docs: `http://127.0.0.1:${P}/docs/madeleine/` }), data, guide, bold: false })
const docsSame = () => (DOCS() ? '  문서: 바뀐 것이 없어 그대로 둔다\n' : '')
// 사본의 docs/ 글 수 (점 이름은 빼고) — 판마다 글이 늘어도 맞게
const pagesIn = (dir: string): number => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => (e.name.startsWith('.') ? n : e.isDirectory() ? n + pagesIn(join(dir, e.name)) : n + (e.name.endsWith('.md') ? 1 : 0)), 0)
const docsLines = (n = pagesIn(join(COPY, 'docs/madeleine'))) => (DOCS() ? `  문서를 짓는다 (처음 한 번)\n  문서를 지었다 (글 ${n}편 · N초)\n` : '')
const both = async () => [await portTaken(P), await portTaken(P + 1)]
const freed = () => vi.waitFor(async () => expect(await both()).toEqual([null, null]), { timeout: 15_000, interval: 50 })

// fetch는 Host · Origin을 정하지 못하게 한다
const ask = (port: number, path: string, { method = 'GET', headers = {}, body }: { method?: string; headers?: Record<string, string>; body?: object } = {}) =>
  new Promise<{ status: number; text: string }>((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { host: `127.0.0.1:${port}`, ...(body && { 'content-type': 'application/json' }), ...(path.startsWith('/api/') && seats.get(port)), ...headers } }, (res) => {
      let text = ''
      res.on('data', (d) => (text += d)).on('end', () => done({ status: res.statusCode!, text }))
    })
    req.on('error', fail).end(body && JSON.stringify(body))
  })
const addWord = (port: number, term: string, origin: string) => ask(port, '/api/data/portal.keywords', { method: 'POST', headers: { origin }, body: { term } }).then((r) => r.status)
const words = async (port = P) => (JSON.parse((await ask(port, '/api/data/portal.keywords')).text) as { term: string }[]).map((r) => r.term)

describe('다 켜진 뒤의 글', () => {
  const of = (guide: boolean, bold = false) => greeting({ name: 'Madeleine', address: 'http://127.0.0.1:19130', open: `http://127.0.0.1:19130/#k=${'Q'.repeat(43)}`, data: '~/.madeleine', guide, bold })
  it('안내가 가리키는 글이 모두 있고, 80칸을 넘지 않는다. 굵은 글씨를 걷으면 같은 글이다', () => {
    const docs = of(true).match(/docs\/\S+\.md/g)!
    expect([docs.length, docs.filter((d) => !existsSync(join(COPY, d)))]).toEqual([4, []])
    const wide = (s: string) => [...s].reduce((w, c) => w + (/[\u1100-\uffdc]/.test(c) ? 2 : 1), 0)
    for (const g of [true, false]) {
      expect(of(g).split('\n').filter((l) => wide(l) > 80)).toEqual([])
      expect(of(g, true).replace(/\x1b\[\d+m/g, '')).toBe(of(g))
    }
  })
  it('문서를 지었으면 처음 볼 글을 주소로 보인다 — 그 글이 있고, 80칸을 넘지 않는다', () => {
    const docs = 'http://127.0.0.1:65530/docs/madeleine/'
    const at = (g: boolean) => greeting({ name: 'Madeleine', address: 'http://127.0.0.1:65530', docs, data: '~/.madeleine', guide: g, bold: false })
    const pages = at(true).match(/\/docs\/\S+/g)!.map((u) => `docs/${u.slice('/docs/'.length)}.md`)
    expect([pages.length, pages.filter((d) => !existsSync(join(COPY, d))), at(true).includes('.md')]).toEqual([4, [], false])
    expect(at(false)).toContain(`문서 ${docs}ko/`)
    const wide = (s: string) => [...s].reduce((w, c) => w + (/[\u1100-\uffdc]/.test(c) ? 2 : 1), 0)
    for (const g of [true, false]) expect(at(g).split('\n').filter((l) => wide(l) > 80)).toEqual([])
  })
  it('문서의 시작 언어(docsLanguage)를 정했으면 그 언어의 주소를 앞에 — 없거나 ko는 지금 그대로', () => {
    const docs = 'http://127.0.0.1:65530/docs/madeleine/'
    const at = (g: boolean, docsLanguage?: 'ko' | 'en' | null) => greeting({ name: 'Madeleine', address: 'http://127.0.0.1:65530', docs, docsLanguage, data: '~/.madeleine', guide: g, bold: false })
    for (const g of [true, false]) expect([at(g, 'ko'), at(g, null)]).toEqual([at(g), at(g)])
    expect(at(false, 'en')).toContain(`문서 ${docs}\n`)
    const en = at(true, 'en')
    expect([en.includes(`시작하기     ${docs}get-started`), en.includes(`막혔을 때    ${docs}faq`), en.includes(`한국어: ${docs}ko/get-started`), en.includes('English:')]).toEqual([true, true, true, false])
    const pages = en.match(/\/docs\/\S+/g)!.map((u) => `docs/${u.slice('/docs/'.length)}.md`)
    expect([pages.length, pages.filter((d) => !existsSync(join(COPY, d)))]).toEqual([4, []])
    const wide = (s: string) => [...s].reduce((w, c) => w + (/[\u1100-\uffdc]/.test(c) ? 2 : 1), 0)
    for (const g of [true, false]) expect(at(g, 'en').split('\n').filter((l) => wide(l) > 80)).toEqual([])
  })
  it('모르는 낱말은 쓰는 법을 말하고 끝난다', async () => {
    const h = home(null)
    const r = await start(h, {}, ['apps/core-api/start/start.cjs', '--quiet'])
    expect([await r.done, shown(r).startsWith('쓰는 법: pnpm start [--guide]'), existsSync(join(h, '.madeleine'))]).toEqual([1, true, false])
  })
})

describe('켜고 · 쓰고 · 끄고 · 다시 켜기', () => {
  it('처음: 짓고 만들고 켜진다. 저장한 것이 다시 켠 뒤에도 있다. 폴더를 옮기면 홈에 아무것도 생기지 않는다', async () => {
    const h = home(null)
    const moved = join(TMP, 'moved', 'mine')
    mkdirSync(moved, { recursive: true })
    writeFileSync(join(moved, 'config.json'), `{ "port": ${P} }`)
    const env = { MADELEINE_DATA_DIR: moved }
    const a = await start(h, env)
    expect([a.up, shown(a)]).toEqual([true, `Madeleine 켜기\n  화면을 짓는다 (처음 한 번)\n  화면을 지었다 (N초)\n${docsLines()}  내장 DB를 처음 만든다 (몇 초 걸린다)\n${hello(moved, true)}\n`])

    const page = await ask(P, '/')
    expect([page.status, page.text.includes('<title>Madeleine</title>')]).toEqual([200, true])
    // ST5: 옮긴 번호만 듣는다 — 기본 번호의 Host · Origin은 막힌다
    const own = `http://127.0.0.1:${P}`
    expect([await addWord(P, '시험 하나', own), await addWord(P + 1, '시험 둘', `http://localhost:${P}`)]).toEqual([200, 200])
    for (const bad of ['http://127.0.0.1:19130', 'http://localhost:19130', `http://127.0.0.1:${P + 3}`, 'null', 'https://example.invalid']) expect([bad, await addWord(P, 'x', bad), await addWord(P + 1, 'x', bad)]).toEqual([bad, 403, 403])
    for (const host of ['127.0.0.1:19130', '127.0.0.1:19131', 'example.invalid', `example.invalid:${P}`]) expect([host, (await ask(P + 1, '/api/pages', { headers: { host } })).status, (await ask(P, '/api/pages', { headers: { host } })).status]).toEqual([host, 403, 403])
    expect((await ask(P, '/', { headers: { host: 'example.invalid' } })).status).toBe(403) // 화면도
    // ST6
    if (posix) {
      const open = execFileSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'], { encoding: 'utf8' }).split('\n').filter((l) => [P, P + 1].some((p) => l.includes(`:${p} `)))
      expect(open.map((l) => /TCP (\S+):/.exec(l)![1])).toEqual(['127.0.0.1', '127.0.0.1'])
    }
    // 켜진 채 한 번 더: 알아보고, 아무것도 바꾸지 않는다
    const before = readdirSync(moved).sort()
    const second = await start(h, env)
    expect([second.up, await second.done, shown(second), readdirSync(moved).sort()]).toEqual([false, 1, `이미 켜져 있다 → http://127.0.0.1:${P}\n`, before])
    const busy = await start(h, env, ['apps/core-api/start/start.cjs', 'restore'])
    expect([await busy.done, shown(busy).includes('백업이 없다')]).toEqual([1, true])
    expect(await words()).toEqual(['시험 하나', '시험 둘'])

    // 거듭 눌러도 한 번이다
    for (let i = 0; i < 5; i++) a.signal(i % 2 ? 'SIGTERM' : 'SIGINT')
    expect(await a.done).toBe(posix ? 0 : 'SIGINT')
    await freed()
    const b = await start(h, env)
    expect([b.up, shown(b), await words()]).toEqual([true, `Madeleine 켜기\n  화면: 바뀐 것이 없어 그대로 둔다\n${docsSame()}${hello(moved, false)}\n`, ['시험 하나', '시험 둘']])
    b.signal('SIGTERM')
    await b.done
    await freed()
    expect(readdirSync(h)).toEqual([]) // ST1
    expect([existsSync(join(moved, USER_MARK)), readdirSync(moved).sort()]).toEqual([true, ['config.json', 'db', 'db.lock', LAYOUT_FILE, USER_MARK]])
  })

  it('부모를 강제로 끝내면 API도 스스로 닫고, 바로 다시 켜진다. API만 죽으면 함께 끝난다', async () => {
    const h = home()
    const a = await start(h)
    expect([a.up, shown(a).includes('\n  자료     ~/.madeleine   (')]).toEqual([true, true])
    expect(await addWord(P, '남는 것', `http://127.0.0.1:${P}`)).toBe(200)
    a.signal('SIGKILL')
    await freed()
    await vi.waitFor(() => expect(existsSync(join(h, '.madeleine/db.lock.pid'))).toBe(false), { timeout: 15_000, interval: 50 }) // 닫고 풀었다
    const b = await start(h)
    expect([b.up, await words()]).toEqual([true, ['남는 것']])
    if (!posix) return
    const api = execFileSync('pgrep', ['-P', String(b.pid)], { encoding: 'utf8' }).trim().split('\n')
    expect(api.length).toBe(1)
    process.kill(Number(api[0]), 'SIGKILL')
    expect([await b.done, shown(b).endsWith('API가 꺼졌다 (SIGKILL)\n')]).toEqual([1, true])
    await freed()
  })

  it('짓는 중 · DB를 만드는 중에 끄면 남는 것이 없고, 다음에 처음부터 켜진다', async () => {
    const h = home()
    writeFileSync(join(COPY, 'schemas/changed.json'), '{}') // 소스가 바뀌었다
    for (const at of ['화면을 다시 짓는다', '내장 DB를 처음 만든다']) {
      const a = await start(h, {}, undefined, at)
      a.signal('SIGINT')
      expect([at, await a.done]).toEqual([at, posix ? 0 : 'SIGINT'])
      await freed()
    }
    const b = await vi.waitFor(async () => {
      const r = await start(h) // 만들던 프로세스가 자물쇠를 놓을 때까지 (몇 초)
      if (!r.up) throw new Error(r.out())
      return r
    }, { timeout: 30_000, interval: 300 })
    b.signal('SIGTERM')
    await b.done
    await freed()
    expect(readdirSync(join(COPY, 'apps/core/dist'))).toEqual(['start', 'start-api.json'])
  })
})

// 열쇠 (docs/security/security-local-key.md): 기본 자리 · 켤 때의 한 줄 · pnpm open · pnpm api · pnpm key --reset
describe('열쇠', () => {
  const cli = (h: string, ...args: string[]) =>
    new Promise<{ code: number | null; out: string }>((done) => {
      const c = spawn(process.execPath, ['apps/core-api/start/start.cjs', ...args], { cwd: COPY, env: { ...LEASH_ENV, PATH: process.env.PATH!, HOME: h, USERPROFILE: h }, stdio: ['ignore', 'pipe', 'pipe'] })
      all.add(c)
      let out = ''
      for (const s of [c.stdout!, c.stderr!]) s.on('data', (d: Buffer) => (out += d))
      c.once('close', (code) => done({ code, out }))
    })
  const enter = (k: string, headers: Record<string, string> = { origin: `http://127.0.0.1:${P}`, 'sec-fetch-site': 'same-origin' }) =>
    new Promise<{ status: number; cookie: string; text: string }>((done, fail) => {
      const req = request({ host: '127.0.0.1', port: P, path: '/api/key/enter', method: 'POST', headers: { host: `127.0.0.1:${P}`, 'content-type': 'application/json', ...headers } }, (res) => {
        let text = ''
        res.on('data', (d) => (text += d)).on('end', () => done({ status: res.statusCode!, cookie: String(res.headers['set-cookie'] ?? ''), text }))
      })
      req.on('error', fail).end(JSON.stringify({ k }))
    })
  const seatOf = (r: { cookie: string; text: string }) => ({ cookie: r.cookie.split(';')[0], 'x-madeleine-key': (JSON.parse(r.text) as { b: string }).b })

  it('KEY9 · KEY10 · KEY4 · KEY6 · KEY13 · KEY14 · KEY16: 자료 폴더의 keys/(0700 · 0600 · 해시만), 켤 때 값은 한 번, 한 번 주소 · pnpm open · pnpm api · pnpm key --reset', async () => {
    const h = home()
    const data = join(h, '.madeleine')
    const keyDir = join(data, 'keys')
    const run = async () => {
      const c = spawn(process.execPath, ['apps/core-api/start/start.cjs'], { cwd: COPY, env: { ...LEASH_ENV, PATH: process.env.PATH!, HOME: h, USERPROFILE: h }, stdio: ['ignore', 'pipe', 'pipe'] })
      all.add(c)
      let out = ''
      const done = new Promise((r) => c.once('close', r))
      await new Promise<void>((ok, bad) => {
        for (const st of [c.stdout!, c.stderr!]) st.on('data', (d: Buffer) => ((out += d), out.includes(AGAIN) && ok()))
        void done.then(() => bad(new Error(out)))
      })
      return { out, stop: async () => (c.kill('SIGTERM'), await done) }
    }
    const a = await run()
    const keys = a.out.match(/#k=([A-Za-z0-9_-]{43})/g) ?? []
    expect(keys.length).toBe(1) // KEY10: 터미널에 한 번
    const k = keys[0].slice(3)
    // KEY9: 자리 · 권한 · 해시만. 공개판에는 재생기 열쇠가 없다
    expect(readdirSync(keyDir).sort()).toEqual(['author-agent.json', 'author.json'])
    if (posix) expect([statSync(keyDir).mode & 0o777, statSync(join(keyDir, 'author.json')).mode & 0o777, statSync(join(keyDir, 'author-agent.json')).mode & 0o777]).toEqual([0o700, 0o600, 0o600])
    // KEY4: 이 화면에서 보낸 것만 · 틀린 값 100번 뒤에도 맞는 값 · 두 번째는 401
    expect([(await enter(k, {})).status, (await enter(k, { origin: 'http://example.invalid', 'sec-fetch-site': 'same-origin' })).status]).toEqual([403, 403])
    for (let i = 0; i < 100; i++) expect((await enter('W'.repeat(43))).status).toBe(401)
    const first = await enter(k)
    expect([first.status, (await enter(k)).status]).toEqual([200, 401])
    // KEY6: 쿠키의 꼴
    expect(first.cookie.replace(/=[A-Za-z0-9_-]{43};/, '=A;')).toBe(`madeleine-${P}=A; Path=/api; HttpOnly; SameSite=Strict; Max-Age=2592000`)
    const seat = seatOf(first)
    expect(readFileSync(join(keyDir, 'author.json'), 'utf8').includes(seat.cookie.split('=')[1]) || readFileSync(join(keyDir, 'author.json'), 'utf8').includes(seat['x-madeleine-key'])).toBe(false)
    expect((await ask(P, '/api/pages', { headers: seat })).status).toBe(200)
    // pnpm open: 새 한 번 주소 (값은 그 줄에만)
    const opened = await cli(h, 'open')
    const k2 = /#k=([A-Za-z0-9_-]{43})/.exec(opened.out)![1]
    expect([opened.code, (await enter(k2)).status, (await enter(k2)).status]).toEqual([0, 200, 401])
    // pnpm api (KEY13): 값을 찍지 않는다 · 다른 주소는 거절 · 이 화면에서만 여는 문은 열리지 않는다
    const agent = (JSON.parse(readFileSync(join(keyDir, 'author-agent.json'), 'utf8')) as { key: string }).key
    const pages = await cli(h, 'api', 'GET', '/api/pages')
    expect([pages.code, pages.out.includes('"pages"'), pages.out.includes(agent)]).toEqual([0, true, false])
    for (const bad of ['http://example.invalid/api/pages', '//example.invalid/api/pages', '/api/../x', '/docs/']) expect([bad, (await cli(h, 'api', 'GET', bad)).code]).toEqual([bad, 1])
    const pressed = await cli(h, 'api', 'POST', '/api/home/ceo/save', '{}')
    expect([pressed.code, pressed.out.includes('403'), pressed.out.includes(agent)]).toEqual([1, true, false])
    if (existsSync(join(COPY, 'apps/core-api/src/parts/session-desk.ts'))) {
      // 세션 폴더 (#210 정할 것 16-4): 에이전트 열쇠로 읽기는 문을 지나고(이 홈은 세션이 꺼져 있어 404 꺼짐), 고치기는 403
      const read = await cli(h, 'api', 'GET', '/api/agents/session-desk')
      const write = await cli(h, 'api', 'POST', '/api/agents/session-desk/folder-add', '{"name":"x"}')
      expect([read.code, read.out.includes('404'), write.code, write.out.includes('403')]).toEqual([1, true, 1, true])
    }
    expect((await ask(P, '/api/pages', { headers: { authorization: `Bearer ${agent}`, origin: `http://127.0.0.1:${P}` } })).status).toBe(403) // 브라우저 머리를 꾸미면 받지 않는다
    expect((await ask(P, '/api/pages', { headers: { authorization: `Bearer ${agent}`, 'sec-fetch-site': 'same-origin' } })).status).toBe(403)
    // KEY5: 화면 서버는 바깥으로 나가는 요청에 이 화면의 주소를 싣지 않게 한다
    const policy = await new Promise<string | undefined>((done, fail) => request({ host: '127.0.0.1', port: P, path: '/', headers: { host: `127.0.0.1:${P}` } }, (res) => (res.resume(), done(res.headers['referrer-policy'] as string | undefined))).on('error', fail).end())
    expect(policy).toBe('no-referrer')
    // KEY16: 껐다 켜도 자리는 산다
    await a.stop()
    await freed()
    const b = await run()
    expect((await ask(P, '/api/pages', { headers: seat })).status).toBe(200)
    // KEY14: 무르면 다시 켜지 않아도 옛 자리 · 옛 에이전트 열쇠 · 켤 때의 한 번 주소가 401. 명령은 새 열쇠를 읽는다
    const k3 = /#k=([A-Za-z0-9_-]{43})/.exec(b.out)![1]
    const reset = await cli(h, 'key', '--reset')
    expect([reset.code, reset.out.includes(agent)]).toEqual([0, false])
    expect([(await ask(P, '/api/pages', { headers: seat })).status, (await ask(P, '/api/pages', { headers: { authorization: `Bearer ${agent}` } })).status, (await enter(k3)).status, (await cli(h, 'api', 'GET', '/api/pages')).code]).toEqual([401, 401, 401, 0])
    // KEY11: 401의 몸 · 머리
    const no = await ask(P, '/api/no-such-route', { headers: { cookie: '' } })
    expect([no.status, no.text]).toEqual([401, '{"detail":"열쇠가 없거나 맞지 않는다"}'])
    await b.stop()
    await freed()
  })

  // 로그인 (이슈 #18, docs/security/security-login.md)
  it('LG12 · LG13 · LG17: 비밀번호를 정하면 켤 때 #k=가 없고, 로그인 → 열린 소식이 로그아웃과 함께 닫힘. pnpm open은 늘 되고, pnpm key --reset이 비밀번호를 지운다', async () => {
    const h = home()
    const keyDir = join(h, '.madeleine/keys')
    const run = async () => {
      const c = spawn(process.execPath, ['apps/core-api/start/start.cjs'], { cwd: COPY, env: { ...LEASH_ENV, PATH: process.env.PATH!, HOME: h, USERPROFILE: h }, stdio: ['ignore', 'pipe', 'pipe'] })
      all.add(c)
      let out = ''
      const done = new Promise((r) => c.once('close', r))
      await new Promise<void>((ok, bad) => {
        for (const st of [c.stdout!, c.stderr!]) st.on('data', (d: Buffer) => ((out += d), out.includes(AGAIN) && ok()))
        void done.then(() => bad(new Error(out)))
      })
      return { out: () => out, stop: async () => (c.kill('SIGTERM'), await done) }
    }
    const PW = '지어낸 비밀번호 seven'
    const screen = { origin: `http://127.0.0.1:${P}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }
    const post = (path: string, body: object, headers: Record<string, string> = {}) =>
      new Promise<{ status: number; json: { b?: string; t?: string; detail?: string; login?: boolean; first?: boolean; cut?: number }; cookies: string[] }>((done, fail) => {
        const req = request({ host: '127.0.0.1', port: P, path, method: 'POST', headers: { host: `127.0.0.1:${P}`, ...screen, ...headers } }, (res) => {
          let text = ''
          res.on('data', (d) => (text += d)).on('end', () => done({ status: res.statusCode!, json: JSON.parse(text || 'null'), cookies: res.headers['set-cookie'] ?? [] }))
        })
        req.on('error', fail).end(JSON.stringify(body))
      })
    const seatFrom = (r: Awaited<ReturnType<typeof post>>) => ({ cookie: r.cookies.map((c) => c.split(';')[0]).join('; '), 'x-madeleine-key': r.json.b! })
    const a = await run()
    const first = await post('/api/key/enter', { k: /#k=([A-Za-z0-9_-]{43})/.exec(a.out())![1] })
    expect([first.status, first.json.first]).toEqual([200, true])
    expect((await post('/api/key/login/set', { password: PW }, seatFrom(first))).json).toEqual({ cut: 0 })
    expect(readdirSync(keyDir).sort()).toEqual(['author-agent.json', 'author-login.json', 'author.json'])
    if (posix) expect(statSync(join(keyDir, 'author-login.json')).mode & 0o777).toBe(0o600)
    await a.stop()
    await freed()

    const b = await run()
    expect([b.out().includes('#k='), b.out().includes('새 브라우저는 비밀번호로 로그인'), b.out().includes('pnpm open')]).toEqual([false, true, true])
    expect((await ask(P, '/api/pages', { headers: seatFrom(first) })).status).toBe(200) // 들어와 있던 브라우저는 그대로
    expect((await post('/api/key/enter', { k: 'W'.repeat(43) })).json).toEqual({ detail: '열쇠가 없거나 맞지 않는다', login: true })
    const got = await post('/api/key/login', { password: PW, keep: false })
    const seat = seatFrom(got)
    expect([got.status, got.cookies.length, (await ask(P, '/api/pages', { headers: seat })).status]).toEqual([200, 2, 200])
    const ticket = (await post('/api/key/ticket', { path: '/api/home/stream' }, seat)).json.t!
    let ended = false
    let opened = 0
    const stream = request({ host: '127.0.0.1', port: P, path: `/api/home/stream?t=${ticket}`, headers: { host: `127.0.0.1:${P}`, cookie: seat.cookie, 'sec-fetch-site': 'same-origin' } }, (res) => {
      opened = res.statusCode!
      res.resume().on('close', () => (ended = true))
    })
    stream.on('error', () => (ended = true)).end()
    await vi.waitFor(() => expect(opened).toBe(200), { timeout: 5000 })
    expect(ended).toBe(false)
    expect((await post('/api/key/logout', {}, seat)).cookies.map((c) => /Max-Age=\d+/.exec(c)?.[0])).toEqual(['Max-Age=0', 'Max-Age=0', 'Max-Age=0'])
    await vi.waitFor(() => expect(ended).toBe(true), { timeout: 5000 })
    expect((await ask(P, '/api/pages', { headers: seat })).text).toBe('{"detail":"열쇠가 없거나 맞지 않는다","login":true}')
    // 한 번 주소는 늘 된다
    const opens = await cli(h, 'open')
    expect((await post('/api/key/enter', { k: /#k=([A-Za-z0-9_-]{43})/.exec(opens.out)![1] })).status).toBe(200)
    const reset = await cli(h, 'key', '--reset')
    expect([reset.code, reset.out.includes('비밀번호도 지웠다'), existsSync(join(keyDir, 'author-login.json'))]).toEqual([0, true, false])
    const after = await post('/api/key/login', { password: PW })
    expect([after.status, after.json.b]).toEqual([401, undefined])
    for (const f of readdirSync(keyDir)) expect(readFileSync(join(keyDir, f), 'utf8')).not.toContain('지어낸')
    expect(b.out()).not.toContain('지어낸')
    await b.stop()
    await freed()
  })
})

describe('개발 사이트', () => {
  it('먼저 켜도 폴더에 표지가 남아 pnpm start가 막히지 않는다. DB 쓰기는 되고, 남의 Origin과 다른 쓰기는 그대로 막힌다', async () => {
    const h = home()
    const dev = await start(h, {}, ['--no-warnings', 'apps/core-api/src/server.ts'], '실은 묶음')
    expect([dev.up, shown(dev).includes(`http://127.0.0.1:${P + 4}/api · DB 쓰기 됨 · 내장 DB 새로 만듦 (~/.madeleine/db-dev)`)]).toEqual([true, true])
    const own = `http://127.0.0.1:${P + 3}`
    const got = []
    for (const origin of [own, 'null', 'https://example.invalid', `http://127.0.0.1:${P}`]) got.push(await addWord(P + 4, '개발', origin))
    expect(got).toEqual([200, 403, 403, 403])
    expect((await ask(P + 4, '/api/home/ceo/save', { method: 'POST', headers: { origin: own, 'sec-fetch-site': 'same-origin' }, body: {} })).status).toBe(403)
    const a = await start(h) // 켜 둔 채로도: 번호와 폴더가 다르다
    expect([a.up, await words(), await words(P + 4)]).toEqual([true, [], ['개발']])
    for (const r of [a, dev]) {
      r.signal('SIGTERM')
      await r.done
    }
    await freed()
  })
  it('PostgreSQL을 고르면 막힌 채다', async () => {
    const r = await start(home(), { MADELEINE_DB: 'postgres', PGPASSWORD: 'made-up', PGHOST: '127.0.0.1', PGPORT: '1' }, ['--no-warnings', 'apps/core-api/src/server.ts'], '실은 묶음')
    expect([r.up, r.out().includes('DB 읽기 전용'), await addWord(P + 4, 'x', `http://127.0.0.1:${P + 3}`)]).toEqual([true, true, 403])
    r.signal('SIGKILL')
    await r.done
  })
})

describe('켜지 않고 멈추는 때: 한두 줄로 말하고, 만들거나 바꾸지 않는다 (옛 Node · 깔지 않음은 start-parts.test.ts)', () => {
  const stopped = async (h: string, env: Record<string, string> = {}) => {
    const look = () => (existsSync(join(h, '.madeleine')) ? [readdirSync(join(h, '.madeleine')).sort(), statSync(join(h, '.madeleine')).mode, statSync(join(h, '.madeleine')).mtimeMs] : null)
    const before = look()
    const r = await start(h, env)
    expect([r.up, await r.done, look(), readdirSync(h)]).toEqual([false, 1, before, before ? ['.madeleine'] : []])
    return shown(r)
  }
  it('남의 폴더', async () => {
    expect(await stopped(home({ 'theirs.txt': 'x' }))).toBe('다른 프로그램의 폴더가 이미 있다: ~/.madeleine. 건드리지 않았다\n그 폴더의 이름을 바꾸거나, 환경 변수 MADELEINE_DATA_DIR에 다른 빈 폴더의 절대 경로를 주고 다시 켠다\n')
  })
  it('번호가 차 있음: 어느 번호인지와 바꾸는 법. 그 프로그램은 그대로다', async () => {
    for (const [at, what] of [[0, '화면'], [1, 'API']] as const) {
      const s: Server = createServer((_q, r) => r.end('다른 프로그램'))
      await new Promise<void>((r) => s.listen(P + at, '127.0.0.1', r))
      expect(await stopped(home())).toBe(`번호 ${P + at}(${what})를 다른 프로그램이 쓰고 있다 → 그 프로그램을 끄고 다시 켠다.\n번호를 바꾸려면 ~/.madeleine/config.json에 { "port": ${P + 10} }을 적는다. 바꾸면 브라우저에 저장된 것(쓰던 메모 등)은 따라오지 않는다\n`)
      expect((await ask(P + at, '/')).text).toBe('다른 프로그램')
      await new Promise((r) => s.close(r))
    }
  })
  it('깐 뒤에 새 판을 받음: 꾸러미의 판이 바뀌거나 빠졌으면 pnpm install을 말한다. 베낀 것이 없거나 남는 줄만 있으면 이어 간다', async () => {
    // 사본의 맨 위 node_modules는 사본만의 것이다 (public-copy.ts는 앱 · 꾸러미의 node_modules만 잇는다) — 작업 공간의 것에 쓰지 않는다
    const dir = join(COPY, 'node_modules/.pnpm')
    expect(existsSync(join(COPY, 'node_modules'))).toBe(false)
    mkdirSync(dir, { recursive: true })
    const lock = readFileSync(join(COPY, 'pnpm-lock.yaml'), 'utf8')
    const usage = async (text: string) => {
      writeFileSync(join(dir, 'lock.yaml'), text)
      const r = await start(home(), {}, ['apps/core-api/start/start.cjs', 'bogus'])
      return [await r.done, shown(r).split('\n')[0]]
    }
    try {
      const version = lock.replace(/^(importers:[\s\S]*?\n {8}version: )(\d)/m, (_m, head: string, d: string) => `${head}${(Number(d) + 1) % 10}`) // 꾸러미 하나의 판 한 글자
      const missing = lock.replace(/\nsnapshots:\n\n {2}[^\n]+\n(?: {4}[^\n]*\n)*\n/, '\nsnapshots:\n\n') // 꾸러미 하나가 빠짐
      expect([version !== lock, missing !== lock]).toEqual([true, true])
      for (const text of [version, missing]) {
        writeFileSync(join(dir, 'lock.yaml'), text)
        expect(await stopped(home())).toBe('새 판이 꾸러미를 바꿨다\n이 폴더에서 pnpm install을 친 뒤 다시 친다\n')
      }
      const extra = lock.replace('\nsnapshots:\n\n', '\nsnapshots:\n\n  left-over@1.0.0: {}\n\n') // 지우지 않은 꾸러미의 줄
      expect([await usage(lock), await usage(lock.replace(/\n/g, '\r\n')), await usage(extra)]).toEqual(Array(3).fill([1, '쓰는 법: pnpm start [--guide]']))
    } finally {
      rmSync(join(COPY, 'node_modules'), { recursive: true, force: true })
    }
  })
  it('번호를 잘못 적음 · 자리를 잘못 줌', async () => {
    expect(await stopped(home({ 'config.json': '{ "port": "1@example.invalid:80" }' }))).toBe('~/.madeleine/config.json: port는 따옴표 없는 정수여야 한다 → { "port": 19140, "writing": "/내/원고 폴더" }처럼 적는다. 두 칸 다 없어도 된다\n')
    const h = home(null)
    expect([await stopped(h, { MADELEINE_DATA_DIR: 'mine' }), await stopped(h, { MADELEINE_DATA_DIR: h })]).toEqual(['MADELEINE_DATA_DIR는 절대 경로여야 한다\n', '자료 폴더를 둘 수 없는 자리다: ~ → 홈 안이나 다른 디스크의 빈 폴더를 준다\n'])
  })
})
