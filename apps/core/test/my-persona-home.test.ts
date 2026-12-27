// 만든 페르소나의 홈과 고름 — 서버 쪽 (이슈 #21 걸음 2, docs/security/security-persona-create.md PC11 · PC12 · PC14). 카드 파일은 임시 폴더의 지어낸 것이다. 화면 쪽은 my-persona-screen.test.ts
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountPages } from '../../core-api/src/pages'
import { loadPages } from '../../../packages/db/src/data'
import { bindContext, bindProblems, tablesOf } from '../../../packages/db/src/home-bind'
import { listPersonaPrefs, savePersonaPrefs } from '../../../packages/db/src/personas'
import { FILE_CARDS_PERSONA } from '../../../schemas/home-cards'
import { HOME_BORROWS, HOME_LENS, HOME_READS } from '../../../schemas/home-reads'
import { MY_PERSONA_SHELL, myPersonaHome } from '../../../schemas/my-persona-home'
import { checkPageSchema, type HomeSection } from '../../../schemas/page-schema'
import { checkPersonaFile } from '../../../schemas/persona-schema'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const [MINE, OTHER] = ['p-7f3k2a9c', 'p-aaaaaaaa']
const { pages } = loadPages()
const card = (source: object, over: object = {}) => ({ id: 'card', title: '카드', weight: 'normal', source, ...over }) as HomeSection
const table = (name: string, text: string, activity: string) => card({ kind: 'table', table: name, row: { text } }, { activity })
const note = (over: object) => card({ kind: 'none', ref: '안내' }, over)

describe('홈 카드의 검사 (PC11)', () => {
  const ctx = bindContext(MINE, pages)
  it('링크와 키워드만 잇는다. 닫힌 자료 · 다른 페르소나의 자료 · 없는 화면은 까닭이 있다', () => {
    expect(tablesOf(ctx).sort()).toEqual(['portal.keywords', 'portal.links'])
    expect(bindProblems(table('portal.links', 'label', 'links'), ctx)).toEqual([])
    expect(bindProblems(table('portal.keywords', 'term', 'keywords'), ctx)).toEqual([])
    const bad: [string, HomeSection][] = [
      ['받은 것으로 가는 안내', note({ activity: '/received' })],
      ['서비스로 가는 안내', note({ activity: 'services' })],
      ['없는 화면', note({ activity: 'nowhere' })],
      ['없는 영역', note({ area: 'meals' })],
      ['서비스 카드', card({ kind: 'services', table: 'local.services' })],
      ['이슈 카드', card({ kind: 'issues', table: 'github.issues' })],
      ['받은 것', table('portal.received', 'text', 'links')],
      ['서비스 표', table('portal.local_services', 'name', 'links')],
      ['메모', table('portal.memos', 'text', 'links')],
      ['세션 폴더', table('portal.session_folders', 'name', 'links')],
      ['식단', table('parent.meals', 'dish', 'meals')],
      ['받은 것으로 가는 바로가기', card({ kind: 'shortcut', to: '/received' })],
    ]
    expect(bad.filter(([, c]) => bindProblems(c, ctx).length === 0).map(([name]) => name)).toEqual([])
  })
  it('정의를 찾지 못한 id면 화면이나 영역을 가리키는 카드를 받지 않는다', () => {
    const unknown = bindContext('nobody', pages)
    expect([bindProblems(note({ activity: 'links' }), unknown).length, bindProblems(note({ area: 'meals' }), unknown).length, bindProblems(note({}), unknown)]).toEqual([1, 1, []])
  })
  it('다른 자료를 여는 목록은 늘지 않았다', () => {
    expect([JSON.stringify([HOME_READS, HOME_BORROWS]).includes('p-'), FILE_CARDS_PERSONA, HOME_LENS]).toEqual([false, 'ceo', ['writer']])
  })
  it('코드가 채운 정의와 기본 홈은 지금 있는 검사를 지난다', () => {
    const home = myPersonaHome(MINE)
    expect([checkPersonaFile({ ...MY_PERSONA_SHELL, id: MINE, label: '정원사', badge: '정' }, 'mine'), checkPageSchema(home), home.sections.flatMap((s) => bindProblems(s, ctx))]).toEqual([[], [], []])
  })
})

describe('GET /api/pages (PC12)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'my-persona-home-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const app = new Hono().basePath('/api')
  mountPages(app as never, () => dir)
  const get = async (query: string) => (await app.request(`/api/pages${query}`)).text()
  it('꼴만 보고 기본 홈을 준다. 있는지 없는지로 답이 달라지지 않고 이름이 없다', async () => {
    const [a, b] = [await get(`?persona=${MINE}`), await get(`?persona=${OTHER}`)]
    expect(a.replaceAll(MINE, OTHER)).toBe(b)
    const { homes, pages: own, borrowed, drawable } = JSON.parse(a)
    expect([homes.length, homes[0].sections.map((s: HomeSection) => s.id), own, borrowed.map((p: { route: string }) => p.route).sort(), drawable]).toEqual([1, ['keywords', 'links'], [], ['keywords', 'links'], undefined])
    expect(JSON.parse(await get('?persona=p-7f3k2a9cc')).homes).toEqual([])
  })
  it('카드 파일을 겹친다. 없는 화면을 가리키는 카드는 까닭만 선다', async () => {
    const before = await get('')
    writeFileSync(join(dir, `${MINE}.json`), JSON.stringify({ persona: MINE, cards: [{ id: 'go', title: '받은 것으로', source: { kind: 'none', ref: '안내' }, activity: '/received' }] }))
    const { homes } = JSON.parse(await get(`?persona=${MINE}`))
    expect(homes[0].sections.find((s: { id: string }) => s.id === 'go').problems.length).toBeGreaterThan(0)
    expect(await get('')).toBe(before) // persona를 안 적은 답에는 만든 페르소나의 홈이 없다
    expect(before.includes(MINE)).toBe(false)
  })
})

describe.each(LABS)('기본은 하나 (PC14) — $name', (lab) => {
  let db: LabDb
  beforeAll(async () => {
    db = await openLab(lab, 'my_persona_test')
    await db.apply(TAGS)
  }, 60_000)
  afterAll(() => db?.drop())
  const pref = (id: string, position: number, over: object = {}) => ({ id, enabled: true, position, isDefault: false, ...over })
  const row = async (id: string) => (await listPersonaPrefs(db.owner.db)).find((p) => p.id === id)

  it('목록에 없는 줄이 기본이었으면 새 기본을 받을 때만 풀리고, 그 줄의 켬과 순서는 그대로다', async () => {
    const D = db.owner.db
    await savePersonaPrefs(D, [pref('ceo', 0), pref(MINE, 7, { isDefault: true }), pref(OTHER, 8, { enabled: false })])
    await savePersonaPrefs(D, [pref('ceo', 0)]) // 기본을 정하지 않은 저장은 모르는 기본을 건드리지 않는다
    expect(await row(MINE)).toEqual(pref(MINE, 7, { isDefault: true }))
    const saved = await savePersonaPrefs(D, [pref('ceo', 0, { isDefault: true })])
    expect(saved.filter((p) => p.isDefault).map((p) => p.id)).toEqual(['ceo'])
    expect([await row(MINE), await row(OTHER)]).toEqual([pref(MINE, 7), pref(OTHER, 8, { enabled: false })])
  })
})
