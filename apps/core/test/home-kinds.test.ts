// 홈에 더하는 카드 종류 셋 (docs/plan/plan-persona-home-next.md 새 9-10): 키워드 하나와 그 링크 · 구분 제목 · 작가 홈의 링크와 키워드. 돌리는 길은 related.test.ts와 같다.
// 사용자의 폴더 · DB에는 닿지 않는다 — 임시 폴더와 지어낸 줄. 화면은 home-board.test.ts, 실제로 거르는 것은 home-filter.test.ts(임시 클러스터)
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountHome } from '../../core-api/src/home/route.ts'
import { mountPages } from '../../core-api/src/pages.ts'
import { loadPages } from '../../../packages/db/src/data.ts'
import { bindContext, fieldsOf, tablesOf } from '../../../packages/db/src/home-bind.ts'
import { changesBetween } from '../../../packages/db/src/home-confirm.ts'
import { layer, parseHome } from '../../../packages/db/src/home-file.ts'
import { withGoes } from '../../../packages/db/src/home-links.ts'
import { MEMO_ID, newCardId, shapeOf, type HomeCard, type HomeView } from '../../../schemas/home-cards.ts'
import { HOME_BORROWS, homePages } from '../../../schemas/home-reads.ts'
import type { HomePageSchema, HomeSection } from '../../../schemas/page-schema.ts'
import { autoTitle, cardOf, describeCard, draftProblems, fileOnly, kindChoices, startKeyword, type RawCard } from '../src/widgets/persona-home/model/decl'
import { arrange, spotFor } from '../src/widgets/persona-home/model/grid'
import { coverMine } from '../src/widgets/persona-home/model/mine'
vi.mock('../../../packages/db/src/data.ts', async (real) => (await import('./ceo-home')).withCeoHome(await real()))

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const afterAll: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const { pages, homes } = loadPages()
const baseOf = (p: string) => homes.find((h) => h.persona === p) as HomePageSchema
const merge = (cards: unknown[], persona = 'ceo', more: object = {}) => layer(baseOf(persona), pages, parseHome(Buffer.from(JSON.stringify({ persona, cards, ...more })), persona))
const why = (card: unknown, persona = 'ceo') => merge([card], persona).problems.join()
const ON = (value: unknown = 'keyword:12') => ({ field: 'id', is: 'keyword', value })
const links = (over: object = {}, id = 'kiln') => ({ id, title: '가마', source: { kind: 'table', table: 'portal.links', filter: [ON()], order: ['-updatedAt'], row: { text: 'label' }, ...over } })
const heading = (over: object = {}, source: object = {}) => ({ id: 'part', title: '이번 달', source: { kind: 'heading', ...source }, ...over })
const full = (card: object) => ({ weight: 'normal', empty: '-', ...card }) as unknown as HomeSection
const waits = (a: object, b: object) => changesBetween(full(a), full(b)).some((c) => c.wait)

describe('키워드 하나와 그 링크 — 거름 하나', () => {
  it('줄로도 세기로도 되고, 다른 거름 하나와 함께 쓴다. 꼴은 줄 · 세기 그대로', () => {
    expect(why(links())).toBe('')
    expect(why(links({ show: 'count', order: undefined, row: undefined }))).toBe('')
    expect(why(links({ filter: [ON(), { field: 'labelIds', is: 'label', value: '가마' }] }))).toBe('')
    expect([shapeOf(full(links())), newCardId(links().source as Any, []).startsWith('links-')]).toEqual(['rows', true])
  })
  it('번호로만 적는다 — 이름 · 다른 표 · 꼴이 다른 번호는 어떻게 적는지 말한다', () => {
    for (const bad of ['가마', '12', 'link:12', 'keyword:0', 'keyword:012', ' keyword:12', 'keyword:12 ', '', null, 12]) expect([bad, why(links({ filter: [ON(bad)] })).includes('"keyword:12"')]).toEqual([bad, true])
  })
  it('링크의 id 칸에서만 · 하나까지 · 부모 홈에서는 안 된다', () => {
    expect(why(links({ filter: [{ ...ON(), field: 'labelIds' }] }))).toContain('"keyword"는 portal.links의 id 칸에서만')
    expect(why({ ...links(), source: { kind: 'table', table: 'portal.keywords', filter: [ON()], row: { text: 'term' } } })).toContain('"keyword"는 portal.links의 id 칸에서만')
    expect(why(links({ filter: [ON(), ON('keyword:13')] }))).toContain('키워드는 하나까지')
    expect(why(links(), 'parent')).toContain('parent 페르소나가 이을 수 있는 자료가 아니다')
  })
  it('화면 밖에서: 키워드를 더하면 바로, 바꾸거나 빼면 기다린다. 이름을 바꾸는 것은 선언이 그대로다', () => {
    const all = links({ filter: undefined })
    expect([waits(all, links()), waits(links(), links({ filter: [ON('keyword:13')] })), waits(links(), all)]).toEqual([false, true, true])
    expect(changesBetween(full(links()), full(links({ filter: [ON('keyword:13')] }))).map((c) => c.say).join()).toContain('keyword:13')
  })
})

describe('구분 제목 — 자료 없는 글 한 줄', () => {
  it('이름만 적으면 된다. 최소 2 × 1 · 처음 12 × 1, 배치가 없으면 제 쪽 폭', () => {
    expect(why(heading())).toBe('')
    const box = (b: number[]) => merge([heading()], 'ceo', { layout: { part: b } }).problems.join()
    expect([box([0, 6, 2, 1]), box([0, 6, 1, 1]).includes('"구분 제목" 카드에 작다 — 최소 폭 2 · 높이 1')]).toEqual(['', true])
    const card = full(heading()) as HomeCard
    const grid = arrange([card])
    expect([shapeOf(card), grid.part, spotFor({ [MEMO_ID]: [0, 0, 6, 6] }, 'part', card, null, () => ({ w: 1, h: 1 })).box]).toEqual(['heading', [6, 0, 6, 1], [0, 6, 12, 1]])
    expect(newCardId({ kind: 'heading' }, []).startsWith('heading-')).toBe(true)
  })
  it('누르는 자리 · 자료 · 그림을 적으면 까닭', () => {
    expect(why(heading({ activity: 'keywords' }))).toContain('activity: 구분 제목에는 쓰지 않는다')
    for (const bad of [heading({}, { table: 'portal.links' }), heading({}, { row: { text: 'label' } }), heading({}, { to: 'keywords' }), heading({ icon: { pic: 'book' } }), heading({ title: ' ' }), heading({ title: '가\u202e' })]) expect(why(bad).length > 0).toBe(true)
  })
  it('화면 밖에서: 글을 바꾸면 바로, 자료 카드 → 제목도 바로(더 읽지 않는다), 제목 → 자료는 기다린다', () => {
    expect([waits(heading(), heading({ title: '다음 달' })), waits(links({}, 'part'), heading()), waits(heading(), links({}, 'part'))]).toEqual([false, false, true])
  })
})

describe('작가 홈의 링크 · 키워드 — 공통 화면 둘을 빌린다', () => {
  it('열린 것은 작가와 Director에게 링크 · 키워드 둘뿐. 부모와 CEO의 자료는 그대로', () => {
    expect(HOME_BORROWS).toEqual({ writer: { '/links': 'ceo.links', '/keywords': 'ceo.keywords' }, director: { links: 'ceo.links', keywords: 'ceo.keywords' } })
    const of = (p: string) => tablesOf(bindContext(p, pages)).sort()
    expect(of('writer')).toEqual(['portal.keywords', 'portal.links', 'writer.books', 'writer.edits', 'writer.posts'])
    expect(of('ceo')).toEqual(['portal.keywords', 'portal.links'])
    expect(of('director')).toEqual(['portal.keywords', 'portal.links'])
    expect(of('parent').some((t) => t === 'portal.links' || t === 'portal.keywords')).toBe(false)
    expect(homePages('writer', pages).map((p) => [p.persona, p.route, p.source.table])).toEqual([['writer', '/links', 'portal.links'], ['writer', '/keywords', 'portal.keywords']])
    for (const p of ['ceo', 'parent']) expect(homePages(p, pages)).toEqual(pages.filter((x) => x.persona === p))
  })
  // docs/spec/spec-bookshelf.md 4절 — 책장의 화면은 있지만 카드로는 아직 잇지 않는다
  it('책장은 고를 것에도 홈의 답에도 나오지 않고, 가리키는 카드는 까닭', async () => {
    expect(pages.filter((p) => p.source.table === 'portal.library').map((p) => p.id)).toEqual(['writer.library'])
    for (const p of ['writer', 'ceo', 'parent', 's-aaaaaa']) expect(tablesOf(bindContext(p, pages)).includes('portal.library')).toBe(false)
    expect(JSON.stringify(kindChoices('writer', pages))).not.toMatch(/portal\.library|책장/)
    expect(why({ id: 'shelf', title: '책', source: { kind: 'table', table: 'portal.library', show: 'count' } }, 'writer')).toContain('이을 수 있는 자료가 아니다')
    const without = pages.filter((p) => p.source.table !== 'portal.library')
    const cards = parseHome(Buffer.from(JSON.stringify({ persona: 'writer', cards: [links()] })), 'writer')
    expect(layer(baseOf('writer'), pages, cards)).toEqual(layer(baseOf('writer'), without, cards))
  })
  it('가족 자료는 작가 · CEO 홈에서 잇지도 세지도 못한다', () => {
    const family = [...new Set(pages.filter((p) => p.persona === 'parent').map((p) => p.source.table))]
    expect(family.length > 5).toBe(true)
    for (const p of ['writer', 'ceo'])
      for (const table of family) {
        expect([table, why({ id: 'a', title: 'a', source: { kind: 'table', table, show: 'count' } }, p).length > 0]).toEqual([table, true])
        expect([table, why(links({ row: { text: 'label', counts: [{ label: '수', table, by: 'id' }] } }), p).length > 0]).toEqual([table, true])
      }
  })
  it('머리를 누르면 작가의 공통 화면으로. 칸은 CEO와 같고, 다른 화면은 까닭', () => {
    const card = merge([links()], 'writer').home.sections.find((s) => s.id === 'kiln')!
    expect([card.activity, merge([links()], 'writer').problems]).toEqual(['/links', []])
    for (const t of ['portal.links', 'portal.keywords']) expect(fieldsOf(bindContext('writer', pages), t)).toEqual(fieldsOf(bindContext('ceo', pages), t))
    expect(why({ ...links(), activity: 'links' }, 'writer').length > 0).toBe(true)
    expect(why({ ...links(), activity: '/books' }, 'writer')).toContain('portal.links을 그리는 화면이 아니다')
  })
})

describe('작가의 렌즈 · 번호의 끝', () => {
  it('선언에 없는 정책이라 채운 카드에도 확인 판정에도 나타나지 않는다', () => {
    const r = merge([links()], 'writer')
    expect([JSON.stringify(r.home.sections.find((s) => s.id === 'kiln')).includes('lens'), changesBetween(full(links()), full(links())), r.problems]).toEqual([false, [], []])
  })
  it('DB의 정수 끝을 넘는 번호는 꼴이 틀린 것 — 그 카드만 까닭이고 나머지는 그려진다', () => {
    const go = (to: string, id: string) => ({ id, title: 'a', source: { kind: 'shortcut', to } })
    const r = merge([go('link:9999999999', 'far'), go('link:2147483647', 'edge'), links({ filter: [ON('keyword:2147483648')] }, 'k')])
    expect(r.home.sections.slice(0, 3).map((s) => [s.id, !!s.problems])).toEqual([['far', true], ['edge', false], ['k', true]])
  })
  it('DB로 묻는 번호에 넘는 것이 섞이지 않아 멀쩡한 바로가기는 그대로 열린다', async () => {
    const asked: number[][] = []
    const view = merge([{ id: 'far', title: 'a', source: { kind: 'shortcut', to: 'link:9999999999' } }, { id: 'ok', title: 'a', source: { kind: 'shortcut', to: 'link:1' } }]).home
    const done = await withGoes(view, async (ids) => (asked.push(ids), [{ id: 1, url: 'https://mock.example/', origin: 'hand', deletedAt: null }]))
    expect([asked, done.sections.find((s) => s.id === 'ok')!.go!.kind]).toEqual([[[1]], 'web'])
  })
})

describe('모달의 "무엇을"', () => {
  it('CEO는 다섯, 작가와 부모는 여덟. 키워드 하나는 두 자료가 다 있는 페르소나에만', () => {
    const keys = (p: string) => kindChoices(p, homePages(p, pages)).map((g) => [g.name, g.items.map((i) => i.name)])
    expect(keys('ceo')).toEqual([['자료', ['키워드', '링크', '키워드 하나와 그 링크']], ['열기', ['바로가기']], ['나누기', ['구분 제목']]])
    expect(keys('writer')).toEqual([['자료', ['책', '교정 기다림', '발행한 글', '링크', '키워드', '키워드 하나와 그 링크']], ['열기', ['바로가기']], ['나누기', ['구분 제목']]])
    expect(keys('parent')[0][1].includes('키워드 하나와 그 링크')).toBe(false)
    expect([keys('parent').flatMap((g) => g[1]).length, keys('parent')[2]]).toEqual([8, ['나누기', ['구분 제목']]])
  })
  const keywordTo = (id: number) => (id === 12 ? { id, term: '가마 온도' } : { id, why: '없다' })
  const card = (raw: Any) => cardOf(raw, { pages: homePages('writer', pages), goTo: () => ({ kind: 'none', why: '-' }), keywordTo })
  it('키워드를 고르면 그 이름이 카드의 이름. 없는 키워드는 놓기 전에 까닭. 손잡이가 있는 거름이라 "글에서만"에 안 나온다', () => {
    const raw = { id: 'x', title: '가마 온도', source: startKeyword('keyword:12') } as RawCard
    expect([card(raw).keyword, card(raw).activity, draftProblems(card(raw)), fileOnly(raw, homePages('writer', pages))]).toEqual([{ id: 12, term: '가마 온도' }, '/links', [], []])
    expect([autoTitle(raw.source, { keywordTo, linkName: () => '' }), draftProblems(card({ ...raw, source: startKeyword('keyword:13') }))]).toEqual(['가마 온도', ['없다']])
    expect(describeCard(card(raw)).find((d) => d.what === '어떤 것만')!.text).toContain('가마 온도')
  })
  it('처음부터 휴지통의 키워드를 가리키던 카드는 이름을 바꿀 수 있다. 다른 없는 키워드로 바꾸는 것은 막는다', () => {
    const before = { id: 'x', title: 'a', source: startKeyword('keyword:13') } as RawCard
    expect([draftProblems(card({ ...before, title: '새 이름' }), before), draftProblems(card({ ...before, source: startKeyword('keyword:14') }), before)]).toEqual([[], ['없다']])
  })
  it('곁글은 사람 말 — 선언의 칸 이름을 보이지 않는다', () => {
    for (const p of ['ceo', 'parent', 'writer']) for (const g of kindChoices(p, homePages(p, pages))) for (const i of g.items) expect([i.name, i.about !== '' || i.name, /order|filter|counts/.test(i.about)]).toEqual([i.name, i.about !== '' || i.name, false])
    expect(kindChoices('writer', homePages('writer', pages))[0].items[0].about).toBe('책 목록의 책과 상태')
  })
  it('구분 제목은 이름만 적으면 놓을 수 있다', () => {
    expect([draftProblems(card(heading())), draftProblems(card(heading({ title: '' }))).length]).toEqual([[], 1])
  })
  it('갈무리 보기: 키워드 이름 · 제목의 글이 안 실린다', () => {
    const shown = [card(links({}, 'a')), { ...card(heading()), check: { state: 'waiting', changes: ['이번 달'], lines: [] }, pendingKeyword: { id: 1, term: '가마' } }].map((c) => JSON.stringify(coverMine(c as HomeCard)))
    for (const s of shown) expect(/가마|이번 달/.test(s)).toBe(false)
  })
})

describe('지금의 키워드 이름 — 서버가 그릴 때마다 읽는다', () => {
  const ORIGIN = 'http://127.0.0.1:43999'
  const dir = join(mkdtempSync(join(tmpdir(), 'gliam-kinds-')), 'home')
  mkdirSync(dir)
  afterAll(() => rmSync(join(dir, '..'), { recursive: true, force: true }))
  const rows = [{ id: 12, term: '가마', deletedAt: null as string | null }, { id: 13, term: '물레', deletedAt: null }, { id: 14, term: '버린 것', deletedAt: '2026-12-01' }]
  const asked: number[][] = []
  const app = new Hono().basePath('/api')
  const readKeywords = async (ids: number[]) => (asked.push(ids), rows.filter((r) => ids.includes(r.id)))
  mountPages(app as never, () => dir, async () => [], readKeywords as never)
  mountHome(app as never, { placeOf: () => ({ dir, own: false }), origins: new Set([ORIGIN]), readLinks: async () => [], log: () => {} })
  const home = async (p = 'ceo') => (await (await app.request(`/api/pages?persona=${p}`)).json()) as { homes: HomeView[]; pages: unknown[]; borrowed?: unknown[] }
  const write = (...cards: unknown[]) => writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards }))
  const post = async (action: string, body: object) => {
    const r = await app.request(`/api/home/ceo/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) })
    return { status: r.status, body: (await r.json()) as Any }
  }
  const show = async (id = 'kiln') => (await home()).homes[0].sections.find((s) => s.id === id)!

  it('내 파일이 없으면 키워드를 읽지도, 칸을 더하지도 않는다', async () => {
    expect((await home()).homes).toEqual([baseOf('ceo')])
    expect(asked).toEqual([])
  })
  it('이름이 바뀌면 새 이름, 휴지통 · 없는 번호는 까닭 — 다른 키워드로 바뀌지 않는다', async () => {
    write(links(), links({ filter: [ON('keyword:14')] }, 'b'), links({ filter: [ON('keyword:99')] }, 'c'))
    expect([(await show()).keyword, (await show('b')).keyword, (await show('c')).keyword]).toEqual([{ id: 12, term: '가마' }, { id: 14, why: '가리키던 키워드(keyword:14)가 휴지통에 있다 — 되살리거나 카드를 고친다' }, { id: 99, why: '가리키던 키워드(keyword:99)가 없다 — 카드를 고친다' }])
    rows[0].term = '가마 온도'
    rows[1].term = '가마'
    expect((await show()).keyword).toEqual({ id: 12, term: '가마 온도' })
  })
  it('작가 홈에서는 안 보이는 키워드도 까닭이고 이름이 실리지 않는다. CEO 홈은 그대로', async () => {
    Object.assign(rows[0], { lens: ['ceo'] })
    write(links())
    writeFileSync(join(dir, 'writer.json'), JSON.stringify({ persona: 'writer', cards: [links()] }))
    const w = (await home('writer')).homes[0].sections.find((s) => s.id === 'kiln')!.keyword as Any
    expect([w.why.includes('보이지 않는'), JSON.stringify(w).includes('가마'), (await show()).keyword]).toEqual([true, false, { id: 12, term: '가마 온도' }])
    Object.assign(rows[0], { lens: [] })
    rmSync(join(dir, 'writer.json'))
  })
  it('화면에서 저장한 카드의 키워드가 파일에서 바뀌면 앞의 키워드를 보이고, 새 키워드의 이름을 함께 준다', async () => {
    write()
    const { seen } = (await post('read', {})).body
    expect((await post('save', { seen, ops: [{ op: 'card-add', card: links() }, { op: 'card-add', card: heading() }] })).status).toBe(200)
    const raw = JSON.parse(readFileSync(join(dir, 'ceo.json'), 'utf8'))
    raw.cards[0].source.filter = [ON('keyword:13')]
    raw.cards[1].title = '다음 달'
    writeFileSync(join(dir, 'ceo.json'), JSON.stringify(raw))
    const now = await show()
    expect([now.check!.state, now.source.filter![0].value, now.keyword!.id, now.pendingKeyword]).toEqual(['waiting', 'keyword:12', 12, { id: 13, term: '가마' }])
    expect([(await show('part')).title, (await show('part')).check!.state]).toEqual(['다음 달', 'changed'])
  })
  it('빌린 화면은 작가의 답에만 따로 실린다 — pages는 제 화면만', async () => {
    const w = await home('writer')
    expect([(w.pages as Any[]).map((p) => p.id), (w.borrowed as Any[]).map((p) => p.route), w.homes]).toEqual([['writer.library'], ['/links', '/keywords'], [baseOf('writer')]])
    for (const p of ['ceo', 'parent']) expect(Object.hasOwn(await home(p), 'borrowed')).toBe(false)
  })
})
