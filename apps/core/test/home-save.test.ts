// 홈 카드를 저장하는 길 · 확인 사본 · 바로가기 시험 (#57 조각 3, docs/security/security-home-cards.md 6절 E1 ~ E18 — 이름 앞의 번호).
// 돌리는 길은 related.test.ts와 같다. 모두 시험마다 새로 만든 임시 폴더와 지어낸 카드로 — 사용자의 실제 폴더 · 쓰는 사이트 · DB에는 닿지 않는다
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { homeDenyReason, homeWritePlace, isHomeWrite, type HomePlace } from '../../core-api/src/home/gate.ts'
import { mountHome } from '../../core-api/src/home/route.ts'
import { REAL_IO, type Io } from '../../core-api/src/home/store.ts'
import { mountPages } from '../../core-api/src/pages.ts'
import { originsOf, SITES } from '../../core-api/src/site.ts'
import { loadPages } from '../../../packages/db/src/data.ts'
import { changedLines, changesBetween } from '../../../packages/db/src/home-confirm.ts'
import { HOME_FILE_MAX, layer, readHomeFile, withMyCards } from '../../../packages/db/src/home-file.ts'
import { goOf, type LinkRow } from '../../../packages/db/src/home-links.ts'
import { USER_FOLDER } from '../../../packages/db/src/user-folder'
import { CARD_ID_RE, HOME_LIMITS, newCardId, type HomeCard, type HomeView } from '../../../schemas/home-cards.ts'
import type { HomePageSchema } from '../../../schemas/page-schema.ts'
import { coverMine } from '../src/widgets/persona-home/model/mine'
vi.mock('../../../packages/db/src/data.ts', async (real) => (await import('./ceo-home')).withCeoHome(await real()))

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>, timeout?: number) => void
declare const afterAll: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const expect: (v: unknown) => any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

const ROOT = new URL('../../..', import.meta.url).pathname
const made: string[] = []
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'gliam-save-'))
  made.push(d)
  return d
}
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })))

const { pages, homes } = loadPages()
const base = homes.find((h) => h.persona === 'ceo') as HomePageSchema
const ORIGINS = originsOf(SITES.team)
const ORIGIN = `http://127.0.0.1:${SITES.team.web}`
const GOOD = { 'sec-fetch-site': 'same-origin', origin: ORIGIN, 'content-type': 'application/json' }

const LINKS: LinkRow[] = [
  { id: 1, url: 'https://mock.example/a', origin: 'hand', deletedAt: null },
  { id: 2, url: 'https://mock.example/b', origin: 'received', deletedAt: null },
  { id: 3, url: 'https://mock.example/c', origin: 'hand', deletedAt: '2026-12-01T00:00:00Z' },
  { id: 4, url: 'https://user:' + 'pw@mock.example/', origin: 'hand', deletedAt: null },
  { id: 5, url: 'obsidian://open?vault=mock&file=note', origin: 'hand', deletedAt: null },
  { id: 6, url: 'obsidian://new?vault=mock&file=note', origin: 'hand', deletedAt: null },
  { id: 7, url: 'javascript:alert(1)', origin: 'hand', deletedAt: null },
]
const readLinks = async (ids: number[]) => LINKS.filter((l) => ids.includes(l.id))

type Card = Record<string, Any>
const src = (over: Card = {}): Card => ({ kind: 'table', table: 'portal.links', filter: [{ field: 'labelIds', is: 'label', value: '가마' }], order: ['-updatedAt'], row: { text: 'label', meta: ['updatedAt'] }, ...over })
const card = (id = 'kiln', over: Card = {}, source: Card = {}): Card => ({ id, title: `카드 ${id}`, source: src(source), ...over })

function setup(o: { file?: unknown; confirmed?: unknown; io?: Partial<Io>; dir?: string; own?: boolean; place?: HomePlace | null } = {}) {
  const dir = o.dir ?? join(tmp(), 'home')
  const file = join(dir, 'ceo.json')
  const copy = join(dir, '.confirmed', 'ceo.json')
  const text = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v))
  if (o.file !== undefined) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeFileSync(file, text(o.file))
  }
  if (o.confirmed !== undefined) {
    mkdirSync(dirname(copy), { recursive: true, mode: 0o700 })
    writeFileSync(copy, text(o.confirmed))
  }
  const logs: string[] = []
  const io: Io = { ...REAL_IO, ...o.io }
  const app = new Hono().basePath('/api')
  const place = o.place === undefined ? { dir, own: o.own ?? false } : o.place
  mountHome(app as never, { placeOf: () => place, origins: ORIGINS, readLinks, io, log: (l) => logs.push(l) })
  mountPages(app as never, () => dir, readLinks)
  const post = async (action: string, body: unknown = {}, headers: Record<string, string> = GOOD, persona = 'ceo') => {
    const r = await app.request(`/api/home/${persona}/${action}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
    return { status: r.status, headers: r.headers, body: (await r.json().catch(() => null)) as Any }
  }
  const read = async () => (await post('read')).body
  const save = async (...ops: unknown[]) => post('save', { seen: (await read()).seen, ops })
  const act = async (action: string, id: string) => post(action, { seen: (await read()).seen, id })
  const home = async () => ((await (await app.request('/api/pages?persona=ceo')).json()) as { homes: HomeView[] }).homes[0]
  const show = async (id: string) => (await home()).sections.find((s) => s.id === id) as HomeCard | undefined
  const raw = () => JSON.parse(readFileSync(file, 'utf8')) as Any
  const write = (v: unknown) => writeFileSync(file, text(v))
  const saved = () => JSON.parse(readFileSync(copy, 'utf8')) as Any
  const temps = () => [dir, join(dir, '.confirmed')].flatMap((d) => (existsSync(d) ? readdirSync(d).filter((n) => n.endsWith('.tmp')) : []))
  return { dir, file, copy, app, post, read, save, act, home, show, raw, write, saved, temps, logs }
}

describe('누가 부를 수 있나', () => {
  it('E1 머리 없음 · same-site · 다른 사이트의 Origin · Origin 없음은 403, 파일 그대로', async () => {
    const t = setup({ file: { persona: 'ceo' } })
    const before = readFileSync(t.file, 'utf8')
    const body = { seen: (await t.read()).seen, ops: [{ op: 'card-add', card: card() }] }
    const { origin: _origin, ...noOrigin } = GOOD
    for (const h of [{ 'content-type': 'application/json' }, { ...GOOD, 'sec-fetch-site': 'same-site' }, { ...GOOD, 'sec-fetch-site': 'none' }, { ...GOOD, origin: `http://127.0.0.1:${SITES.author.web}` }, { ...GOOD, origin: 'null' }, noOrigin])
      for (const action of ['read', 'save', 'accept', 'revert', 'seen']) expect((await t.post(action, body, h as Record<string, string>)).status).toBe(403)
    expect(readFileSync(t.file, 'utf8')).toBe(before)
    expect(readdirSync(t.dir)).toEqual(['ceo.json'])
  })
  it('E1 · E2 문의 선언이 같은 함수로 정확한 길 모양만 알아본다 (Host는 그 앞에서)', () => {
    const server = readFileSync(join(ROOT, 'apps/core-api/src/server.ts'), 'utf8')
    expect(server).toContain("const homeWrite: WriteDoor = { kind: 'pressed', shape: isHomeWrite, deny: ({ secFetchSite, origin }) => homeDenyReason(homePlace(), secFetchSite, origin, ORIGINS), team: 'HOME_DIR' }")
    expect(server).toContain("'POST /home/:persona/:action': homeWrite,")
    expect(server).toContain('const wrongHost = hostDenyReason(host)\n  if (wrongHost) return') // Host가 맨 앞, 그다음 열쇠 (security-local-key.md KEY2)
    expect(server).toContain('const denied = writeDenyReason(method, host, origin) ?? (door ? doorDenyReason(door,')
    for (const a of ['read', 'save', 'accept', 'revert', 'seen']) expect(isHomeWrite('POST', `/api/home/ceo/${a}`)).toBe(true)
    for (const p of ['/api/home/ceo/save/', '/api/home/ceo/sav%65', '/api/home/%2e%2e/save', '/api/home/../save', '/api/home/ceo', '/api/home/ceo/save/x', '/api/home/CEO/save', '/api/home/ceo/write', '/api/home//save', '/api/homes/ceo/save']) expect(isHomeWrite('POST', p)).toBe(false)
    for (const m of ['GET', 'PUT', 'PATCH', 'DELETE']) expect(isHomeWrite(m, '/api/home/ceo/save')).toBe(false)
  })
  it('E2 모르는 페르소나 · 모르는 동작 · 길 모양 변형은 거절, 새 파일 0', async () => {
    const t = setup()
    const body = { seen: 'none', ops: [{ op: 'card-add', card: card() }] }
    for (const p of ['trader', 'nope', '..', '%2e%2e', 'ceo%2f..']) expect((await t.post('save', body, GOOD, p)).status >= 400).toBe(true)
    for (const a of ['save/', 'write', 'card-save', '%73ave%00']) expect((await t.post(a, body)).status >= 400).toBe(true)
    expect(existsSync(t.dir)).toBe(false)
  })
  it('E3 개발 사이트: 변수 없음 · .gliam과 그 아래 · 대소문자 · 링크 · 저장소 안이면 저장하는 자리가 없다. 쓰는 사이트는 정해진 폴더에만', async () => {
    const home = tmp()
    const gliam = join(home, USER_FOLDER)
    mkdirSync(join(gliam, 'home'), { recursive: true })
    const alias = join(tmp(), 'alias')
    symlinkSync(gliam, alias)
    for (const raw of [undefined, gliam, join(gliam, 'home'), join(gliam, 'other/deep'), join(home, '.GLIAM/Home'), alias, join(alias, 'home'), ROOT, join(ROOT, 'schemas'), join(ROOT, 'nope')]) {
      const place = homeWritePlace(SITES.team, raw, home)
      expect([raw, place]).toEqual([raw, null])
      expect(homeDenyReason(place, 'same-origin', ORIGIN, ORIGINS)).toContain('저장하지 않는다')
    }
    expect(homeWritePlace(SITES.team, '/mock/home', home)).toEqual({ dir: '/mock/home', own: false })
    expect(homeWritePlace(SITES.author, undefined, home)).toEqual({ dir: join(gliam, 'home'), own: true })
    expect(homeWritePlace(SITES.author, '/mock/home', home)).toBe(null)
    const t = setup({ place: null })
    expect((await t.post('save', { seen: 'none', ops: [] })).status).toBe(403)
  })
  it('HC4 본문: JSON만 · 16KB까지 · no-store', async () => {
    const t = setup()
    expect((await t.post('save', '{}', { ...GOOD, 'content-type': 'text/plain' })).status).toBe(415)
    expect((await t.post('save', JSON.stringify({ seen: 'none', ops: [], x: 'a'.repeat(66_000) }))).status).toBe(413)
    expect((await t.post('save', '{')).status).toBe(400)
    expect((await t.post('read')).headers.get('cache-control')).toBe('no-store')
  })
  it('HC5 파일 통째는 받지 않고, 모르는 칸 · 모르는 동작 · 지문 없음은 400', async () => {
    const t = setup()
    for (const body of [{ seen: 'none', raw: {} }, { seen: 'none', cards: [] }, { ops: [] }, { seen: 'none', ops: [] }, { seen: 'none', ops: [{ op: 'write' }] }, { seen: 'none', ops: [{ op: 'hide', id: 'costs', x: 1 }] }, { seen: 'none', ops: [{ op: 'hide', id: '../x' }] }, { seen: 'none', ops: [{ op: 'card-add', card: { title: 'x' } }] }, { seen: 'none', ops: [{ op: 'card-add', card: card(), at: 0 }] }, { seen: 'none', ops: Array(101).fill({ op: 'hide', id: 'costs' }) }])
      expect([JSON.stringify(body).slice(0, 60), (await t.post('save', body)).status]).toEqual([JSON.stringify(body).slice(0, 60), 400])
    expect((await t.post('accept', { seen: 'none', id: 'a', all: true })).status).toBe(400)
    expect(existsSync(t.dir)).toBe(false)
  })
})

describe('무엇을 쓰나', () => {
  it('더하기 · 고치기 · 감추기 · 배치 · 다시 놓기 · 지우기 — 한 요청에 여럿', async () => {
    const t = setup()
    const r = await t.save({ op: 'card-add', card: card() }, { op: 'hide', id: 'costs' }, { op: 'layout', boxes: { kiln: [6, 0, 6, 3], team: [0, 6, 3, 2] } })
    expect([r.status, r.body.confirmed]).toEqual([200, true])
    expect(t.raw()).toEqual({ persona: 'ceo', cards: [card()], hidden: ['costs'], layout: { kiln: [6, 0, 6, 3], team: [0, 6, 3, 2] } })
    const home = await t.home()
    expect([home.seen, home.layout, home.hiddenCards]).toEqual([r.body.seen, { kiln: [6, 0, 6, 3], team: [0, 6, 3, 2] }, [{ id: 'costs', title: '이번 달 비용' }]])
    expect((await t.show('kiln'))!.check).toBe(undefined) // 화면에서 저장한 카드는 확인한 것
    expect((await t.save({ op: 'card-save', card: card('kiln', { title: '새 이름' }) }, { op: 'show', id: 'costs' }, { op: 'layout', boxes: { team: null } })).status).toBe(200)
    expect([t.raw().cards[0].title, t.raw().hidden, t.raw().layout]).toEqual(['새 이름', [], { kiln: [6, 0, 6, 3] }])
    const gone = await t.save({ op: 'card-remove', id: 'kiln' })
    expect([t.raw().cards, t.raw().layout, t.saved().cards]).toEqual([[], {}, {}])
    expect(gone.body.undo).toBe(true)
    expect((await t.post('undo', { seen: gone.body.seen })).status).toBe(200)
    expect([t.raw().cards, t.raw().layout, (await t.show('kiln'))!.check]).toEqual([[card('kiln', { title: '새 이름' })], { kiln: [6, 0, 6, 3] }, undefined])
  })
  it('하나라도 안 되면 모두 안 됨', async () => {
    const t = setup({ file: { persona: 'ceo', cards: [card()] } })
    const before = readFileSync(t.file, 'utf8')
    for (const bad of [{ op: 'card-add', card: card() }, { op: 'card-add', card: card('b', {}, { fliter: [] }) }, { op: 'card-save', card: card('nope') }, { op: 'card-remove', id: 'costs' }, { op: 'hide', id: 'nope' }, { op: 'show', id: 'team' }, { op: 'layout', boxes: { nope: [0, 0, 6, 3] } }, { op: 'layout', boxes: { kiln: [0, 0, 1, 1] } }, { op: 'card-add', card: card('c', {}, { table: 'portal.received' }) }]) {
      const r = await t.save({ op: 'hide', id: 'costs' }, bad)
      expect([JSON.stringify(bad).slice(0, 50), [400, 409].includes(r.status)]).toEqual([JSON.stringify(bad).slice(0, 50), true])
    }
    expect(readFileSync(t.file, 'utf8')).toBe(before)
    expect(existsSync(t.copy)).toBe(false)
    expect((await t.save({ op: 'card-add', card: card() })).status).toBe(409) // HC8 이미 있는 id는 덮지 않는다
  })
  it('E4 못 읽는 파일 위에는 저장하지 않는다 — 409, 바이트가 그대로', async () => {
    const deep = `{"persona":"ceo","x":${'['.repeat(30_000)}${']'.repeat(30_000)}}`
    for (const text of ['{ "persona": "ceo", ', JSON.stringify({ persona: 'ceo', note: 'a'.repeat(65 * 1024) }), JSON.stringify({ persona: 'ceo', cards: Array.from({ length: 41 }, (_, i) => card(`c${i}`)) }), '{"persona":"parent"}', '[]', deep, '{"persona":"ceo","x":1e999}', '{"persona":"ceo","cards":{}}', '{"persona":"ceo","layout":[]}']) {
      const t = setup({ file: text })
      const seen = (await t.read()).seen
      const r = await t.post('save', { seen, ops: [{ op: 'card-add', card: card('new') }] })
      expect([text.slice(0, 30), r.status]).toEqual([text.slice(0, 30), 409])
      expect(readFileSync(t.file, 'utf8')).toBe(text)
      expect(readdirSync(t.dir)).toEqual(['ceo.json'])
    }
    // 링크 · 권한 없음
    const real = join(tmp(), 'real.json')
    writeFileSync(real, '{"persona":"ceo"}')
    const linked = setup({ file: '{}' })
    unlinkSync(linked.file)
    symlinkSync(real, linked.file)
    expect((await linked.save({ op: 'hide', id: 'costs' })).status).toBe(409)
    expect([lstatSync(linked.file).isSymbolicLink(), readFileSync(real, 'utf8')]).toEqual([true, '{"persona":"ceo"}'])
    const shut = setup({ file: '{"persona":"ceo"}' })
    chmodSync(shut.file, 0)
    expect((await shut.read()).writable).toBe(false)
    expect((await shut.save({ op: 'hide', id: 'costs' })).status).toBe(409)
    chmodSync(shut.file, 0o600)
    expect(readFileSync(shut.file, 'utf8')).toBe('{"persona":"ceo"}')
  })
  it('E5 다른 카드(틀린 것도) · 모르는 칸 · note · $schema는 값 그대로', async () => {
    const file = {
      $schema: 'x.json',
      persona: 'ceo',
      mystery: { deep: [1, 2.5, null] },
      note: '메모',
      cards: [card('broken', {}, { fliter: 1 }), 7, card('keywords', {}, { table: 'portal.keywords', filter: [], row: { text: 'term', counts: [{ label: '링크', table: 'portal.keyword_links', by: 'keywordId' }] } }), card('old', { extra: 1 })],
      hidden: ['costs', 'ghost'],
      layout: { ghost: 1, team: [0, 0, 3, 2] },
    }
    const t = setup({ file })
    expect((await t.save({ op: 'card-add', card: card('new') }, { op: 'layout', boxes: { new: [3, 0, 6, 3] } })).status).toBe(200)
    expect(t.raw()).toEqual({ ...file, cards: [...file.cards, card('new')], layout: { ...file.layout, new: [3, 0, 6, 3] } })
    expect(Object.keys(t.raw())).toEqual(Object.keys(file))
  })
  it('E6 read가 준 날것을 그대로 저장하면 같다 — mine · 채운 칸이 안 생긴다', async () => {
    const t = setup({ file: { persona: 'ceo', cards: [card()] } })
    const { cards } = await t.read()
    expect((await t.save({ op: 'card-save', card: cards[0] })).status).toBe(200)
    expect(t.raw()).toEqual({ persona: 'ceo', cards: [card()] })
    const shown = await t.show('kiln')
    const filled = await t.save({ op: 'card-save', card: shown })
    expect([filled.status, filled.body.reasons.join()]).toEqual([400, '카드 "kiln" › 모르는 칸 "mine" — 쓸 수 있는 것: id · title · weight · source · icon · color · empty · activity · area · note · look · css'])
  })
  it('메모의 크기를 배치에 저장하고, 카드로는 만들지 못한다. read는 기본 카드를 함께 준다', async () => {
    const t = setup()
    expect((await t.read()).base).toEqual(base.sections)
    expect((await t.save({ op: 'layout', boxes: { memo: [0, 0, 5, 6] } })).status).toBe(200)
    expect([t.raw(), (await t.home()).layout]).toEqual([{ persona: 'ceo', layout: { memo: [0, 0, 5, 6] } }, { memo: [0, 0, 5, 6] }])
    expect((await t.save({ op: 'layout', boxes: { memo: [0, 1, 5, 6] } })).status).toBe(400)
    expect((await t.save({ op: 'card-add', card: card('memo') })).status).toBe(400)
  })
  it('HC45 바로가기의 그림 · 색이 화면 밖에서 바뀌면 기다린다', async () => {
    const go = (over: object) => ({ id: 'go', title: '키워드', source: { kind: 'shortcut', to: 'keywords' }, ...over })
    for (const over of [{ icon: { pic: 'book' } }, { color: 'red' }]) {
      const t = setup()
      await t.save({ op: 'card-add', card: go({}) })
      writeFileSync(t.file, JSON.stringify({ persona: 'ceo', cards: [go(over)] }))
      const shown = (await t.show('go'))!
      expect([shown.check!.state, shown.icon, shown.color, shown.check!.changes.length]).toEqual(['waiting', undefined, undefined, 1])
    }
  })
  it('기본 카드를 처음 고치면 내 카드가 되고, 지우면 기본으로 돌아간다 (배치는 남는다)', async () => {
    const t = setup()
    const own = { ...base.sections.find((s) => s.id === 'keywords')!, title: '요즘 낱말' }
    expect((await t.save({ op: 'card-save', card: own }, { op: 'layout', boxes: { keywords: [0, 0, 6, 3] } })).status).toBe(200)
    expect((await t.show('keywords'))!.title).toBe('요즘 낱말')
    expect((await t.save({ op: 'card-remove', id: 'keywords' })).status).toBe(200)
    expect([(await t.show('keywords'))!.title, t.raw().layout]).toEqual(['최근 고친 키워드', { keywords: [0, 0, 6, 3] }])
  })
})

describe('어떻게 쓰나', () => {
  it('E7 읽은 뒤 · 바꿔 넣기 바로 앞에 파일이 바뀌면 409, 남의 글이 남는다', async () => {
    const t = setup({ file: { persona: 'ceo' } })
    const { seen } = await t.read()
    t.write({ persona: 'ceo', note: '그사이' })
    expect((await t.post('save', { seen, ops: [{ op: 'hide', id: 'costs' }] })).status).toBe(409)
    expect(t.raw().note).toBe('그사이')
    const late = setup({ file: { persona: 'ceo' }, io: { beforeSwap: (f) => f.includes('.confirmed') || writeFileSync(f, '{"persona":"ceo","note":"끼어듦"}') } })
    expect((await late.save({ op: 'hide', id: 'costs' })).status).toBe(409)
    expect([late.raw(), late.temps()]).toEqual([{ persona: 'ceo', note: '끼어듦' }, []])
  })
  it('E7 없던 파일이 그사이 생기면 덮지 않는다 (지문을 견준 뒤에 생겨도)', async () => {
    const t = setup({ io: { link: (_a, b) => { writeFileSync(String(b), '{"persona":"ceo","note":"먼저"}'); return REAL_IO.link(_a, b) } } })
    expect((await t.save({ op: 'hide', id: 'costs' })).status).toBe(409)
    expect([t.raw().note, t.temps()]).toEqual(['먼저', []])
  })
  it('E7 같은 지문으로 저장 둘을 한꺼번에 — 하나만', async () => {
    const t = setup()
    const go = (id: string) => t.post('save', { seen: 'none', ops: [{ op: 'card-add', card: card(id) }] })
    const got = await Promise.all([go('a'), go('b')])
    expect(got.map((r) => r.status).sort()).toEqual([200, 409])
    expect(t.raw().cards.length).toBe(1)
  })
  it('E8 쓰기 · 바꿔 넣기가 실패하면 내 파일이 온전하고 임시 파일이 없다', async () => {
    const boom = () => {
      throw new Error('/mock/secret')
    }
    const half: Io['write'] = (p) => {
      writeFileSync(p, 'half')
      boom()
    }
    for (const io of [{ write: half }, { rename: boom as never }]) {
      const t = setup({ file: { persona: 'ceo', note: '원래' }, io })
      const r = await t.save({ op: 'hide', id: 'costs' })
      expect([r.status, t.raw(), t.temps(), JSON.stringify(r.body).includes('/mock')]).toEqual([409, { persona: 'ceo', note: '원래' }, [], false])
    }
  })
  it('E8 사본만 못 쓰면 내 파일은 저장되고, 그 카드가 확인 안 한 것으로 보인다', async () => {
    const t = setup({ io: { write: (p, d, os) => { if (p.includes('.confirmed')) throw new Error('x'); REAL_IO.write(p, d, os) } } })
    const r = await t.save({ op: 'card-add', card: card() })
    expect([r.status, r.body.confirmed, (await t.show('kiln'))!.check!.state, t.temps()]).toEqual([200, false, 'new', []])
  })
  it('E9 새 폴더 · 파일의 권한. 열려 있던 폴더는 사용자의 정해진 자리면 좁히고, 남이 쓸 수 있으면 · 링크면 거절', async () => {
    const mode = (p: string) => statSync(p).mode & 0o777
    const home = join(tmp(), USER_FOLDER, 'home')
    const t = setup({ dir: home, own: true })
    expect((await t.save({ op: 'card-add', card: card() })).status).toBe(200)
    expect([mode(dirname(home)), mode(home), mode(t.file), mode(dirname(t.copy)), mode(t.copy)]).toEqual([0o700, 0o700, 0o600, 0o700, 0o600])
    for (const [own, before, status, after] of [[true, 0o755, 200, 0o700], [false, 0o755, 200, 0o755], [true, 0o777, 409, 0o777], [true, 0o775, 409, 0o775]] as const) {
      const u = setup({ file: { persona: 'ceo' }, own })
      chmodSync(u.dir, before)
      expect([before, (await u.save({ op: 'hide', id: 'costs' })).status, mode(u.dir)]).toEqual([before, status, after])
    }
    // F4: 폴더가 링크면 읽기는 되고, 화면에서 저장하지 못한다고 말한다
    const real = setup({ file: { persona: 'ceo', note: '진짜' } })
    const link = join(tmp(), 'linked')
    symlinkSync(real.dir, link)
    const l = setup({ dir: link })
    const got = await l.read()
    expect([got.writable, got.why]).toEqual([false, '내 카드 폴더가 링크라 화면에서 저장하지 못한다 — 진짜 폴더로 둔다'])
    expect((await l.save({ op: 'hide', id: 'costs' })).status).toBe(409)
    expect(readdirSync(real.dir)).toEqual(['ceo.json'])
  })
})

describe('넓어졌나 (HC20)', () => {
  const full = (over: Card = {}, source: Card = {}): Any => ({ id: 'a', title: 'a', weight: 'normal', empty: 'a', activity: 'links', source: { ref: 'a', ...src(source) }, ...over })
  const COUNT = { label: '링크', table: 'portal.keyword_links', by: 'linkId', except: { field: 'role', values: ['nav'] }, alive: { field: 'linkId', table: 'portal.links' } }
  const row = (over: Card) => ({ row: { text: 'label', meta: ['updatedAt'], ...over } })
  const waits = (a: Any, b: Any) => changesBetween(a, b).some((c) => c.wait)
  const now = (a: Any, b: Any) => [changesBetween(a, b).length > 0, waits(a, b)]
  const LABEL = { field: 'labelIds', is: 'label', value: '가마' }

  it('E10 바로: 이름 · 글 · 무게 · 영역 · 화면 · 출처 · 세기 이름 · 거름 더함 · 칸과 세기 뺌 · 줄 → 세기 · 자료 → 안내 · 차례', () => {
    for (const [a, b] of [
      ...['title', 'empty', 'note', 'weight', 'area', 'activity'].map((k) => [full(), full({ [k]: 'other' })]),
      [full(), full({}, { ref: 'b' })],
      [full({}, row({ counts: [COUNT] })), full({}, row({ counts: [{ ...COUNT, label: '다른 이름' }] }))],
      [full(), full({}, { filter: [LABEL, { field: 'updatedAt', is: 'week' }] })],
      [full(), full({}, { row: { text: 'label' } })],
      [full({}, row({ counts: [COUNT] })), full()],
      [full(), full({}, { row: undefined, order: undefined, show: 'count' })],
      [full(), full({}, { kind: 'external', table: undefined, filter: undefined, order: undefined, row: undefined })],
      [full(), full({}, { order: ['createdAt'] })],
      [full(), full({}, { row: { text: 'updatedAt', meta: ['label'] } })],
    ]) expect([JSON.stringify(b), ...now(a, b)]).toEqual([JSON.stringify(b), true, false])
    expect(changesBetween(full(), full())).toEqual([])
  })
  it('E10 기다림: 거름의 벌이 바뀜 · 빠짐 · 자료 · 새 칸 · 세기 → 줄 · 안내 → 자료 · 세는 조건 · 바로가기의 갈 곳', () => {
    const go = (to: string) => ({ ...full(), source: { kind: 'shortcut', ref: 'a', to } })
    const none = { kind: 'external', table: undefined, filter: undefined, order: undefined, row: undefined }
    for (const [a, b] of [
      [full(), full({}, { filter: [{ ...LABEL, value: '병원' }] })],
      [full({}, { filter: [{ field: 'updatedAt', is: 'week' }] }), full({}, { filter: [{ field: 'updatedAt', is: 'today' }] })],
      [full({}, { filter: [{ field: 'updatedAt', is: 'week' }] }), full({}, { filter: [{ field: 'createdAt', is: 'week' }] })],
      [full(), full({}, { filter: [] })],
      [full(), full({}, { filter: undefined })],
      [full(), full({}, { table: 'portal.keywords' })],
      [full(), full({}, row({ text: 'url' }))],
      [full(), full({}, row({ label: 'note' }))],
      [full(), full({}, row({ meta: ['updatedAt', 'url'] }))],
      [full({}, { row: undefined, show: 'count' }), full()],
      [full({}, none), full()],
      [full(), full({}, row({ counts: [COUNT] }))],
      [full({}, row({ counts: [COUNT] })), full({}, row({ counts: [{ ...COUNT, alive: undefined }] }))],
      [full({}, row({ counts: [COUNT] })), full({}, row({ counts: [{ ...COUNT, except: undefined }] }))],
      [full({}, row({ counts: [COUNT] })), full({}, row({ counts: [{ ...COUNT, by: 'id' }] }))],
      [full({}, row({ counts: [COUNT] })), full({}, row({ counts: [COUNT, COUNT] }))],
      [go('link:1'), go('link:2')],
      [go('link:1'), go('keywords')],
      [full(), go('link:1')],
      [go('link:1'), full()],
    ]) expect([JSON.stringify(b), waits(a, b)]).toEqual([JSON.stringify(b), true])
  })
  it('E10 모르는 새 칸은 어디에 생기든 기다린다', () => {
    const at: ((v: number) => Any)[] = [
      (v) => full({ brandNew: v }),
      (v) => full({}, { brandNew: v }),
      (v) => full({}, row({ brandNew: v })),
      (v) => full({}, row({ counts: [{ ...COUNT, brandNew: v }] })),
      (v) => full({}, { filter: [{ ...LABEL, brandNew: v }] }),
      (v) => ({ ...full(), source: { kind: 'external', ref: 'a', brandNew: v } }),
    ]
    for (const make of at) expect([JSON.stringify(make(1)), waits(make(1), make(2))]).toEqual([JSON.stringify(make(1)), true])
    expect(waits(full(), full({ brandNew: 1 }))).toBe(true)
    expect(waits(full({ brandNew: 1 }), full())).toBe(true)
  })
  it('사람 말은 안내의 이름으로, 줄은 해석한 선언으로', () => {
    const says = changesBetween(full(), full({}, { filter: [], row: { text: 'label', meta: ['updatedAt', 'note'] } })).map((c) => c.say)
    expect(says).toEqual(['""가마" 레이블이 붙은 것" 조건이 빠짐', '메모 칸이 더 보임'].map((s) => s.replace('""가마"', '""가마"')))
    const lines = changedLines(full(), JSON.parse('{"id":"a","title":"a","weight":"normal","empty":"a","activity":"links","source":{"ref":"a","kind":"table","table":"portal.links","filter":[1],"filter":[],"order":["-updatedAt"],"row":{"text":"label","meta":["updatedAt"]}}}'))
    expect(lines.includes('+ "filter": []')).toBe(true)
    expect(lines.some((l) => l.includes('"1"') || l === '+ 1')).toBe(false)
    expect(changedLines({}, { x: Array.from({ length: 9000 }, (_, i) => i) }).length <= 41).toBe(true)
  })
})

describe('확인 사본', () => {
  const start = async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') }, { op: 'card-add', card: card('b') })
    return t
  }
  const widen = (t: ReturnType<typeof setup>, id = 'b', source: Card = { filter: [] }) => {
    const raw = t.raw()
    t.write({ ...raw, cards: raw.cards.map((c: Card) => (c.id === id ? { ...c, source: { ...c.source, ...source } } : c)) })
  }
  it('E11 B를 파일에서 넓힌 뒤 화면에서 A 저장 · 배치 저장 — B는 여전히 기다린다', async () => {
    const t = await start()
    widen(t)
    expect((await t.save({ op: 'card-save', card: card('a', { title: '고침' }) })).status).toBe(200)
    expect((await t.show('b'))!.check!.state).toBe('waiting')
    const before = readFileSync(t.copy, 'utf8')
    expect((await t.save({ op: 'layout', boxes: { b: [0, 0, 6, 3] } })).status).toBe(200)
    // 배치는 차례 · 자리(place)만 따라가고, 확인한 선언은 그대로
    const cards = (text: string) => Object.values(JSON.parse(text).cards as Record<string, Any>).map((e) => [e.card, e.base])
    expect([(await t.show('b'))!.check!.state, cards(readFileSync(t.copy, 'utf8'))]).toEqual(['waiting', cards(before)])
    expect(t.saved().cards.b.place).toEqual({ at: 1, box: [0, 0, 6, 3] })
  })
  it('E12 조건을 더했다가 다시 빼면 사본과 같아져 바로', async () => {
    const t = await start()
    widen(t, 'b', { filter: [...src().filter, { field: 'updatedAt', is: 'week' }] })
    expect((await t.show('b'))!.check!.state).toBe('changed')
    widen(t, 'b', { filter: src().filter })
    expect((await t.show('b'))!.check).toBe(undefined)
  })
  it('E13 기다리는 동안 그릴 카드는 앞 선언, 새 선언은 pending에만', async () => {
    const t = await start()
    widen(t)
    const b = (await t.show('b'))!
    expect([b.source.filter, b.pending!.source.filter]).toEqual([src().filter, []])
    expect(b.check!.changes).toEqual(['""가마" 레이블이 붙은 것" 조건이 빠짐'])
    expect(b.check!.lines.some((l) => l.startsWith('- ') && l.includes('가마'))).toBe(true)
  })
  it('기본 카드와 같은 id를 파일에서 넓히면 사본이 없어도 기본 카드를 바탕으로 기다린다 (HC21). 되돌리면 기본으로', async () => {
    const t = setup({ file: { persona: 'ceo', cards: [card('team')] } })
    const shown = (await t.show('team'))!
    expect([shown.title, shown.source.kind, shown.check!.state]).toEqual(['팀', 'file', 'waiting'])
    expect((await t.act('revert', 'team')).status).toBe(200)
    expect([t.raw().cards, (await t.show('team'))!.check]).toEqual([[], undefined])
  })
  it('받아들이기는 그 카드만, 되돌리기는 앞 모습으로', async () => {
    const t = await start()
    widen(t, 'a')
    widen(t, 'b')
    expect((await t.act('seen', 'a')).status).toBe(409) // 넓어진 것은 "봤다"로 넘기지 못한다
    expect((await t.act('accept', 'a')).status).toBe(200)
    expect([(await t.show('a'))!.check, (await t.show('b'))!.check!.state]).toEqual([undefined, 'waiting'])
    const back = await t.act('revert', 'b')
    expect([back.status, t.raw().cards[1]]).toEqual([200, card('b')])
    expect((await t.show('b'))!.check).toBe(undefined)
    expect((await t.act('accept', 'b')).status).toBe(409)
    expect((await t.act('revert', 'b')).status).toBe(409)
  })
  it('E14 받아들이기 직전에 파일이 바뀌면 409, 사본 그대로', async () => {
    const t = await start()
    widen(t)
    const { seen } = await t.read()
    const before = readFileSync(t.copy, 'utf8')
    widen(t, 'b', { filter: [], row: { text: 'url' } })
    expect((await t.post('accept', { seen, id: 'b' })).status).toBe(409)
    const u = setup({ dir: t.dir, io: { beforeConfirm: () => writeFileSync(t.file, '{"persona":"ceo"}') } })
    expect((await u.act('accept', 'b')).status).toBe(409)
    expect(readFileSync(t.copy, 'utf8')).toBe(before)
  })
  it('에이전트가 새로 놓은 카드는 바로 보이고 "확인 안 함", 봤다를 누르면 사라진다', async () => {
    const t = await start()
    t.write({ ...t.raw(), cards: [...t.raw().cards, card('c', {}, { filter: [] })] })
    expect((await t.show('c'))!.check).toEqual({ state: 'new', changes: [], lines: [] })
    expect((await t.act('seen', 'c')).status).toBe(200)
    expect((await t.show('c'))!.check).toBe(undefined)
    expect((await t.act('seen', 'c')).status).toBe(409)
  })
  it('감춘 카드가 화면 밖에서 풀리면 감춘 채로 기다린다 — 받아들이기 · 되돌리기', async () => {
    for (const [action, shown] of [['accept', true], ['revert', false]] as const) {
      const t = setup()
      await t.save({ op: 'hide', id: 'costs' })
      t.write({ persona: 'ceo' })
      const home = await t.home()
      expect([home.sections.some((s) => s.id === 'costs'), home.hiddenCards]).toEqual([false, [{ id: 'costs', title: '이번 달 비용', waiting: true }]])
      expect((await t.act(action, 'costs')).status).toBe(200)
      const after = await t.home()
      expect([action, after.sections.some((s) => s.id === 'costs'), (after.hiddenCards ?? []).some((h) => h.waiting)]).toEqual([action, shown, false])
    }
    // 파일이 통째로 없어져도, 화면에서 "다시 놓기"로 풀 수 있다
    const t = setup()
    await t.save({ op: 'hide', id: 'costs' })
    unlinkSync(t.file)
    expect((await t.home()).sections.some((s) => s.id === 'costs')).toBe(false)
    expect((await t.save({ op: 'show', id: 'costs' })).status).toBe(200)
    expect((await t.home()).sections.some((s) => s.id === 'costs')).toBe(true)
  })
  it('화면 밖에서 없어진 카드: 알리고, 되돌리거나 봤다로 치운다', async () => {
    const t = await start()
    t.write({ persona: 'ceo', cards: [card('a')] })
    expect((await t.home()).gone).toEqual([{ id: 'b', title: '카드 b' }])
    expect((await t.act('revert', 'b')).status).toBe(200)
    expect(t.raw().cards.map((c: Card) => c.id)).toEqual(['a', 'b'])
    t.write({ persona: 'ceo', cards: [card('a')] })
    expect((await t.act('seen', 'b')).status).toBe(200)
    expect((await t.home()).gone).toBe(undefined)
  })
  it('확인한 뒤 저장소의 기본 카드가 바뀌면 알린다', async () => {
    const t = setup()
    await t.save({ op: 'card-save', card: { ...base.sections.find((s) => s.id === 'keywords')!, title: '내 낱말' } })
    const next = { ...base, sections: base.sections.map((s) => (s.id === 'keywords' ? { ...s, empty: '새 판의 글' } : s)) }
    const shown = withMyCards(next, pages, t.dir).home.sections.find((s) => s.id === 'keywords')!
    expect([shown.title, shown.check]).toEqual(['내 낱말', { state: 'same', changes: [], lines: [], baseChanged: true }])
    expect((await t.show('keywords'))!.check).toBe(undefined)
  })
  it('E15 사본 없음 · 깨짐 · 링크 · 큰 v · 남의 페르소나: 안내하고 홈은 그려지고, GET은 아무것도 쓰지 않는다', async () => {
    const bad = [undefined, '{', '[]', { v: 2, persona: 'ceo', cards: {}, hidden: [] }, { v: 1, persona: 'parent', cards: {}, hidden: [] }, { v: 1, persona: 'ceo', cards: { a: 1 }, hidden: [] }, 'x'.repeat(65 * 1024)]
    for (const confirmed of bad) {
      const t = setup({ file: { persona: 'ceo', cards: [card('a')] }, confirmed })
      const list = () => readdirSync(t.dir, { recursive: true }).map(String).sort().map((n) => [n, statSync(join(t.dir, n)).mtimeMs])
      const before = list()
      const home = await t.home()
      expect([home.notes!.join().includes(confirmed === undefined ? '내 카드를 아직 확인하지 않았다' : '앞서 확인한 기록을 읽지 못했다'), home.sections.find((s) => s.id === 'a')!.check!.state, home.sections.length]).toEqual([true, 'new', base.sections.length + 1])
      expect(list()).toEqual(before)
    }
    const t = setup({ file: { persona: 'ceo', cards: [card('a')] }, confirmed: '{}' })
    unlinkSync(t.copy)
    writeFileSync(join(t.dir, '.confirmed', 'real'), JSON.stringify({ v: 1, persona: 'ceo', cards: { a: { card: card('a'), base: null } }, hidden: [] }))
    symlinkSync(join(t.dir, '.confirmed', 'real'), t.copy)
    expect((await t.show('a'))!.check!.state).toBe('new')
    expect((await t.save({ op: 'card-save', card: card('a', { title: 'z' }) })).body.confirmed).toBe(false) // 링크인 사본은 덮지 않는다
    expect(lstatSync(t.copy).isSymbolicLink()).toBe(true)
    const newer = setup({ file: { persona: 'ceo' }, confirmed: { v: 2, persona: 'ceo', secret: 1 } })
    expect([(await newer.save({ op: 'hide', id: 'costs' })).body.confirmed, newer.saved().v]).toEqual([false, 2])
  })
  it('E15 사본 안의 카드가 이제 검사를 못 지나면 자리와 까닭만 — 새 카드를 대신 그리지 않는다', async () => {
    const t = setup({ file: { persona: 'ceo', cards: [card('a', {}, { filter: [] })] }, confirmed: { v: 1, persona: 'ceo', cards: { a: { card: card('a', {}, { table: 'portal.received' }), base: null } }, hidden: [] } })
    const a = (await t.show('a'))!
    expect([a.source.kind, a.problems!.length, a.check!.state, a.pending!.source.table]).toEqual(['file', 1, 'waiting', 'portal.links'])
    expect((await t.act('accept', 'a')).status).toBe(200)
    expect((await t.show('a'))!.source.table).toBe('portal.links')
  })
  it('사본에는 날것 카드만 — 자료의 줄 · 주소가 없고, 모르는 열쇠 이름에도 탈이 없다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: { id: 'go', title: '가마', source: { kind: 'shortcut', to: 'link:1' } } }, { op: 'card-add', card: card('constructor') })
    expect(JSON.stringify([t.raw(), t.saved()]).includes('mock.example')).toBe(false)
    expect(Object.keys(t.saved().cards).sort()).toEqual(['constructor', 'go'])
  })
})

describe('바로가기', () => {
  const go = (to: unknown, over: Card = {}) => ({ id: 'go', title: '가마', source: { kind: 'shortcut', to }, ...over })
  it('E17 주소 · 다른 표 · 목록에 없는 화면은 받지 않는다 — 고리 0, 까닭', async () => {
    for (const to of ['javascript:alert(1)', 'data:text/html,x', 'https://evil.example', '//host', '/\\host', '/links/..//host', 'link:0', 'link:01', 'link:1 ', 'link:99999999999999999', 'keyword:1', 'keywords/..', 'keywords?x=1', 'keywords#a', '', '/ceo/keywords', 'nope', 7, undefined]) {
      const t = setup({ file: { persona: 'ceo', cards: [go(to)] } })
      const shown = (await t.show('go'))!
      expect([to, shown.problems!.length > 0, shown.go]).toEqual([to, true, undefined])
      expect([to, (await t.post('save', { seen: (await t.read()).seen, ops: [{ op: 'card-save', card: go(to) }] })).status]).toEqual([to, 400])
    }
    for (const over of [{ activity: 'keywords' }, { source: { kind: 'shortcut', to: 'link:1', url: 'https://a.example' } }, { source: { kind: 'shortcut', to: 'link:1', table: 'portal.links' } }, { source: { kind: 'external', ref: 'a', to: 'link:1' }, empty: 'a' }])
      expect((await setup({ file: { persona: 'ceo', cards: [go('link:1', over)] } }).show('go'))!.problems!.length > 0).toBe(true)
  })
  it('그릴 때마다 다시 판정하고 갈 곳을 싣는다: 웹 = 호스트 · 앱 = 앱 이름 · 화면 · 받은 링크 표시', async () => {
    const shown = async (to: string) => (await setup({ file: { persona: 'ceo', cards: [go(to)] } }).show('go'))!.go
    expect(await shown('link:1')).toEqual({ kind: 'web', href: 'https://mock.example/a', place: 'mock.example' })
    expect(await shown('link:2')).toEqual({ kind: 'web', href: 'https://mock.example/b', place: 'mock.example', received: true })
    expect(await shown('link:5')).toEqual({ kind: 'app', href: 'obsidian://open?vault=mock&file=note', place: 'Obsidian' })
    expect(await shown('keywords')).toEqual({ kind: 'screen', to: 'keywords' })
  })
  it('E17 휴지통 · 없는 번호 · 사용자 이름이 든 주소 · 허용 밖 앱 동작 · 저장된 위험한 주소: 고리 없이 까닭, 고르지도 못한다', async () => {
    for (const id of [3, 4, 6, 7, 99]) {
      const t = setup({ file: { persona: 'ceo', cards: [go(`link:${id}`)] } })
      const to = (await t.show('go'))!.go as { kind: string; why: string }
      expect([id, to.kind, 'href' in to, /mock|user|javascript/.test(to.why)]).toEqual([id, 'none', false, false])
      expect([id, (await t.save({ op: 'card-save', card: go(`link:${id}`) })).status]).toEqual([id, 400])
    }
    expect(goOf(undefined).kind).toBe('none')
  })
  it('갈 곳이 화면 밖에서 바뀌면 앞의 곳을 연 채로 기다린다 (정함 4 (가))', async () => {
    const t = setup()
    expect((await t.save({ op: 'card-add', card: go('link:1') }, { op: 'layout', boxes: { go: [0, 0, 2, 1] } })).status).toBe(200)
    t.write({ ...t.raw(), cards: [go('link:2')] })
    const shown = (await t.show('go'))!
    expect([shown.check!.state, (shown.go as Any).href, shown.pending!.source.to]).toEqual(['waiting', 'https://mock.example/a', 'link:2'])
  })
  it('한 칸까지 작아진다. 받은 링크만 폭 2부터 — API가 최소를 싣고, 자리를 키워 주고, 저장은 거절한다', async () => {
    const t = setup()
    expect((await t.save({ op: 'card-add', card: go('link:1') }, { op: 'layout', boxes: { go: [0, 0, 1, 1] } })).status).toBe(200)
    const plain = (await t.show('go'))!
    expect([plain.title, (plain.go as Any).place, plain.min, (await t.home()).layout]).toEqual(['가마', 'mock.example', undefined, { go: [0, 0, 1, 1] }])
    const no = await t.save({ op: 'card-save', card: go('link:2') })
    expect([no.status, no.body.detail.includes('받은 링크의 바로가기는 폭 2')]).toEqual([400, true])
    expect((await t.save({ op: 'card-save', card: go('link:2') }, { op: 'layout', boxes: { go: [0, 0, 2, 1] } })).status).toBe(200)
    expect((await t.save({ op: 'layout', boxes: { go: [0, 0, 1, 1] } })).status).toBe(400)
    t.write({ ...t.raw(), layout: { go: [11, 0, 1, 1] } })
    expect([(await t.show('go'))!.min, (await t.home()).layout]).toEqual([{ w: 2, h: 1 }, { go: [10, 0, 2, 1] }])
    expect((await t.save({ op: 'card-add', card: go('link:1', { id: 'x', source: { kind: 'shortcut', to: 'link:1', look: 'icon' } }) })).status).toBe(400)
  })
  it('링크를 못 읽어도 홈은 그려진다. 바로가기가 없으면 링크를 읽지 않는다', async () => {
    const asked: number[][] = []
    const homeWith = async (cards: Card[]) => {
      const dir = join(tmp(), 'home')
      mkdirSync(dir)
      writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards }))
      const app = new Hono()
      mountPages(app as never, () => dir, async (ids) => {
        asked.push(ids)
        throw new Error('/mock/secret')
      })
      return ((await (await app.request('/pages?persona=ceo')).json()) as { homes: HomeView[] }).homes[0]
    }
    expect((await homeWith([card()])).sections.length).toBe(base.sections.length + 1)
    expect(asked).toEqual([])
    const home = await homeWith([go('link:1')])
    expect([home.sections.find((s) => s.id === 'go')!.go, home.sections.length]).toEqual([{ kind: 'none', why: '링크를 읽지 못했다', unread: true }, base.sections.length + 1])
  })
  it('HC33 갈무리 보기: 이름 · 갈 곳 · 번호 · 바뀐 글을 가린다', async () => {
    const t = setup({ file: { persona: 'ceo', cards: [go('link:2'), go('link:5', { id: 'app' }), card('team')] } })
    const out = (await t.home()).sections.map(coverMine)
    expect(/mock|가마|Obsidian|link:|카드 team/.test(JSON.stringify(out))).toBe(false)
  })
})

describe('구현 검토에서 찾은 것 (10절 G1 ~ G7 · E19 ~ E23)', () => {
  const F = [{ field: 'note', is: 'empty' }]
  const many = (n: number, over: Card = {}) => Array.from({ length: n }, (_, i) => card(`c${i}`, over, { filter: [] }))
  const go = (to: string, id = 'go') => ({ id, title: '가마', source: { kind: 'shortcut', to } })

  it('E19 · G1 카드 40에서 하나 더하면 400, 바이트 그대로', async () => {
    const t = setup({ file: { persona: 'ceo', cards: many(40) } })
    const before = readFileSync(t.file, 'utf8')
    const r = await t.save({ op: 'card-add', card: card('new') })
    expect([r.status, r.body.detail.includes('41개는 너무 많다'), readFileSync(t.file, 'utf8') === before]).toEqual([400, true, true])
    expect((await t.save({ op: 'card-remove', id: 'c0' }, { op: 'card-add', card: card('new') })).status).toBe(200)
  })
  it('G1 감춤 · 배치 · 크기의 한도도. 이미 넘친 파일은 지우기만 되어 빠져나온다', async () => {
    const ids = Array.from({ length: 40 }, (_, i) => `c${i}`)
    const full = setup({ file: { persona: 'ceo', cards: many(40), hidden: [...ids, ...Array(20).fill('c0')], layout: Object.fromEntries(ids.map((id) => [id, [0, 0, 6, 3]])) } })
    expect((await full.save({ op: 'hide', id: 'costs' })).status).toBe(400)
    const big = setup({ file: { persona: 'ceo', cards: many(36, { note: '가'.repeat(500) }) } })
    expect((await big.save({ op: 'card-add', card: card('x', { note: '가'.repeat(500), empty: '가'.repeat(200) }) }, { op: 'card-add', card: card('y', { note: '가'.repeat(500), empty: '가'.repeat(200) }) }, { op: 'card-add', card: card('z', { note: '가'.repeat(500), empty: '가'.repeat(200) }) })).status >= 400).toBe(true)
    const over = setup({ file: { persona: 'ceo', cards: many(43) } })
    const got = await over.read()
    expect([got.writable, got.removeOnly, got.cards.length]).toEqual([false, true, 43])
    expect((await over.save({ op: 'card-add', card: card('new') })).status).toBe(409)
    expect((await over.save({ op: 'card-remove', id: 'c0' }, { op: 'hide', id: 'costs' })).status).toBe(409)
    expect((await over.save({ op: 'card-remove', id: 'c0' })).status).toBe(200) // 아직 넘치지만 줄었다
    expect((await over.save({ op: 'card-remove', id: 'c1' }, { op: 'card-remove', id: 'c2' })).status).toBe(200)
    expect([(await over.read()).writable, (await over.home()).problems]).toEqual([true, undefined])
  })
  it('G1 한 줄로 빽빽한 큰 파일: 들여쓰면 넘쳐도 빈칸 없이 저장된다', async () => {
    const t = setup({ file: { persona: 'ceo', cards: many(30), x: Array.from({ length: 14_000 }, () => 1) } })
    expect((await t.save({ op: 'card-remove', id: 'c0' })).status).toBe(200)
    expect([t.raw().cards.length, readFileSync(t.file).length < HOME_FILE_MAX]).toEqual([29, true])
  })
  it('E20 · G2 좁혀 확인한 기본 카드를 파일에서 지우면(카드만 · 파일 전체) 좁힌 카드를 그리고 기다린다', async () => {
    const own = { ...base.sections.find((s) => s.id === 'keywords')!, source: { ...base.sections.find((s) => s.id === 'keywords')!.source, filter: F } }
    for (const [how, action] of [['card', 'accept'], ['card', 'revert'], ['file', 'accept'], ['file', 'revert']] as const) {
      const t = setup()
      await t.save({ op: 'card-save', card: own })
      if (how === 'card') t.write({ persona: 'ceo', cards: [] })
      else unlinkSync(t.file)
      const shown = (await t.show('keywords'))!
      expect([how, shown.source.filter, shown.check!.state, (await t.home()).gone]).toEqual([how, F, 'waiting', undefined])
      expect(withMyCards(base, pages, t.dir).waiting.length).toBe(1)
      expect((await t.save({ op: 'card-save', card: own })).status).toBe(409)
      expect((await t.act(action, 'keywords')).status).toBe(200)
      const after = (await t.show('keywords'))!
      expect([action, after.source.filter, after.check]).toEqual([action, action === 'accept' ? undefined : F, undefined])
    }
    // 이름만 바꿔 둔 것이 빠지면 넓어지지 않으므로 바로 기본으로, 알리기만
    const t = setup()
    await t.save({ op: 'card-save', card: { ...base.sections.find((s) => s.id === 'keywords')!, title: '내 낱말' } })
    t.write({ persona: 'ceo' })
    expect([(await t.show('keywords'))!.title, (await t.home()).gone]).toEqual(['최근 고친 키워드', [{ id: 'keywords', title: '내 낱말' }]])
  })
  it('E21 · G3 기다리는 카드에 card-save · 지웠다 더하기는 409, 사본 그대로. 감추기 · 배치 · 지우기는 된다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') })
    t.write({ persona: 'ceo', cards: [card('a', {}, { filter: [] })] })
    const before = readFileSync(t.copy, 'utf8')
    const wide = (await t.read()).cards[0]
    expect((await t.save({ op: 'card-save', card: { ...wide, title: '이름만' } })).status).toBe(409)
    expect((await t.save({ op: 'card-remove', id: 'a' }, { op: 'card-add', card: wide })).status).toBe(409)
    expect(readFileSync(t.copy, 'utf8')).toBe(before)
    expect((await t.save({ op: 'layout', boxes: { a: [0, 0, 6, 3] } }, { op: 'hide', id: 'a' })).status).toBe(200)
    expect(withMyCards(base, pages, t.dir).waiting.length).toBe(1)
    expect((await t.save({ op: 'card-remove', id: 'a' })).status).toBe(200)
  })
  it('E22 · G4 기다리는 바로가기의 새 갈 곳은 글로만. 열 수 없는 곳은 받아들이지 못한다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: go('link:1') })
    const to = async (next: string) => {
      t.write({ persona: 'ceo', cards: [go(next)] })
      return (await t.show('go'))!
    }
    const shown = await to('link:2')
    expect(shown.pendingGo).toEqual({ kind: 'web', place: 'mock.example', received: true })
    expect(JSON.stringify(shown).includes('mock.example/b')).toBe(false)
    expect((await to('link:5')).pendingGo).toEqual({ kind: 'app', place: 'Obsidian' })
    expect((await to('keywords')).pendingGo).toEqual({ kind: 'screen', to: 'keywords' })
    expect((await to('link:3')).pendingGo!.kind).toBe('none')
    expect((await t.act('accept', 'go')).status).toBe(409)
    expect(/mock|가마/.test(JSON.stringify(coverMine(await to('link:2'))))).toBe(false)
    expect((await t.act('accept', 'go')).status).toBe(200)
  })
  it('E23 · G5 감춤 앞에 60개를 끼워도 · G6 파일이 깨져도 사용자가 감춘 카드는 감춘 채로', async () => {
    const t = setup()
    await t.save({ op: 'hide', id: 'costs' })
    t.write({ persona: 'ceo', hidden: [...Array(60).fill('team'), 'costs'] })
    const home = await t.home()
    expect([home.sections.some((s) => s.id === 'costs'), home.hiddenCards!.find((h) => h.id === 'costs')!.waiting]).toEqual([false, true])
    t.write('{ "persona": ')
    const broken = await t.home()
    expect([broken.sections.some((s) => s.id === 'costs'), broken.sections.some((s) => s.id === 'team'), broken.problems!.length]).toEqual([false, true, 1])
  })
  it('꼭 2 되돌리기: 화면 밖에서 더 작은 꼴에 맞춘 자리는 앞 모습의 최소로 키운다. 기다리는 동안의 배치도', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') }, { op: 'layout', boxes: { a: [0, 0, 3, 2] } })
    t.write({ persona: 'ceo', cards: [{ id: 'a', title: 'a', source: { kind: 'table', table: 'portal.keywords', show: 'count' } }], layout: { a: [10, 0, 2, 2] } })
    expect([(await t.show('a'))!.check!.state, (await t.home()).layout]).toEqual(['waiting', { a: [9, 0, 3, 2] }])
    expect([(await t.act('revert', 'a')).status, t.raw().layout, t.raw().cards]).toEqual([200, { a: [9, 0, 3, 2] }, [card('a')]])
  })
  it('꼭 3 지운 것이 틀린 카드여도 · 링크가 그사이 휴지통에 가도 직전 저장을 되돌린다 — 바이트까지', async () => {
    const text = '{\n\t"persona": "ceo", "f": 1.0,\n\t"cards": [{"id":"bad","title":"틀림","source":{"fliter":1}}, {"id":"go","title":"가마","source":{"kind":"shortcut","to":"link:3"}}]\n}\n'
    for (const id of ['bad', 'go']) {
      const t = setup({ file: text })
      const r = await t.save({ op: 'card-remove', id })
      expect([id, r.status, r.body.undo, (await t.read()).undo]).toEqual([id, 200, true, true])
      expect((await t.post('undo', { seen: r.body.seen })).status).toBe(200)
      expect(readFileSync(t.file, 'utf8')).toBe(text)
      expect((await t.post('undo', { seen: (await t.read()).seen })).status).toBe(409) // 한 번만
    }
  })
  it('꼭 4 지우기 → 되돌리기로는 넓어진 선언이 확인되지 않는다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') })
    t.write({ persona: 'ceo', cards: [card('a', {}, { filter: [] })] })
    const copy = readFileSync(t.copy, 'utf8')
    const r = await t.save({ op: 'card-remove', id: 'a' })
    await t.post('undo', { seen: r.body.seen })
    expect([(await t.show('a'))!.check!.state, readFileSync(t.copy, 'utf8')]).toEqual(['waiting', copy])
    const back = await t.act('revert', 'a')
    await t.post('undo', { seen: back.body.seen })
    expect((await t.show('a'))!.check!.state).toBe('waiting')
    await t.act('accept', 'a')
    expect((await t.post('undo', { seen: (await t.read()).seen })).status).toBe(200) // 받아들이기도 되돌린다
    expect((await t.show('a'))!.check!.state).toBe('waiting')
  })
  it('되돌리기는 파일이나 사본이 그 뒤에 바뀌면 안 된다. 없던 파일로 되돌리면 지우지 않고 비운다', async () => {
    const t = setup()
    const first = await t.save({ op: 'hide', id: 'costs' })
    expect((await t.post('undo', { seen: 'none' })).status).toBe(409)
    expect((await t.post('undo', { seen: first.body.seen })).status).toBe(200)
    expect([t.raw(), t.saved().hidden, (await t.home()).sections.length]).toEqual([{ persona: 'ceo' }, [], base.sections.length])
    await t.save({ op: 'hide', id: 'costs' })
    t.write({ ...t.raw(), note: '그사이' })
    expect([(await t.read()).undo, (await t.post('undo', { seen: (await t.read()).seen })).status, t.raw().note]).toEqual([false, 409, '그사이'])
    const u = setup()
    const r = await u.save({ op: 'card-add', card: card('a') })
    writeFileSync(u.copy, '{}')
    expect((await u.post('undo', { seen: r.body.seen })).status).toBe(409)
  })
  it('G7 페이지 스키마를 읽는 것도 길의 try 안 — 오류 답에 경로가 없다', async () => {
    const route = readFileSync(join(ROOT, 'apps/core-api/src/home/route.ts'), 'utf8')
    const post = route.slice(route.indexOf("app.post('/home/:persona/:action'"))
    expect([route.split('loadPages()').length, post.indexOf('try {') < post.indexOf('loadPages()')]).toEqual([2, true])
  })
  it('기다리느라 앞 모습으로 그리는 카드가 lead면 다른 카드를 lead로 저장하지 못한다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a', { weight: 'lead' }) })
    t.write({ persona: 'ceo', cards: [card('a', {}, { filter: [] })] })
    expect((await t.save({ op: 'card-add', card: card('b', { weight: 'lead' }) })).status).toBe(400)
    expect((await t.save({ op: 'card-add', card: card('b') })).status).toBe(200)
  })
  it('내 파일이 저장되면 사본도 늘 저장된다 — 큰 카드로 한도까지', async () => {
    const t = setup({ file: { persona: 'ceo' } })
    let n = 0
    for (; n < 41; n++) {
      const r = await t.save({ op: 'card-add', card: card(`big-${n}`, { title: '가'.repeat(100), note: '가'.repeat(390) }) })
      if (r.status !== 200) break
      expect([n, r.body.confirmed]).toEqual([n, true])
    }
    expect([n > 30, (await t.home()).sections.filter((s) => s.check).length, readFileSync(t.copy, 'utf8').includes('\n  ')]).toEqual([true, 0, false])
  }, 30_000)
  it('read의 writable은 저장과 같은 판정. 깊이 겹친 파일도 까닭으로', async () => {
    const deep = `{"persona":"ceo","cards":[{"id":"a","x":${'['.repeat(20_000)}${']'.repeat(20_000)}}]}`
    for (const [text, ok] of [['{"persona":"ceo"}', true], ['{"persona":"ceo","cards":{}}', false], ['{"persona":"ceo","hidden":1}', false], ['{"persona":"ceo","layout":[]}', false], ['{"persona":"ceo","x":1e999}', false], [deep, false]] as const) {
      const t = setup({ file: text })
      const got = await t.post('read')
      expect([text.slice(0, 30), got.status, got.body.writable, typeof got.body.why]).toEqual([text.slice(0, 30), 200, ok, ok ? 'undefined' : 'string'])
      expect((await t.save({ op: 'hide', id: 'costs' })).status).toBe(ok ? 200 : 409)
    }
  })
  it('화면 밖에서 없어진 카드를 되돌리면 차례 · 배치도 제자리', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') }, { op: 'card-add', card: card('b') }, { op: 'card-add', card: card('c') })
    await t.save({ op: 'layout', boxes: { b: [3, 1, 6, 4] } })
    t.write({ persona: 'ceo', cards: [card('a'), card('c')] })
    expect((await t.act('revert', 'b')).status).toBe(200)
    expect([t.raw().cards.map((c: Card) => c.id), t.raw().layout]).toEqual([['a', 'b', 'c'], { b: [3, 1, 6, 4] }])
  })
  it('같은 id가 파일에 둘이면 하나를 지워도 나머지를 확인한 것으로 치지 않는다', async () => {
    const t = setup({ file: { persona: 'ceo', cards: [card('a'), card('a', {}, { filter: [] })] } })
    await t.save({ op: 'card-remove', id: 'a' })
    expect((await t.show('a'))!.check!.state).toBe('new')
  })
  it('쓰다 만 임시 파일은 우리 꼴이고 오래된 것만 치운다', async () => {
    const t = setup({ file: { persona: 'ceo' } })
    const [old, fresh, other] = [`.${'a'.repeat(18)}.tmp`, `.${'b'.repeat(18)}.tmp`, '.mine.tmp']
    for (const n of [old, fresh, other]) writeFileSync(join(t.dir, n), 'x')
    for (const n of [old, other]) utimesSync(join(t.dir, n), 1, 1)
    await t.save({ op: 'hide', id: 'costs' })
    expect(t.temps().sort()).toEqual([fresh, other].sort())
  })
  it('같은 뜻은 같은 것으로: 레이블 이름의 대소문자 · 빈칸 · 풀어 쓴 한글, 같은 거름 둘, except.values의 차례', () => {
    const at = (filter: unknown[], values = ['a', 'b']): Any => ({ id: 'a', title: 'a', weight: 'normal', empty: 'a', source: { kind: 'table', ref: 'a', table: 'portal.links', filter, row: { text: 'label', counts: [{ label: 'x', table: 'portal.keyword_links', by: 'linkId', except: { field: 'role', values } }] } } })
    const label = (value: string) => ({ field: 'labelIds', is: 'label', value })
    for (const [a, b] of [[at([label('Kiln 가마')]), at([label(' kiln  가마'.normalize('NFD'))])], [at(F), at([...F, ...F])], [at([...F, ...F]), at(F)], [at(F), at(F, ['b', 'a', 'a'])]]) expect(changesBetween(a, b).filter((c) => c.wait)).toEqual([])
    expect(changesBetween(at(F), at(F, ['a'])).some((c) => c.wait)).toBe(true)
  })
})

describe('저장 직전의 파일 (E24 · HC34 ~ HC39)', () => {
  const kept = (t: ReturnType<typeof setup>) => (existsSync(join(t.dir, '.backups')) ? readdirSync(join(t.dir, '.backups')).sort() : [])
  const NAME = /^ceo-\d{8}T\d{9}Z-[0-9a-f]{8}\.json$/
  it('저장 직전의 바이트 그대로, 0700 · 0600. 파일이 없던 때 · 바뀐 것이 없을 때 · 확인만 할 때 · 실패한 저장은 남기지 않는다', async () => {
    const t = setup()
    await t.save({ op: 'hide', id: 'costs' })
    expect(kept(t)).toEqual([])
    const text = '{ "persona": "ceo",\t"hidden": ["costs"], "f": 1.0 }'
    t.write(text)
    await t.save({ op: 'hide', id: 'costs' })
    await t.save({ op: 'hide', id: 'nope' })
    expect(kept(t)).toEqual([])
    const r = await t.save({ op: 'hide', id: 'team' })
    const [name] = kept(t)
    const mode = (p: string) => statSync(p).mode & 0o777
    expect([kept(t).length, NAME.test(name), readFileSync(join(t.dir, '.backups', name), 'utf8')]).toEqual([1, true, text])
    expect([mode(join(t.dir, '.backups')), mode(join(t.dir, '.backups', name))]).toEqual([0o700, 0o600])
    expect(JSON.stringify([r.body, t.logs, await t.home(), await t.read()]).includes('.backups') || JSON.stringify([r.body, t.logs]).includes(name)).toBe(false)
    t.write({ ...t.raw(), cards: [card('new')] })
    await t.act('seen', 'new')
    expect(kept(t).length).toBe(1)
  })
  it('남기지 못하면 저장하지 않는다: 쓰기 실패 · 링크 폴더 · 남이 쓸 수 있는 폴더', async () => {
    const text = '{"persona":"ceo"}'
    const broken = setup({ file: text, io: { write: (p, d, os) => { if (p.includes('.backups')) { writeFileSync(p, 'half'); throw new Error('x') } REAL_IO.write(p, d, os) } } })
    const linked = setup({ file: text })
    const elsewhere = tmp()
    symlinkSync(elsewhere, join(linked.dir, '.backups'))
    const open = setup({ file: text })
    mkdirSync(join(open.dir, '.backups'))
    chmodSync(join(open.dir, '.backups'), 0o777)
    for (const t of [broken, linked, open]) {
      const r = await t.save({ op: 'hide', id: 'costs' })
      expect([r.status, r.body.detail, readFileSync(t.file, 'utf8'), t.temps(), existsSync(t.copy)]).toEqual([409, '저장 직전의 파일을 남기지 못해 저장하지 않았다', text, [], false])
    }
    expect([kept(broken), readdirSync(elsewhere)]).toEqual([[], []])
  })
  it('페르소나마다 최근 20개. 남의 이름 꼴 · 다른 페르소나 · 폴더는 지우지 않는다', async () => {
    const t = setup({ file: { persona: 'ceo' } })
    const at = join(t.dir, '.backups')
    mkdirSync(at, { mode: 0o700 })
    const others = ['mine.json', 'ceo-20200101T000000000Z-aaaaaaaa.json.bak', 'parent-20200101T000000000Z-aaaaaaaa.json', 'ceo-old.json']
    for (const n of others) writeFileSync(join(at, n), 'x')
    mkdirSync(join(at, 'ceo-20200101T000000001Z-aaaaaaaa.json'))
    for (let i = 0; i < 21; i++) writeFileSync(join(at, `ceo-20200102T0000000${String(i).padStart(2, '0')}Z-aaaaaaaa.json`), 'x')
    await t.save({ op: 'hide', id: 'costs' })
    const left = kept(t)
    for (const n of others) expect([n, left.includes(n)]).toEqual([n, true])
    const ours = left.filter((n) => NAME.test(n) && statSync(join(at, n)).isFile())
    expect([ours.length <= 20, ours.some((n) => !n.startsWith('ceo-2020')), left.includes('ceo-20200101T000000001Z-aaaaaaaa.json')]).toEqual([true, true, true])
  })
  it('손으로 되살리면 넓어진 카드는 여전히 기다린다', async () => {
    const t = setup({ file: { persona: 'ceo', cards: [card('a', {}, { filter: [] })] } })
    await t.save({ op: 'card-save', card: card('a') })
    writeFileSync(t.file, readFileSync(join(t.dir, '.backups', kept(t)[0])))
    expect((await t.show('a'))!.check!.state).toBe('waiting')
  })
})

describe('다시 검토에서 찾은 것', () => {
  it('사본을 쓰는 사이 바깥이 고친 파일은 되돌리기가 덮지 않는다 — 저장 · 받아들이기 · 봤다', async () => {
    const outside = '{"persona":"ceo","note":"바깥"}'
    for (const action of ['save', 'accept', 'seen'] as const) {
      const first = setup()
      await first.save({ op: 'card-add', card: card('a') })
      if (action === 'accept') first.write({ persona: 'ceo', cards: [card('a', {}, { filter: [] })] })
      if (action === 'seen') first.write({ persona: 'ceo', cards: [card('a'), card('new')] })
      const t = setup({ dir: first.dir, io: { write: (p, d, os) => { REAL_IO.write(p, d, os); if (p.includes('.confirmed')) writeFileSync(first.file, outside) } } })
      const r = action === 'save' ? await t.save({ op: 'hide', id: 'costs' }) : await t.act(action, action === 'accept' ? 'a' : 'new')
      expect([action, r.status]).toEqual([action, 200])
      const now = await t.read()
      expect([action, now.undo, (await t.post('undo', { seen: now.seen })).status, readFileSync(t.file, 'utf8')]).toEqual([action, false, 409, outside])
    }
  })
  it('바뀐 것이 없는 저장은 되돌릴 것이 없다 — 그 앞의 저장을 되돌리지 않는다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') }, { op: 'hide', id: 'costs' })
    const before = readFileSync(t.file, 'utf8')
    const same = await t.save({ op: 'hide', id: 'costs' })
    expect([same.status, same.body.undo, (await t.read()).undo]).toEqual([200, false, false])
    expect([(await t.post('undo', { seen: same.body.seen })).status, readFileSync(t.file, 'utf8')]).toEqual([409, before])
  })
  it('시계가 뒤로 가도 방금 남긴 파일은 지우지 않는다', async () => {
    const t = setup({ file: { persona: 'ceo', note: '직전' } })
    const at = join(t.dir, '.backups')
    mkdirSync(at, { mode: 0o700 })
    for (let i = 0; i < 20; i++) writeFileSync(join(at, `ceo-29990101T0000000${String(i).padStart(2, '0')}Z-aaaaaaaa.json`), 'x')
    await t.save({ op: 'hide', id: 'costs' })
    const names = readdirSync(at)
    expect([names.length, names.some((n) => readFileSync(join(at, n), 'utf8').includes('직전'))]).toEqual([20, true])
  })
})

describe('링크 화면에서 갈 곳이 바뀜 (정할 것 7 (나) · HC44)', () => {
  const go = (title = '가마') => ({ id: 'go', title, source: { kind: 'shortcut', to: 'link:1' } })
  const url = LINKS[0].url
  afterAll(() => void (LINKS[0].url = url))
  it('다른 사이트 · 앱이면 새 곳을 열되 알린다. 같은 호스트의 다른 길은 아니다. 봤다 · 저장으로 지운다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: go() })
    expect(/mock\.example/.test(readFileSync(t.copy, 'utf8'))).toBe(false)
    LINKS[0].url = 'https://mock.example/other/path'
    expect((await t.show('go'))!.check).toBe(undefined)
    for (const [next, place] of [['https://other.example/', 'other.example'], ['obsidian://open?vault=mock&file=note', 'Obsidian']]) {
      LINKS[0].url = next
      const shown = (await t.show('go'))!
      expect([(shown.go as Any).place, shown.check]).toEqual([place, { state: 'same', changes: [], lines: [], goChanged: true }])
      await t.save({ op: 'hide', id: 'costs' }, { op: 'layout', boxes: { go: [0, 0, 2, 1] } }) // 다른 것을 저장해도 남는다
      expect((await t.show('go'))!.check!.goChanged).toBe(true)
      expect((await t.act('seen', 'go')).status).toBe(200)
      expect((await t.show('go'))!.check).toBe(undefined)
      expect((await t.act('seen', 'go')).status).toBe(409)
    }
    LINKS[0].url = url
    await t.save({ op: 'card-save', card: go('새 이름') })
    expect((await t.show('go'))!.check).toBe(undefined)
  })
  it('앞 모습으로 되돌릴 때는 새 갈 곳을 본 것으로 치지 않는다', async () => {
    LINKS[0].url = url
    const t = setup()
    await t.save({ op: 'card-add', card: go() })
    t.write({ persona: 'ceo', cards: [{ ...go(), source: { kind: 'shortcut', to: 'link:5' } }] })
    LINKS[0].url = 'https://other.example/'
    expect((await t.show('go'))!.check).toMatchObject({ state: 'waiting', goChanged: true })
    await t.act('revert', 'go')
    expect((await t.show('go'))!.check).toEqual({ state: 'same', changes: [], lines: [], goChanged: true })
    LINKS[0].url = url
  })
})

describe('무작위 — 작은 크기로', () => {
  const dice = (start: number) => {
    let seed = start
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]
    return { rnd, pick, some: <T>(a: readonly T[], n: number): T[] => [...a].sort(() => rnd() - 0.5).slice(0, n) }
  }
  it('모두 되거나 모두 안 됨 · 저장 뒤 못 읽는 파일 0 · 남의 카드가 안 사라짐 · 되돌리기는 앞 바이트 (40장 안팎까지)', async () => {
    const { rnd, pick } = dice(11)
    const ids = ['a', 'b', 'd', 'keywords', 'costs', 'decisions']
    const make = (id: string): Card => card(id, { ...(rnd() < 0.2 ? { weight: 'lead' } : {}), note: String(Math.floor(rnd() * 99)) }, rnd() < 0.2 ? { row: undefined, order: undefined, show: 'count' } : rnd() < 0.15 ? { fliter: 1 } : rnd() < 0.5 ? { filter: [] } : {})
    const op = (): unknown => {
      const id = pick(ids)
      return pick([{ op: 'card-add', card: make(id) }, { op: 'card-save', card: make(id) }, { op: 'card-remove', id }, { op: 'hide', id }, { op: 'show', id }, { op: 'layout', boxes: { [id]: rnd() < 0.2 ? null : [Math.floor(rnd() * 6), 0, 1 + Math.floor(rnd() * 5), 2] } }])
    }
    const count = { ok: 0, no: 0, undo: 0, full: 0 }
    for (let q = 0; q < 24; q++) {
      const filler = q % 3 === 0 ? Array.from({ length: 37 + (q % 5) }, (_, i) => card(`f${i}`)) : []
      const t = setup(filler.length ? { file: { persona: 'ceo', cards: filler } } : {})
      for (let i = 0; i < 12; i++) {
        if (rnd() < 0.3) {
          // 화면 밖의 고침
          const raw = existsSync(t.file) ? t.raw() : { persona: 'ceo' }
          raw.cards ??= []
          const how = Math.floor(rnd() * 4)
          if (how === 0) raw.cards = raw.cards.slice(1)
          if (how === 1) raw.cards.push(make(pick(ids)))
          if (how === 2) delete raw.hidden
          if (how === 3) raw.cards = raw.cards.map((c: Card) => (rnd() < 0.3 ? make(c.id) : c))
          mkdirSync(t.dir, { recursive: true, mode: 0o700 })
          t.write({ ...raw, zz: { q: Math.floor(rnd() * 9) } })
        }
        const before = existsSync(t.file) ? readFileSync(t.file, 'utf8') : null
        const home = JSON.stringify((await t.home()).sections)
        const was = readHomeFile(t.dir, 'ceo')
        const ops = Array.from({ length: 1 + Math.floor(rnd() * 3) }, op) as Any[]
        const r = await t.save(...ops)
        const after = existsSync(t.file) ? readFileSync(t.file, 'utf8') : null
        if (r.status !== 200) {
          count.no++
          expect([r.status === 500, after === before]).toEqual([false, true])
          continue
        }
        count.ok++
        const now = readHomeFile(t.dir, 'ceo')
        if (now.state === 'bad') expect([was.state, !!now.over]).toEqual(['bad', true]) // 이미 넘친 파일을 줄이는 중일 때만
        const [x, y] = [before, after].map((v) => (v === null ? {} : JSON.parse(v)) as Any)
        if ((x.cards ?? []).length >= 38) count.full++
        const touched = new Set(ops.map((o) => o.card?.id ?? o.id))
        for (const c of x.cards ?? []) if (!touched.has(c.id)) expect((y.cards ?? []).some((d: Card) => JSON.stringify(d) === JSON.stringify(c))).toBe(true)
        expect(y.zz).toEqual(x.zz)
        for (const id of new Set(ops.filter((o) => o.card).map((o) => o.card.id))) {
          const last = ops.filter((o) => o.card?.id === id || (o.op === 'card-remove' && o.id === id)).at(-1)
          const shown = (await t.home()).sections.find((s) => s.id === id)
          if (last.card && shown) expect([shown.problems, shown.check]).toEqual([undefined, undefined])
        }
        if (rnd() < 0.4 && r.body.undo) {
          count.undo++
          expect((await t.post('undo', { seen: r.body.seen })).status).toBe(200)
          if (before !== null) expect(readFileSync(t.file, 'utf8')).toBe(before)
          expect(JSON.stringify((await t.home()).sections)).toBe(home)
        }
      }
    }
    expect([count.ok > 40, count.no > 40, count.undo > 10, count.full > 5]).toEqual([true, true, true, true])
  }, 60_000)
  it('놓친 넓어짐 0 — 지어낸 줄로 실제로 드러나는 것과 견준다', () => {
    const { rnd, pick, some } = dice(7)
    const fields: Record<string, string[]> = { 'portal.links': ['id', 'url', 'label', 'labelIds', 'note', 'createdAt', 'updatedAt'], 'portal.keywords': ['id', 'term', 'expansion', 'note', 'labelIds', 'createdAt', 'updatedAt'] }
    const filter = () => pick([{ field: 'labelIds', is: 'label', value: pick(['가마', '병원', ' 가마 ']) }, { field: 'updatedAt', is: pick(['today', 'week']) }, { field: 'createdAt', is: 'week' }, { field: 'note', is: 'empty' }, { field: 'labelIds', is: 'empty' }])
    const count = (t: string) => ({ label: pick(['x', 'y']), table: 'portal.keyword_links', by: pick(['linkId', 'keywordId']), ...(rnd() < 0.5 ? { except: { field: 'role', values: some(['nav', 'home', 'saved'], 1 + Math.floor(rnd() * 2)) } } : {}), ...(rnd() < 0.5 ? { alive: t === 'portal.links' ? { field: 'keywordId', table: 'portal.keywords' } : { field: 'linkId', table: 'portal.links' } } : {}) })
    const make = (): Any => {
      const k = rnd()
      if (k < 0.1) return { kind: 'external', ref: 'r' }
      if (k < 0.2) return { kind: 'shortcut', to: pick(['link:1', 'link:2', 'keywords']) }
      const table = pick(Object.keys(fields))
      const s: Any = { kind: 'table', table, filter: Array.from({ length: Math.floor(rnd() * 3) }, filter) }
      if (rnd() < 0.25) return { ...s, show: 'count' }
      const row: Any = { text: pick(fields[table]), meta: some(fields[table], Math.floor(rnd() * 4)) }
      if (rnd() < 0.3) row.label = pick(fields[table])
      if (rnd() < 0.3) row.counts = Array.from({ length: 1 + Math.floor(rnd() * 2) }, () => count(table))
      return { ...s, row, order: [pick(['', '-']) + pick(fields[table])] }
    }
    const near = (s: Any): Any => {
      const m = structuredClone(s)
      if (m.kind !== 'table') return make()
      const how = Math.floor(rnd() * 6)
      if (how === 0) m.filter = m.filter.slice(1)
      if (how === 1) m.filter = [...m.filter, filter()].slice(0, 2)
      if (how === 2 && m.row) m.row.meta = some(fields[m.table], 2)
      if (how === 3 && m.row) delete m.row.label
      if (how === 4 && m.row) m.row.counts = rnd() < 0.5 ? undefined : [count(m.table)]
      if (how === 5) return { kind: 'table', table: m.table, filter: m.filter, show: 'count' }
      return JSON.parse(JSON.stringify(m))
    }
    const filled = (s: Any) => {
      const r = layer(base, pages, { state: 'ok', raw: { persona: 'ceo', cards: [{ id: 'a', title: 't', empty: 'e', source: s }] }, print: '' })
      return r.cardProblems.get('a')!.length ? null : r.home.sections.find((x) => x.id === 'a')!
    }
    const rows = Array.from({ length: 64 }, (_, i) => ({ id: i, note: i & 1 ? 'x' : '', label: [i & 2 ? '가마' : '', i & 4 ? '병원' : ''].filter(Boolean), updated: i & 8 ? (i & 16 ? 'today' : 'week') : 'old', created: i & 32 ? 'week' : 'old' }))
    const pass = (r: (typeof rows)[number], f: Any) =>
      f.is === 'label' ? r.label.includes(f.value.trim()) : f.is === 'empty' ? (f.field === 'note' ? r.note === '' : !r.label.length) : f.field === 'updatedAt' ? (f.is === 'today' ? r.updated === 'today' : r.updated !== 'old') : r.created === 'week'
    const exposed = (s: Any): Set<string> => {
      if (s.kind === 'shortcut') return new Set([`go:${s.to}`])
      if (s.kind !== 'table') return new Set()
      return new Set(
        rows.filter((r) => (s.filter ?? []).every((f: Any) => pass(r, f))).flatMap((r) => [
          `${s.table}|${r.id}`,
          ...(s.row ? [s.row.text, s.row.label, ...(s.row.meta ?? [])].filter(Boolean).map((k) => `${s.table}|${r.id}|${k}`) : []),
          ...(s.row?.counts ?? []).map((c: Any) => `${s.table}|${r.id}|${JSON.stringify([c.table, c.by, c.except && [c.except.field, [...c.except.values].sort()], c.alive])}`),
        ]),
      )
    }
    let seen = 0
    let wide = 0
    for (let i = 0; i < 3000; i++) {
      const a = make()
      const b = rnd() < 0.7 ? near(a) : make()
      const [fa, fb] = [filled(a), filled(b)]
      if (!fa || !fb) continue
      seen++
      const was = exposed(a)
      if (![...exposed(b)].some((x) => !was.has(x))) continue
      wide++
      expect([JSON.stringify([a, b]), changesBetween(fa, fb).some((c) => c.wait)]).toEqual([JSON.stringify([a, b]), true])
    }
    expect([seen > 1000, wide > 500]).toEqual([true, true])
  }, 60_000)
  it('한도의 수가 바뀌면 이 시험도 본다', () => expect(HOME_LIMITS.cards).toBe(40))
})

describe('새 카드의 id (새 9-11)', () => {
  const links = { kind: 'table', table: 'portal.links' } as const
  it('종류 + 여섯 글자. 줄은 자료 이름의 뒤쪽, 세기는 count, 바로가기는 shortcut', () => {
    for (const [source, re] of [[links, /^links-/], [{ ...links, show: 'count' as const }, /^count-/], [{ kind: 'shortcut' as const }, /^shortcut-/], [{ kind: 'table' as const, table: 'parent.recipe_ingredients' }, /^recipe-ingredients-/]] as const) {
      const id = newCardId(source, [])
      expect([id, re.test(id), /-[a-hjkmnp-tv-z2-9]{6}$/.test(id), CARD_ID_RE.test(id)]).toEqual([id, true, true, true])
    }
  })
  it('치우치지 않는다: 바이트 256가지를 고르게 주면 서른 글자가 같은 수로. 240부터는 버린다', () => {
    let next = 0
    const count = new Map<string, number>()
    const even = (b: Uint8Array) => b.forEach((_, i) => (b[i] = next++ % 256))
    for (let i = 0; i < 2560; i++) for (const ch of newCardId(links, [], even).slice(-6)) count.set(ch, (count.get(ch) ?? 0) + 1)
    expect(count.size).toBe(30)
    const turns: number[][] = [[250, 240, 255], [0, 1, 2, 3, 4, 5]]
    expect(newCardId(links, [], (b) => { b.fill(255); b.set(turns.shift() ?? []) })).toBe('links-abcdef')
  })
  it('쓰인 id면 다시 뽑는다', () => {
    const turns = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1]]
    expect(newCardId(links, ['links-aaaaaa'], (b) => b.set(turns.shift()!))).toBe('links-bbbbbb')
  })
  it('read가 쓰인 id를 모두 싣는다 — 기본 · 카드 · 감춤 · 배치 · 확인 사본', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('was-here') }, { op: 'hide', id: 'costs' })
    t.write({ persona: 'ceo', cards: [card('now-here')], hidden: ['ghost-a'], layout: { 'ghost-b': [0, 0, 1, 1] } })
    const { ids } = await t.read()
    for (const id of [...base.sections.map((s) => s.id), 'was-here', 'now-here', 'ghost-a', 'ghost-b']) expect([id, ids.includes(id)]).toEqual([id, true])
  })
})

describe('새지 않나', () => {
  it('E18 터미널에는 동작과 결과 낱말만, 오류 답에 경로가 없다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('secret-id', { title: '비밀 이름' }) })
    await t.save({ op: 'card-add', card: card('secret-id') })
    t.write({ ...t.raw(), cards: [card('secret-id', { title: '비밀 이름' }, { filter: [] })] })
    await t.act('accept', 'secret-id')
    const bad = setup({ place: { dir: '/dev/null/home', own: false } })
    const r = await bad.post('save', { seen: 'none', ops: [{ op: 'hide', id: 'costs' }] })
    expect([r.status, /dev|null|Users|var/.test(JSON.stringify(r.body))]).toEqual([409, false])
    expect(t.logs).toEqual(['홈 저장: save 됨', '홈 저장: save 안 됨 409', '홈 저장: accept 됨'])
    expect(/비밀|secret|가마|\//.test([...t.logs, ...bad.logs].join())).toBe(false)
  })
  it('HC24 schema:check가 쓰는 낱말: 기다리는 카드와 까닭', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') }, { op: 'hide', id: 'costs' })
    t.write({ persona: 'ceo', cards: [card('a', {}, { filter: [] })] })
    const { waiting, problems } = withMyCards(base, pages, t.dir)
    expect([waiting.length, waiting[0].startsWith('카드 "a" — '), problems]).toEqual([2, true, []])
  })
  it('내 파일을 옮겨도 사본이 남아 있으면 임시 파일 · 다른 이름이 생기지 않는다', async () => {
    const t = setup()
    await t.save({ op: 'card-add', card: card('a') })
    renameSync(t.file, join(tmp(), 'moved.json'))
    await t.home()
    expect([readdirSync(t.dir), readdirSync(join(t.dir, '.confirmed'))]).toEqual([['.confirmed'], ['ceo.json']])
  })
})
