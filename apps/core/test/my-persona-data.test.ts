// 만든 페르소나에 이어진 자료 — 서버 쪽 (이슈 #21 걸음 3, docs/security/security-persona-create.md PC16 ~ PC19): 홈 카드의 저장 · 켜 둔 홈의 알림 · 상황 · 선택지 · 문서 서버의 글.
// 모두 시험마다 새로 만든 임시 폴더와 지어낸 것이다. 화면 쪽은 my-persona-links.test.ts
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { homeLive } from '../../core-api/src/home/live'
import { mountHome } from '../../core-api/src/home/route'
import { mountPages } from '../../core-api/src/pages'
import personasPart from '../../core-api/src/parts/personas'
import situationsPart from '../../core-api/src/parts/situations'
import { originsOf, SITES } from '../../core-api/src/site'
import { MINE, personaText } from '../../docs-server/.vitepress-react/theme/persona'
import type { Db } from '../../../packages/db/src/client'
import { cleanLens } from '../../../packages/db/src/cue'
import { isLivePersona } from '../../../packages/db/src/persona-file'
import { MY_PERSONA_ID } from '../../../schemas/my-persona-schema'
import { checkPageSchema } from '../../../schemas/page-schema'
import keywordsPage from '../../../schemas/pages/ceo/keywords.json'
import linksPage from '../../../schemas/pages/ceo/links.json'

// 페르소나 폴더를 여는 호출을 센다. 하는 일은 그대로다
const opened = vi.hoisted(() => [] as string[])
vi.mock('node:fs', async (load) => {
  const real = await load<typeof import('node:fs')>()
  const counted = <F extends (...a: never[]) => unknown>(f: F) => ((...a: Parameters<F>) => (opened.push(String(a[0])), f(...a))) as F
  return { ...real, readdirSync: counted(real.readdirSync), openSync: counted(real.openSync) }
})

const ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'my-persona-data-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const [A, B, GONE, WRONG, NONE] = ['p-7f3k2a9c', 'p-aaaaaaaa', 'p-bbbbbbbb', 'p-cccccccc', 'p-dddddddd']
const S = 's-aaaaaa'
const MARK = '표식이름'
const DELETED = '2026-12-02T03:04:05Z'
let n = 0
let at = { home: '', personas: '', situations: '' }
const put = (dir: string, id: string, v: object | string) => writeFileSync(join(dir, `${id}.json`), typeof v === 'string' ? v : JSON.stringify(v))
const persona = (id: string, over: object = {}) => put(at.personas, id, { id, label: `${MARK} ${id}`, ...over })
const situation = (id: string, over: object = {}) => put(at.situations, id, { id, kind: 'situation', label: '지어낸 상황', draws: ['writer'], ...over })
beforeEach(() => {
  const root = join(TMP, String(n++))
  at = { home: join(root, 'home'), personas: join(root, 'personas'), situations: join(root, 'situations') }
  for (const d of [root, at.personas, at.situations]) mkdirSync(d, { mode: 0o700 })
  vi.stubEnv('MADELEINE_PERSONAS_DIR', at.personas)
  vi.stubEnv('MADELEINE_SITUATIONS_DIR', at.situations)
  persona(A)
  persona(B)
  persona(GONE, { deleted: DELETED })
  put(at.personas, WRONG, `{ "label": "${MARK}", `)
})
afterEach(() => void vi.unstubAllEnvs())

// 서버(server.ts)와 같은 차례로 두 묶음을 이어 붙인다
const none = { select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ groupBy: async () => [] }) }) }) }) } as unknown as Db
function setup() {
  const live = () => made.personas!()
  const site = { id: 'team', pressed: () => null, livePersona: (id: unknown) => isLivePersona(null, id) || (live() as unknown[]).includes(id) } as const
  const made = personasPart.open(none, site)
  const own = situationsPart.open(none, site)
  const app = new Hono().basePath('/api')
  const origins = originsOf(SITES.team)
  mountHome(app as never, { placeOf: () => ({ dir: at.home, own: false }), origins, readLinks: async () => [], personas: live, situations: own.situations, draws: own.draws, log: () => undefined })
  mountPages(app as never, () => at.home, async () => [], undefined, own.draws)
  own.mount(app as never)
  const post = async (path: string, body: unknown) => {
    const r = await app.request(`/api${path}`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: [...origins][0], 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const text = await r.text()
    return { status: r.status, text, body: JSON.parse(text) }
  }
  const get = async (path: string) => (await app.request(`/api${path}`, { headers: { 'sec-fetch-site': 'same-origin' } })).text()
  const save = async (id: string, ...ops: unknown[]) => post(`/home/${id}/save`, { seen: (await post(`/home/${id}/read`, {})).body.seen ?? 'none', ops })
  return { post, get, save, live }
}
const card = (over: object = {}, source: object = {}) => ({ id: 'links-k3f9tq', title: '지어낸 카드', source: { kind: 'table', table: 'portal.links', order: ['-updatedAt'], row: { text: 'label' }, ...source }, ...over })
const add = (c: object = card()) => ({ op: 'card-add', card: c })

describe('홈 카드 저장 (PC16)', () => {
  it('지금 있는 만든 페르소나의 홈에 저장하고, 읽는 길에 그 카드가 선다', async () => {
    const t = setup()
    const r = await t.save(A, add())
    expect([r.status, JSON.parse(readFileSync(join(at.home, `${A}.json`), 'utf8')).persona]).toEqual([200, A])
    const { homes } = JSON.parse(await t.get(`/pages?persona=${A}`))
    expect(homes[0].sections.map((s: { id: string; problems?: string[] }) => [s.id, s.problems])).toEqual([['links-k3f9tq', undefined], ['keywords', undefined], ['links', undefined]])
    expect((await t.post(`/home/${A}/undo`, { seen: r.body.seen })).status).toBe(200)
    expect(JSON.parse(readFileSync(join(at.home, `${A}.json`), 'utf8')).cards ?? []).toEqual([])
  })
  it('없는 · 지운 · 틀린 · 꼴 밖의 id는 모든 동작에서 404이고 만들어진 파일이 0이다', async () => {
    const t = setup()
    const got: number[] = []
    for (const id of [GONE, WRONG, NONE, 'p-7f3k2a9', 'P-7F3K2A9C', 'trader'])
      for (const action of ['read', 'save', 'accept', 'revert', 'seen', 'undo']) got.push((await t.post(`/home/${id}/${action}`, { seen: 'none', ops: [add()], id: 'links-k3f9tq' })).status)
    expect([new Set(got), existsSync(at.home)]).toEqual([new Set([404]), false])
  })
  it('켠 뒤에 만들고 지운 것도 그때그때 본다. 앱에 든 홈을 저장할 때는 페르소나 폴더를 열지 않는다', async () => {
    const t = setup()
    persona(NONE)
    persona(A, { deleted: DELETED })
    expect([(await t.save(NONE, add())).status, (await t.save(A, add())).status]).toEqual([200, 404])
    opened.length = 0
    expect([(await t.save('director', add())).status, opened.some((p) => p.startsWith(at.personas))]).toEqual([200, false])
  })
  it('만든 페르소나의 홈에도 카드의 검사가 그대로다: 다른 페르소나의 자료 · 상황 거름 · 끌어오기는 받지 않는다', async () => {
    const t = setup()
    for (const source of [{ table: 'parent.meals', row: { text: 'menu' } }, { table: 'portal.received', row: { text: 'text' } }, { filter: [{ field: 'situationIds', is: 'situation' }] }, { of: 'writer' }]) expect([source, (await t.save(A, add(card({}, source)))).status]).toEqual([source, 400])
    expect(existsSync(at.home)).toBe(false)
  })
})

describe('켜 둔 홈의 알림 (PC16)', () => {
  it('만든 페르소나의 카드 파일이 바뀌면 home {} 하나가 온다. 꼴 밖의 이름은 오지 않고, 페르소나 폴더는 보지 않는다', async () => {
    mkdirSync(at.home, { recursive: true })
    const looked: string[] = []
    const live = homeLive(() => [at.home, at.situations], { readdir: (d) => (looked.push(d), readdir(d)), lstat: (f) => (looked.push(f), lstat(f)) })
    const app = new Hono().basePath('/api')
    live.mount({ get: (p: string, b: never) => app.get(p, b) } as never)
    const reader = (await app.request('/api/home/stream')).body!.getReader()
    let text = ''
    void (async () => {
      const dec = new TextDecoder()
      for (let r = await reader.read(); !r.done; r = await reader.read()) text += dec.decode(r.value)
    })()
    await vi.waitFor(() => expect(looked.length).toBeGreaterThan(1), { timeout: 3000 })
    put(at.home, 'p-7f3k2a9', {})
    await new Promise((r) => setTimeout(r, 1500))
    expect(text).not.toContain('event: home')
    put(at.home, A, { persona: A })
    await vi.waitFor(() => expect(text).toContain('event: home'), { timeout: 4000 })
    await reader.cancel()
    expect([text.split('event: home\ndata: {}\n').length - 1, text.includes(A), looked.some((p) => p.startsWith(at.personas))]).toEqual([1, false, false])
  }, 15_000)
})

describe('상황 (PC17)', () => {
  it('만든 페르소나에서 상황을 만든다. from이 지운 · 틀린 · 없는 것이면 400이고 파일이 생기지 않는다', async () => {
    const t = setup()
    const r = await t.post('/situations', { label: '새 상황', from: A })
    expect([r.status, r.text.includes(MARK), JSON.parse(readFileSync(join(at.situations, `${r.body.id}.json`), 'utf8')).draws]).toEqual([201, false, [A]])
    for (const from of [GONE, WRONG, NONE, S, 'nobody', '', null, [A]]) expect([from, (await t.post('/situations', { label: '새 상황', from })).status]).toEqual([from, 400])
    expect(readdirSync(at.situations).length).toBe(1)
  })
  it('그 페르소나를 있음 · 지움 · 틀림 · 파일 없음 · 폴더 없음으로 바꿔도 상황의 수가 같고, 읽는 동안 페르소나 폴더를 열지 않는다', async () => {
    const t = setup()
    situation(S, { draws: [A, 'writer'] })
    situation('s-bbbbbb', { draws: [A] })
    const seen: [number, number][] = []
    const look = async () => {
      opened.length = 0
      const { situations, problems } = JSON.parse(await t.get('/situations'))
      seen.push([situations.length, problems.length])
      expect(opened.some((p) => p.startsWith(at.personas))).toBe(false)
    }
    await look()
    persona(A, { deleted: DELETED })
    await look()
    put(at.personas, A, '{')
    await look()
    unlinkSync(join(at.personas, `${A}.json`))
    await look()
    rmSync(at.personas, { recursive: true })
    await look()
    expect(seen).toEqual(Array(5).fill([2, 0]))
  })
  it('꼴이 틀린 id는 여전히 까닭이다', async () => {
    for (const [i, d] of ['p-7f3k2a9', 'P-7F3K2A9C', 'nobody', 's-bbbbbb'].entries()) situation(`s-aaaaa${i}`, { draws: [d] })
    const { situations, problems } = JSON.parse(await setup().get('/situations'))
    expect([situations.length, problems.length]).toEqual([0, 4])
  })
  it('만든 페르소나를 끌어온 상황의 홈이 고쳐지고, 카드가 끌어오는 것은 앱에 든 페르소나뿐이다', async () => {
    const t = setup()
    situation(S, { draws: [A] })
    expect((await t.save(S, add(card({}, { of: A })))).status).toBe(400)
    const meals = { of: 'parent', table: 'parent.meals', order: ['date'], row: { text: 'menu' } }
    expect((await t.save(S, add(card({ id: 'meals-k3f9tq' }, meals)))).status).toBe(200)
    expect(JSON.parse(readFileSync(join(at.situations, `${S}.json`), 'utf8')).draws).toEqual([A, 'parent'])
  })
})

describe('"보이는 페르소나" (PC18)', () => {
  it('서버의 답에 만든 이름이 없고, 칸에는 화면이 채운다는 표지만 있다', async () => {
    const t = setup()
    await t.save(A, add())
    const texts = [await t.get('/pages'), await t.get(`/pages?persona=${A}`), await t.get('/pages?persona=ceo')]
    expect([texts.map((x) => x.includes(MARK)), texts[0].includes(A)]).toEqual([[false, false, false], false])
    for (const page of [keywordsPage, linksPage]) expect(page.cells.find((c) => c.key === 'lens')!.options).toBe('personas')
  })
  it('페이지 스키마의 검사: personas는 checkbox-group에만, 다른 글은 받지 않는다', () => {
    const lens = (over: object) => checkPageSchema({ ...linksPage, cells: linksPage.cells.map((c) => (c.key === 'lens' ? { ...c, ...over } : c)) })
    expect([lens({}), lens({ options: 'people' }).length, lens({ type: 'select' }).length]).toEqual([[], 1, 1])
  })
  it('서버는 값의 꼴만 본다 — 지웠거나 못 읽는 페르소나도 그대로 저장된다', () => {
    expect(cleanLens([A, GONE, 'ceo'])).toEqual({ ok: true, lens: [A, GONE, 'ceo'] })
  })
})

describe('문서 서버 (PC19)', () => {
  it('만든 페르소나면 "내 페르소나"로 적는다. 꼴은 앱의 것과 같다', () => {
    expect([A, 'ceo', 'p-7f3k2a9', null].map(personaText)).toEqual(['내 페르소나', '페르소나 ceo', '페르소나 p-7f3k2a9', '페르소나 없음'])
    expect(MINE.source).toBe(MY_PERSONA_ID.source)
  })
  it('문서 서버의 코드는 /api/personas를 부르지 않는다', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (['node_modules', 'dist', 'cache', '.temp'].includes(e.name) ? [] : e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|tsx|mjs|js)$/.test(e.name) ? [join(dir, e.name)] : []))
    const files = walk(join(ROOT, 'apps/docs-server'))
    expect([files.length > 5, files.filter((f) => readFileSync(f, 'utf8').includes('/api/personas'))]).toEqual([true, []])
  })
})

describe('pnpm schema:check', () => {
  it('만든 페르소나의 카드 파일도 검사한다. 이름은 말하지 않고, 그 페르소나가 없으면 한 줄 알린다', () => {
    mkdirSync(at.home, { recursive: true })
    const go = () => {
      const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts')], { env: { PATH: process.env.PATH, HOME: TMP, CLAUDECODE: '1', MADELEINE_HOME_DIR: at.home, MADELEINE_SITUATIONS_DIR: at.situations, MADELEINE_PERSONAS_DIR: at.personas }, encoding: 'utf8' })
      return { code: r.status, out: r.stdout + r.stderr }
    }
    unlinkSync(join(at.personas, `${WRONG}.json`))
    situation(S, { draws: [A, GONE] })
    put(at.home, A, { persona: A, cards: [card()] })
    put(at.home, GONE, { persona: GONE })
    const ok = go()
    expect([ok.code, ok.out.includes('내 카드 파일 2개'), ok.out.includes(`✓ ${A}.json  카드 1`), ok.out.includes(`만든 페르소나가 없다 — "${GONE}.json"`), ok.out.includes(MARK)]).toEqual([0, true, true, true, false])
    put(at.home, A, { persona: A, cards: [card({}, { table: 'parent.meals', row: { text: 'menu' } })] })
    const bad = go()
    expect([bad.code, bad.out.includes(`내 카드 ${A}.json: `)]).toEqual([1, true])
  }, 60_000)
})
