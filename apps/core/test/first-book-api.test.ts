// 공개판 사본의 API를 켜고 책을 만들고 들인다 (이슈 #162, docs/security/security-first-book.md FB1 · FB3 · FB5 · FB10 · FB11 · FB14). 화면은 짓지 않는다.
// 홈은 지어낸 폴더이고 이름에 표지 낱말이 들어 있다 — 답과 터미널에 한 번도 나오지 않아야 한다. 번호는 43932 ~ 43946의 빈 다섯
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { portTaken } from '../../core-api/start/ports-free.ts'
import { plantSeat } from './key-seat'
import { publicCopy } from './public-copy'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })
const CANARY = 'canary-user'
const SECRET = 'canary-q7z'
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'first-book-api-')))
const COPY = join(TMP, 'copy')
const running = new Set<ChildProcess>()
let P = 0
let n = 0
beforeAll(async () => {
  mkdirSync(COPY)
  publicCopy(COPY)
  for (P = 43932; P <= 43942; P += 5) if ((await Promise.all([0, 1, 2, 3, 4].map((i) => portTaken(P + i)))).every((t) => t === null)) return
  throw new Error('빈 번호 다섯이 없다')
})
afterAll(() => {
  for (const c of running) c.kill('SIGKILL')
  rmSync(TMP, { recursive: true, force: true })
})

const home = () => {
  const h = join(TMP, `h${n++}`, CANARY)
  mkdirSync(join(h, '.madeleine'), { recursive: true })
  writeFileSync(join(h, '.madeleine/config.json'), `{ "port": ${P} }`)
  return h
}
// 열쇠: 켤 때마다 자료 폴더 밖의 임시 열쇠 폴더에 브라우저 자리 하나를 놓고, 아래 ask가 그 쿠키 · 머리를 싣는다 (자료 폴더의 파일 견줌에 끼지 않게)
let seat: Record<string, string> = {}
let k = 0
async function start(h: string, env: Record<string, string> = {}) {
  const keys = join(TMP, 'keys', String(k++))
  const site = env.MADELEINE_SITE === 'team' ? 'team' : 'author'
  seat = plantSeat(keys, site, site === 'team' ? P + 3 : P)
  const c = spawn(process.execPath, ['--no-warnings', 'apps/core-api/src/server.ts'], { cwd: COPY, env: { PATH: process.env.PATH!, HOME: h, USERPROFILE: h, MADELEINE_SITE: 'author', MADELEINE_KEYS_DIR: keys, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  running.add(c)
  let out = ''
  const done = new Promise<void>((r) => c.once('close', () => r()))
  await new Promise<void>((ok, fail) => {
    for (const s of [c.stdout!, c.stderr!]) s.on('data', (d: Buffer) => ((out += d), out.includes('실은 묶음') && ok()))
    void done.then(() => fail(new Error(out)))
  })
  return { out: () => out, stop: async () => { c.kill('SIGTERM'); await done; running.delete(c) } }
}
type Ans = { status: number; text: string; json: any }
const ask = (method: string, path: string, { body, headers = {}, team = false }: { body?: unknown; headers?: Record<string, string | undefined>; team?: boolean } = {}) =>
  new Promise<Ans>((ok, fail) => {
    const [web, api] = team ? [P + 3, P + 4] : [P, P + 1]
    const given = { host: `127.0.0.1:${api}`, origin: `http://127.0.0.1:${web}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...seat, ...headers }
    const req = request({ host: '127.0.0.1', port: api, path: encodeURI(path), method, headers: Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)) as Record<string, string> }, (res) => {
      let text = ''
      res.on('data', (d) => (text += d)).on('end', () => ok({ status: res.statusCode!, text, json: JSON.parse(text) }))
    })
    req.on('error', fail)
    req.end(method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body ?? {}))
  })
const all = (dir: string) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !/\/db(-dev)?(\/|$)|db.*\.lock|\.pid$/.test(join(e.parentPath, e.name))).map((e) => [join(e.parentPath, e.name).slice(dir.length), readFileSync(join(e.parentPath, e.name), 'latin1')]))
const MAKES = [['/api/books/example', {}], ['/api/books', { title: '가' }], ['/api/books/a/sets', { name: '가' }]] as const
const BRING = ['/api/books/a/import', {}] as const
const WRITE = ['/api/books/a/write', {}] as const
const DROP = ['/api/books/a/drop', {}] as const
const ID = '유리병-속의-항구'

describe('쓰는 사이트', () => {
  it('예시 → 고쳐서 다시 들이기 → 책 더하기 → 세트 → 멈춤 → 껐다 켜기', async () => {
    const h = home()
    const mine = join(h, '.madeleine')
    const list = join(mine, 'writing/books/books.json')
    const said: string[] = []
    const post = async (path: string, body?: unknown, headers?: Record<string, string | undefined>) => {
      const r = await ask('POST', path, { body, headers })
      said.push(r.text)
      return r
    }
    let api = await start(h)
    expect((await ask('GET', '/api/books')).json).toEqual({ root: '~/.madeleine/writing', source: 'neurolens', books: [], none: true, places: [{ name: 'shelf', root: '~/.madeleine/writing', state: 'none' }], settings: '~/.madeleine/config.json' })

    // FB3: 이 화면에서 누른 것이 아니면 403, 파일 0
    const before = all(mine)
    for (const [path, body] of [...MAKES, WRITE, DROP, BRING])
      for (const headers of [{ 'sec-fetch-site': undefined }, { origin: undefined }, { origin: 'null' }, { origin: 'http://example.invalid' }, { origin: `http://127.0.0.1:${P + 3}` }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site' }, { host: 'example.invalid' }]) expect([path, headers, (await post(path, body, headers)).status]).toEqual([path, headers, 403])
    // FB5
    for (const [body, status] of [[{ title: 'a', path: '/x' }, 400], [{ title: 'a', id: 'x' }, 400], [{ title: 'x'.repeat(5000) }, 413], ['{', 400]] as const) expect([status, (await post('/api/books', body)).status]).toEqual([status, status])
    expect([(await post('/api/books/example', { title: 'x' })).status, (await post('/api/books', { title: 'a' }, { 'content-type': 'text/plain' })).status, (await post('/api/books', `{"title":"${'x'.repeat(5000)}"}`, { 'transfer-encoding': 'chunked' })).status]).toEqual([400, 400, 413])
    expect(all(mine)).toEqual(before)

    // FB10: 한꺼번에 둘
    const two = await Promise.all([post('/api/books/example'), post('/api/books/example')])
    expect(two.map((r) => [r.status, r.json.id, r.json.imported, r.json.existed]).sort()).toEqual([[200, ID, true, true], [201, ID, true, undefined]])
    expect([readdirSync(join(mine, 'writing/books')).sort(), JSON.parse(readFileSync(list, 'utf8')).length]).toEqual([[ID, 'books.json'].sort(), 1])
    const manifest = join(mine, 'writing/books', ID, 'manifest.json')
    expect(two.flatMap((r) => r.json.made)[0]).toBe(`~/.madeleine/writing/books/${ID}/manifest.json`)
    expect((await ask('GET', '/api/books')).json.books[0]).toMatchObject({ id: ID, hasManifest: true, fresh: true, pendingEdits: 0 })
    expect((await ask('GET', '/api/sets')).json.sets[0]).toMatchObject({ status: 'ready', books: [ID] })

    // 손으로 글 한 편 → 다시 들이기
    const m = JSON.parse(readFileSync(manifest, 'utf8'))
    m.groups[1].posts.push({ key: 'by-hand', title: '손으로 더한 글' })
    writeFileSync(manifest, JSON.stringify(m, null, 2))
    expect((await ask('GET', '/api/books')).json.books[0].fresh).toBe(false)
    expect((await post(`/api/books/${ID}/import`)).json).toEqual({ groups: 2, posts: 6 })
    expect((await ask('GET', `/api/books/${ID}/manifest`)).text).toContain('손으로 더한 글')

    const added = await post('/api/books', { title: `바람 ${SECRET}` })
    const id = `바람-${SECRET}`
    expect([added.status, added.json.id, added.json.imported]).toEqual([201, id, true])
    expect([(await post('/api/books', { title: `바람 ${SECRET}` })).json.there, (await post(`/api/books/${id}/sets`, { name: '모래톱' })).json.id, (await post(`/api/books/${id}/sets`, { name: '모래톱' })).json.there, (await post('/api/books/none/sets', { name: '가' })).status]).toEqual([{ id }, '모래톱', { id: '모래톱' }, 404])

    // FB11 · FB14: 화면에서 고친 값은 답에 싣지 않고 멈춘다. 본문의 force는 400
    expect((await ask('PATCH', `/api/books/${ID}/posts/by-hand`, { body: { description: `값 ${SECRET}` } })).status).toBe(200)
    const held = await post(`/api/books/${ID}/import`)
    expect([held.status, held.json.why, held.text.includes('1개'), held.text.includes(SECRET)]).toEqual([409, 'edits', true, false])
    expect((await post(`/api/books/${ID}/import`, { force: true })).status).toBe(400)
    // 고친 것을 파일에 적으면 다시 들이기가 멈추지 않는다. 그다음 시험을 위해 다시 고쳐 둔다
    expect((await post(`/api/books/${ID}/write`)).status).toBe(400)
    const wrote = await post(`/api/books/${ID}/write`, { seal: (await ask('GET', `/api/books/${ID}/write`)).json.seal })
    const { backup } = wrote.json
    delete wrote.json.backup
    expect(backup).toMatch(new RegExp(`^~/\\.madeleine/writing-backups/shelf-${ID}/\\d{8}T\\d{9}Z-[0-9a-f]{8}\\.json$`))
    expect([wrote.status, wrote.json, readFileSync(manifest, 'utf8').includes(`값 ${SECRET}`), (await post(`/api/books/${ID}/import`)).status]).toEqual([200, { file: `~/.madeleine/writing/books/${ID}/manifest.json`, place: 'shelf', filed: 1 }, true, 200])
    expect((await ask('PATCH', `/api/books/${ID}/posts/by-hand`, { body: { description: '다시 고침' } })).status).toBe(200)
    const lines = readFileSync(list, 'utf8')
    writeFileSync(list, JSON.stringify(JSON.parse(lines).filter((b: { id: string }) => b.id !== ID)))
    // FB11: 빠진 책의 사본과 고침은 그대로 두고 남은 책을 들인다
    expect((await post(`/api/books/${id}/import`)).status).toBe(200)
    writeFileSync(list, `[{"id": "${SECRET}" "title"`)
    for (const r of [await post('/api/books', { title: '넷째' }), await post(`/api/books/${id}/import`)]) expect([r.status, r.text.includes(SECRET)]).toEqual([409, false])
    expect((await ask('GET', '/api/books')).json).toMatchObject({ books: [], places: [{ name: 'shelf', state: 'bad' }] })
    writeFileSync(list, lines)
    expect((await post(`/api/books/${id}/import`)).status).toBe(200)

    await api.stop()
    const files = all(mine)
    const first = api.out()
    api = await start(h)
    const again = await ask('GET', '/api/books')
    expect([again.json.books.map((b: { id: string; hasManifest: boolean; pendingEdits: number }) => [b.id, b.hasManifest, b.pendingEdits]), (await post('/api/books/example')).json.existed, all(mine)]).toEqual([[[ID, true, 1], [id, true, 0]], true, files])
    await api.stop()
    expect([...said, first, api.out()].filter((t) => t.includes(CANARY) || t.includes(TMP))).toEqual([])
    expect(`${first}${api.out()}`.includes(SECRET)).toBe(false)
  })

  it('원고 폴더를 변수나 설정으로 주어도 단추가 되고, 그 폴더는 그대로다. 어디서 정했는지 말한다', async () => {
    const snap = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => join(e.parentPath, e.name)).sort().map((p) => [p, statSync(p).mtimeMs, statSync(p).isFile() && readFileSync(p, 'latin1')])
    for (const how of ['env', 'config'] as const) {
      const h = home()
      const own = join(h, '글')
      mkdirSync(join(own, 'books/a'), { recursive: true })
      writeFileSync(join(own, 'books/books.json'), '[{ "id": "a", "title": "내 책", "manifest": "m.json" }]')
      writeFileSync(join(own, 'books/a/m.json'), '{ "groups": [{ "posts": [{ "key": "k" }] }] }')
      if (how === 'config') writeFileSync(join(h, '.madeleine/config.json'), JSON.stringify({ port: P, writing: '~/글' }))
      const before = snap(own)
      const api = await start(h, how === 'env' ? { GLIAM_WRITING_ROOT: own, MADELEINE_PORT: String(P) } : { MADELEINE_PORT: String(P) }) // pnpm start처럼 번호를 변수로 받아도 설정의 writing을 읽는다
      for (const [path, body] of MAKES) expect([how, path, (await ask('POST', path, { body })).status]).toEqual([how, path, 201])
      expect((await ask('POST', BRING[0], { body: {} })).json).toEqual({ groups: 1, posts: 1 })
      const list = (await ask('GET', '/api/books')).json
      expect([list.from, list.root, list.books.map((b: { id: string; place: string }) => [b.id, b.place])]).toEqual([how, '~/글', [['a', 'given'], [ID, 'shelf'], ['가', 'shelf']]])
      expect([snap(own), api.out().includes(`원고 폴더 ~/글 (${how === 'env' ? '환경 변수' : '설정'}에서)`), api.out().includes(CANARY)]).toEqual([before, true, false])
      await api.stop()
    }
  })
  it('설정의 writing이 틀리면 포트가 열리기 전에 멈추고 생긴 파일이 없다', async () => {
    for (const writing of ['글', '~/.madeleine/writing', '//host/x']) {
      const h = home()
      writeFileSync(join(h, '.madeleine/config.json'), JSON.stringify({ port: P, writing }))
      const before = all(h)
      const said = await start(h, { MADELEINE_PORT: String(P) }).then(() => '켜졌다', (e: Error) => e.message)
      expect([writing, said.startsWith('config.json의 writing: '), said.includes('\n    at '), said.includes(CANARY), all(h), readdirSync(join(h, '.madeleine'))]).toEqual([writing, true, false, false, before, ['config.json']])
    }
  })
})

it('개발 사이트: 쓰기 스위치를 모두 켜도 403이고 파일이 그대로다. 화면에는 까닭이 간다', async () => {
  const h = home()
  const api = await start(h, { MADELEINE_SITE: 'team', MADELEINE_SET_WRITE: 'on', MADELEINE_DB_WRITE: 'on' })
  const before = all(h)
  for (const [path, body] of [...MAKES, WRITE, DROP, BRING]) expect([path, (await ask('POST', path, { body, team: true })).status]).toEqual([path, 403])
  expect([(await ask('GET', '/api/books', { team: true })).json.closed.startsWith('개발 사이트에서는'), all(h)]).toEqual([true, before])
  await api.stop()
})
