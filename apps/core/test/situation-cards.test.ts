// 상황의 홈 고치기 (이슈 #196 걸음 4-1, docs/spec/spec-situations.md 5-4절, docs/security/security-situations.md SI15 · SI16).
// 저장은 실제 길(mountHome · mountPages)을 임시 폴더에 붙여 부르고, 상황도 임시 폴더의 지어낸 파일이다. 사용자의 폴더 · DB에는 닿지 않는다
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { isHomeWrite } from '../../core-api/src/home/gate.ts'
import { mountHome } from '../../core-api/src/home/route.ts'
import { mountPages } from '../../core-api/src/pages.ts'
import { situationStatesOf } from '../../core-api/src/situations.ts'
import type { HomeView } from '../../../schemas/home-cards.ts'
import { situationHome } from '../../../schemas/situation-home.ts'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>, timeout?: number) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/s-aaaaaa', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
const { createElement: h, useState } = await import('../node_modules/react/index.js') as Any
const { MemoryRouter } = await import('react-router') as Any
const { act, cleanup, fireEvent, render, waitFor } = await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js') as Any
const { HomeBoard } = await import('../src/widgets/persona-home/ui/HomeBoard') as Any
const { fileOnly, seeCard, seeOf, startSource, withSee } = await import('../src/widgets/persona-home/model/decl')

const ROOT = new URL('../../..', import.meta.url).pathname
const ORIGIN = 'http://127.0.0.1:43999'
const [OPEN, AWAY, GONE, BROKEN, DIGIT] = ['s-aaaaaa', 's-bbbbbb', 's-cccccc', 's-dddddd', '2026-7f3k2a']
const MARK = '표식이름'
const HELD = { field: 'situationIds', is: 'situation' }
const KILN = { field: 'labelIds', is: 'label', value: '가마' }
const WEEK = { field: 'updatedAt', is: 'week' }

let root = ''
let dir = ''
let sit = ''
let app: Any
const text = (at: string) => readFileSync(join(dir, at), 'utf8')
const file = (id = OPEN) => JSON.parse(text(`${id}.json`))
const write = (v: object, id = OPEN) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ persona: id, ...v }))
const situation = (id: string, over: object | string = {}) => writeFileSync(join(sit, `${id}.json`), typeof over === 'string' ? over : JSON.stringify({ id, kind: 'situation', label: MARK, draws: ['ceo'], ...over }))
const GOOD = { 'sec-fetch-site': 'same-origin', origin: ORIGIN, 'content-type': 'application/json' }
const post = async (id: string, action: string, body: object = {}) => {
  const r = await app.request(`/api/home/${id}/${action}`, { method: 'POST', headers: GOOD, body: JSON.stringify(body) })
  return { status: r.status as number, body: (await r.json()) as Any }
}
const save = async (id: string, ...ops: object[]) => post(id, 'save', { seen: (await post(id, 'read')).body.seen, ops })
const act1 = async (action: string, id: string) => post(OPEN, action, { seen: (await post(OPEN, 'read')).body.seen, id })
const pagesOf = async (id: string) => (await (await app.request(`/api/pages?persona=${id}`)).json()) as { pages: Any[]; borrowed: Any[]; homes: HomeView[] }
const homeOf = async (id = OPEN) => (await pagesOf(id)).homes[0]
const base = (id: string) => structuredClone(situationHome(OPEN).sections.find((s) => s.id === id)!) as Any

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'situation-cards-'))
  dir = join(root, 'home')
  sit = join(root, 'sit')
  for (const d of [dir, sit]) mkdirSync(d, { mode: 0o700 })
  situation(OPEN)
  situation(DIGIT)
  situation(AWAY, { away: '2026-12-01' })
  situation(GONE, { away: '2026-12-01', deleted: '2026-12-02T03:04:05Z' })
  situation(BROKEN, '{')
  app = new Hono().basePath('/api')
  mountPages(app, () => dir)
  mountHome(app, { placeOf: () => ({ dir, own: false }), origins: new Set([ORIGIN]), readLinks: async () => [], situations: situationStatesOf(() => sit), log: () => {} })
  G.fetch = async (url: string, init: Any = {}) => (url.startsWith('/api/data/portal.labels') ? new Response(JSON.stringify([{ id: 1, name: '가마', color: 'blue' }, { id: 2, name: '물레', color: 'red' }]), { headers: { 'content-type': 'application/json' } }) : app.request(`${ORIGIN}${url}`, { method: init.method, body: init.body, headers: { ...init.headers, 'sec-fetch-site': 'same-origin', origin: ORIGIN } }))
  G.ResizeObserver = G.window.ResizeObserver = class { observe() {} disconnect() {} }
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1052 })
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  Element.prototype.getAnimations = () => []
  Element.prototype.scrollIntoView = () => {}
  G.matchMedia = window.matchMedia = (() => ({ matches: true })) as Any
})
afterEach(() => {
  cleanup()
  rmSync(root, { recursive: true, force: true })
})

describe('저장하는 길 (SI15)', () => {
  it('숫자로 시작하는 이름은 상황 id의 꼴일 때만. 소문자로 시작하는 것은 전과 같다', () => {
    const ok = (name: string) => isHomeWrite('POST', `/api/home/${name}/save`)
    expect(['ceo', 'student-middle', OPEN, DIGIT, '7-7f3k2a'].map(ok)).toEqual([true, true, true, true, true])
    expect(['7', '7ceo', '2026', '2026-', '2026-7f3k2', '2026-7F3K2A', '-7f3k2a', '../s-aaaaaa', '', `${'1'.repeat(40)}-7f3k2a`].map(ok)).toEqual(Array(10).fill(false))
    expect(isHomeWrite('GET', `/api/home/${OPEN}/save`)).toBe(false)
  })
  it('없는 · 지운 · 틀린 파일의 id는 404이고 아무 파일도 생기지 않는다', async () => {
    for (const id of ['s-zzzzzz', GONE, BROKEN, 'nope', '2026-zzzzzz'])
      for (const action of ['read', 'save', 'accept', 'undo']) expect([id, action, await post(id, action, action === 'read' ? {} : { seen: 'none', ...(action === 'save' ? { ops: [{ op: 'hide', id: 'links' }] } : {}) })]).toEqual([id, action, { status: 404, body: { detail: '없는 길' } }])
    expect(readdirSync(dir)).toEqual([])
  })
  it('쓰는 중 · 치워 둔 상황은 제 파일에만 쓴다. persona 칸은 상황 id이고 이름은 어디에도 없다', async () => {
    for (const id of [OPEN, AWAY, DIGIT]) {
      const r = await save(id, { op: 'layout', boxes: { links: [6, 2, 6, 4] } })
      expect([id, r.status, file(id)]).toEqual([id, 200, { persona: id, layout: { links: [6, 2, 6, 4] } }])
    }
    expect(readdirSync(dir).filter((n) => !n.startsWith('.')).sort()).toEqual([DIGIT, OPEN, AWAY].map((id) => `${id}.json`).sort())
    await save(OPEN, { op: 'card-save', card: { ...base('links'), title: '고친 이름' } })
    const all = [text(`${OPEN}.json`), text(`.confirmed/${OPEN}.json`)]
    expect(all.some((t) => t.includes(MARK))).toBe(false)
    expect(existsSync(join(dir, 'ceo.json'))).toBe(false)
  })
  it('옮기고 저장하고 되돌린다', async () => {
    const before = await homeOf()
    const done = await save(OPEN, { op: 'layout', boxes: { document: [6, 0, 6, 6], links: [0, 0, 6, 4], keywords: [0, 4, 6, 2] } })
    expect((await homeOf()).layout).toEqual({ document: [6, 0, 6, 6], links: [0, 0, 6, 4], keywords: [0, 4, 6, 2] })
    expect([done.body.undo, (await post(OPEN, 'undo', { seen: done.body.seen })).status]).toEqual([true, 200])
    const { seen: _, ...after } = await homeOf()
    const { seen: _b, ...was } = before
    expect(after).toEqual(was)
  })
})

describe('카드가 이을 수 있는 것 (SI16)', () => {
  const problems = async (card: object) => {
    write({ cards: [{ id: 'x', title: 'X', ...card }] })
    const home = await homeOf()
    expect(home.sections.map((s) => s.id)).toEqual(['x', 'document', 'links', 'keywords']) // 그 카드만 까닭이 된다
    expect(home.sections.slice(1).some((s) => s.problems)).toBe(false)
    return home.sections[0].problems ?? []
  }
  const note = { kind: 'file', ref: '안내' }
  it('갈 화면은 다섯뿐이다. 바로가기도 같다', async () => {
    for (const activity of ['/received', '/services', '/sessions', '/memo', '/settings', 'services', '/links/1', '/document/', '/document/../x']) expect([activity, (await problems({ source: note, empty: '없다', activity })).length > 0]).toEqual([activity, true])
    expect((await problems({ source: note, empty: '없다', activity: '/services' }))[0]).toBe('activity: "/services"은 상황의 화면이 아니다 — 쓸 수 있는 것: /links · /keywords · /trash')
    for (const activity of ['', '/links', '/keywords', '/trash', `/document/${OPEN}`]) expect([activity, await problems({ source: note, empty: '없다', activity })]).toEqual([activity, []])
    for (const to of ['/received', '/services', '/memo', 'links']) expect([to, (await problems({ source: { kind: 'shortcut', to } })).length]).toEqual([to, 1])
    for (const to of ['/links', '/keywords', '/trash']) expect([to, await problems({ source: { kind: 'shortcut', to } })]).toEqual([to, []])
  })
  it('자료는 링크와 키워드 둘. 닫힌 자료 · 페르소나의 자료 · 코드가 그리는 카드는 거절', async () => {
    const row = { text: 'label' }
    for (const table of ['portal.received', 'portal.local_services', 'writer.books', 'parent.meals', 'portal.members']) expect([table, (await problems({ source: { kind: 'table', table, row } })).length > 0]).toEqual([table, true])
    for (const table of ['issue-turns', 'local-services']) expect([table, (await problems({ source: { ...note, table }, empty: '없다' })).length > 0]).toEqual([table, true])
    expect(await problems({ source: { kind: 'table', table: 'portal.keywords', show: 'count' } })).toEqual([])
  })
  it('거름 situation은 상황의 홈의 situationIds에서만. 레이블과 함께 적어도 틀린 것이 아니다', async () => {
    const of = (filter: object[], table = 'portal.links') => problems({ source: { kind: 'table', table, filter, row: { text: table === 'portal.links' ? 'label' : 'term' } } })
    expect([await of([HELD]), await of([HELD], 'portal.keywords'), await of([HELD, KILN]), await of([HELD, WEEK])]).toEqual([[], [], [], []])
    expect([(await of([{ ...HELD, field: 'labelIds' }])).length, (await of([{ ...HELD, value: OPEN }])).length]).toEqual([1, 1])
    writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [{ id: 'x', title: 'X', source: { kind: 'table', table: 'portal.links', filter: [HELD], row: { text: 'label' } } }] }))
    expect((await homeOf('ceo')).sections.find((s) => s.id === 'x')!.problems![0]).toContain('상황의 홈에서만')
  })
})

describe('화면 밖에서 고친 파일', () => {
  const all = () => ({ ...base('links'), source: { ...base('links').source, filter: undefined } })
  it('담긴 것 → 전부는 기다린다. 앞 모습을 그리고, 받아들이면 넓어지고 되돌리면 돌아온다', async () => {
    write({ cards: [all()] })
    const card = async () => (await homeOf()).sections.find((s) => s.id === 'links')!
    const waits = await card()
    expect([waits.check?.state, waits.check?.changes, waits.source.filter]).toEqual(['waiting', ['"이 상황에 담긴 것" 조건이 빠짐'], [HELD]])
    expect((await act1('revert', 'links')).status).toBe(200)
    expect([(await card()).check, (await card()).source.filter]).toEqual([undefined, [HELD]])
    write({ cards: [all()] })
    expect((await act1('accept', 'links')).status).toBe(200)
    expect([(await card()).check, (await card()).source.filter]).toEqual([undefined, undefined])
  })
  it('레이블로 바꾼 것도 기다리고, 레이블을 더한 것은 바로 보인다', async () => {
    const state = async (filter: object[]) => {
      write({ cards: [{ ...base('links'), source: { ...base('links').source, filter } }] })
      const c = (await homeOf()).sections.find((s) => s.id === 'links')!
      return [c.check?.state, c.source.filter]
    }
    expect(await state([KILN])).toEqual(['waiting', [HELD]])
    expect(await state([HELD, KILN])).toEqual(['new', [HELD, KILN]])
  })
})

describe('보일 것 (순수 함수)', () => {
  const source = (...filter: object[]) => ({ ...startSource('portal.links'), ...(filter.length ? { filter } : {}) }) as Any
  it('셋 가운데 하나만 남기고 때는 그대로 둔다', () => {
    expect([[], [HELD], [KILN], [HELD, KILN]].map((f) => seeOf(source(...f)))).toEqual(['all', 'held', 'label', 'both'])
    for (const from of [[WEEK], [HELD, WEEK], [WEEK, KILN]]) {
      const got = (see: Any) => [...(withSee(source(...from), see).filter ?? [])].sort((a, b) => (a.is < b.is ? 1 : -1))
      expect([got('held'), got({ label: '가마' }), got('all')]).toEqual([[WEEK, HELD], [WEEK, KILN], [WEEK]])
    }
    expect([withSee(source(HELD, KILN), 'held').filter, withSee(source(KILN, HELD), { label: '물레' }).filter, withSee(source(HELD, KILN), 'all').filter]).toEqual([[HELD], [{ ...KILN, value: '물레' }], undefined])
  })
  it('새 카드는 담긴 것에서. 페르소나의 새 카드에는 없다. 담긴 것은 "글에서만 고치는 것"이 아니다', () => {
    expect([startSource('portal.keywords', true).filter, startSource('portal.keywords').filter]).toEqual([[HELD], undefined])
    expect(fileOnly({ id: 'x', title: 'X', source: source(HELD, KILN) }, [])).toEqual([])
  })
  it('기본 카드를 넓히면 "담긴 것"을 말하는 글이 빠지고, 돌아오면 처음 글과 같다. 사람이 적은 글은 남는다', () => {
    const raw = base('links')
    const wide = seeCard(raw, withSee(raw.source, 'all'), raw)
    expect([wide.empty, wide.source.ref]).toEqual([undefined, undefined])
    expect(seeCard(wide, withSee(wide.source, 'held'), raw)).toEqual(raw)
    const mine = { ...raw, empty: '내 글' }
    expect(seeCard(mine, withSee(mine.source, 'all'), mine).empty).toBe('내 글')
  })
})

async function open() {
  const first = await pagesOf(OPEN)
  const put: Any = {}
  let read: string[] = []
  function Screen() {
    const [view, setView] = useState(first.homes[0])
    const [covered, setCovered] = useState(false)
    put.covered = setCovered
    return h(HomeBoard, {
      persona: OPEN, personaName: MARK, view, sections: view.sections, sectionsOf: (v: HomeView) => v.sections, pages: first.borrowed, screens: [], focus: false, covered,
      hrefOf: (a: string) => a,
      renderRows: (s: Any, _fit: number, show: Any) => (read.push(`${s.id} ${JSON.stringify(s.source.filter ?? '전부')}`), show({ status: 'ready', rows: [], count: 0, at: new Date(0) })),
      getLinks: async () => [], getKeywords: async () => [],
      reload: async () => { const next = await homeOf(); setView(next); return next },
      onDirty: () => {}, discards: 0, asked: null, ready: true,
    } as Any)
  }
  const ui = render(h(MemoryRouter, null, h(Screen)))
  const $ = (s: string) => ui.container.querySelector(s) as Any
  const click = async (s: string) => { if (!$(s)) throw new Error(`없음: ${s}`); await act(async () => void fireEvent.click($(s))) }
  const submit = async () => act(async () => void fireEvent.submit($('dialog form')))
  const see = async (v: string) => click(`dialog input[value="${v}"]`)
  const pick = async (id: string) => { for (let n = 0; n < 2; n++) await act(async () => void fireEvent.keyDown($(`[data-handle="${id}"]`), { key: 'Enter' })) }
  const begin = async () => { await click('[data-begin]'); await waitFor(() => expect(!!$('[data-finish]')).toBe(true)) }
  const finish = async () => { await click('[data-finish]'); await waitFor(() => expect(!!$('[data-begin]')).toBe(true)) }
  const reads = () => { const got = [...new Set(read)]; read = []; return got }
  return { $, ui, put, click, submit, see, pick, begin, finish, reads, options: () => [...ui.container.querySelectorAll('dialog input[name$="-see"]')].map((i: Any) => [i.value, i.checked]) }
}

describe('화면', () => {
  it('메모 자리가 없는 채로 옮기고 저장하고 되돌린다', async () => {
    const t = await open()
    await t.begin()
    expect(!!t.$('.home__memo')).toBe(false)
    await t.pick('links')
    await t.click('[data-tool="좁게"]')
    await t.finish()
    expect([Object.keys(file().layout).sort(), file().layout.links[2]]).toEqual([['document', 'keywords', 'links'], 5]) // 메모의 줄은 없다
    await t.click('[data-undo-save]')
    await waitFor(() => expect(file()).toEqual({ persona: OPEN }))
  })
  it('보일 것을 바꾸면 읽는 줄이 따라오고, 저장한 파일도 그 거름이다', async () => {
    const t = await open()
    await t.begin()
    await t.pick('links')
    await t.click('[data-fix]')
    await waitFor(() => expect(t.$('dialog input[value="label"]').disabled).toBe(false))
    expect([t.$('dialog').textContent.includes('2. 보일 것'), t.options()]).toEqual([true, [['held', true], ['label', false], ['all', false]]])
    t.reads()
    await t.see('label')
    expect([t.options().map(([, on]: Any) => on), t.reads().filter((r) => r.includes('label'))]).toEqual([[false, true, false], ['links [{"field":"labelIds","is":"label","value":"가마"}]']])
    await t.see('all')
    expect(t.reads()).toContain('links "전부"')
    await t.submit()
    await t.finish()
    expect([file().cards[0].source.filter, (await homeOf()).sections.find((s) => s.id === 'links')!.check]).toEqual([undefined, undefined]) // 화면에서 고친 것은 확인한 것
    expect(t.reads()).toContain('links "전부"')
  })
  it('새 카드의 기본은 담긴 것이다', async () => {
    const t = await open()
    await t.begin()
    await t.click('[data-add]')
    await t.click('dialog input[value="portal.keywords"]')
    expect(t.options()[0]).toEqual(['held', true])
    await t.submit()
    await t.finish()
    expect(file().cards.map((c: Any) => c.source.filter)).toEqual([[HELD]])
  })
  it('파일에 둘 다 적은 카드는 그렇다고 말하고, 하나를 고르면 그 줄이 없어진다', async () => {
    write({ cards: [{ ...base('links'), source: { ...base('links').source, filter: [HELD, KILN] } }] })
    const t = await open()
    await t.begin()
    await t.pick('links')
    await t.click('[data-fix]')
    expect([t.$('dialog').textContent.includes('담긴 것 가운데 레이블 「가마」'), t.options().map(([k]: Any) => k)]).toEqual([true, ['held', 'both', 'label', 'all']])
    await t.see('held')
    expect(t.options()).toEqual([['held', true], ['label', false], ['all', false]])
  })
  it('갈무리 보기를 켜면 창과 고치던 것이 닫히고 내 카드의 글 · 상황의 이름과 id가 문서에 없다 (SI9)', async () => {
    write({ cards: [{ id: 'x', title: `${MARK} 카드`, source: { kind: 'table', table: 'portal.links', filter: [HELD], row: { text: 'label' } } }, { ...base('document'), title: `${MARK} 문서` }] })
    const t = await open()
    await t.begin()
    await t.pick('document')
    await t.click('[data-fix]')
    expect(t.ui.container.innerHTML.includes(MARK)).toBe(true)
    await act(async () => t.put.covered(true))
    expect([!!t.$('dialog[open]'), !!t.$('[data-finish]'), [MARK, OPEN].filter((w) => t.ui.container.innerHTML.includes(w))]).toEqual([false, false, []])
  })
})

describe('pnpm schema:check (SI6)', () => {
  const go = (env: object) => {
    const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts')], { env: { PATH: process.env.PATH, HOME: root, USERPROFILE: root, CLAUDECODE: '1', MADELEINE_HOME_DIR: dir, ...env }, encoding: 'utf8' })
    return [r.status, r.stdout + r.stderr] as [number, string]
  }
  it('상황 id의 카드 파일을 페르소나의 것처럼 본다. 상황 폴더를 안 주면 있는 상황인지는 견주지 않는다', () => {
    write({ cards: [{ ...base('links'), source: { ...base('links').source, filter: undefined } }] })
    write({}, 's-zzzzzz')
    const [code, out] = go({})
    expect([code, out.includes('내 카드 파일 2개'), out.includes(`${OPEN}.json  카드 1`), out.includes('"이 상황에 담긴 것" 조건이 빠짐'), out.includes('상황 파일은 읽지 않았다'), out.includes('상황이 없다')]).toEqual([0, true, true, true, true, false])
    const [both, said] = go({ MADELEINE_SITUATIONS_DIR: sit })
    expect([both, said.includes('내 카드 파일의 상황이 없다 — "s-zzzzzz.json"'), said.includes(MARK)]).toEqual([1, true, false]) // 1 = 틀린 상황 파일(BROKEN)
  }, 30_000)
  it('틀린 카드는 까닭을 말하고, 상황 id의 꼴이 아닌 이름은 전처럼 틀린 것이다', () => {
    write({ cards: [{ id: 'x', title: 'X', source: { kind: 'shortcut', to: '/services' } }] })
    writeFileSync(join(dir, 'launch.json'), '{}')
    const [code, out] = go({})
    expect([code, out.includes(`내 카드 ${OPEN}.json: 카드 "x" › source.to`), out.includes('내 카드 "launch.json": 읽지 않는다')]).toEqual([1, true, true])
  }, 30_000)
})
