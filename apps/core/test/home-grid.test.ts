// 홈의 12칸 격자 · 카드의 네 단계 · 고치는 한 판의 순수 함수 (docs/plan/plan-persona-home-next.md 새 7 · 새 9-6, 이슈 #56 · #57). 돌리는 길은 related.test.ts와 같다. 값은 지어낸 것이다
import { loadPages } from '../../../packages/db/src/data.ts'
import { applyOps, parseOps } from '../../../packages/db/src/home-edit.ts'
import { layer, parseHome } from '../../../packages/db/src/home-file.ts'
import { bindContext, tablesOf } from '../../../packages/db/src/home-bind.ts'
import { CARD_SHAPES, checkBox, GRID_COLS, MAX_H, MEMO_ID, shapeOf, type HomeCard, type HomeView } from '../../../schemas/home-cards.ts'
import type { HomePageSchema } from '../../../schemas/page-schema.ts'
import { homePages } from '../../../schemas/home-reads.ts'
import { cardOf, draftProblems, fileOnly, goToOf, orderChoices, labelOf, patch, startSource, startTitle, tableChoices, whenChoices, whenOf, withFilter, withSource, type RawCard } from '../src/widgets/persona-home/model/decl'
import { begin, cardIn, clashes, hiddenIn, opsOf, rawFor, rebase, untouched, withEdited, withHidden, withRemoved, withShown, type HomeRead } from '../src/widgets/persona-home/model/edit'
import { arrange, hit, keepIn, minOfCard, nudge, place, readingOrder, roomIn, rowsFit, same, spotFor, without, type Box, type Grid } from '../src/widgets/persona-home/model/grid'
vi.mock('../../../packages/db/src/data.ts', async (real) => (await import('./ceo-home')).withCeoHome(await real()))

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void, timeout?: number) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const expect: (v: unknown) => any

const { pages, homes } = loadPages()
const baseOf = (p: string) => homes.find((h) => h.persona === p) as HomePageSchema
const card = (id: string, kind: 'rows' | 'count' | 'notice' | 'shortcut' = 'rows', over: object = {}): HomeCard =>
  ({ id, title: id, weight: 'normal', empty: '-', source: kind === 'notice' ? { kind: 'file', ref: '-' } : kind === 'shortcut' ? { kind: 'shortcut', ref: '-', to: 'link:1' } : { kind: 'table', ref: '-', table: 'portal.links', ...(kind === 'count' ? { show: 'count' } : { row: { text: 'label' } }) }, ...over }) as HomeCard
const overlaps = (g: Grid) => Object.keys(g).flatMap((a, i, all) => all.slice(i + 1).filter((b) => hit(g[a], g[b])).map((b) => `${a}×${b}`))
// 지어낸 수열 (늘 같다)
const dice = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed / 0x7fffffff)

describe('배치가 없는 홈 — 지금까지의 두 줄', () => {
  it('세 홈 모두: 메모 왼쪽 위 6칸, 먼저 볼 것 오른쪽 위, aside는 메모 아래. 겹침 0', () => {
    for (const p of ['ceo', 'parent', 'writer']) {
      const { sections } = baseOf(p)
      const g = arrange(sections)
      expect([p, g[MEMO_ID], overlaps(g)]).toEqual([p, [0, 0, 6, 6], []])
      const lead = sections.find((s) => s.weight === 'lead')!
      expect([p, g[lead.id].slice(0, 2)]).toEqual([p, [6, 0]])
      for (const s of sections) {
        expect([s.id, g[s.id][0], g[s.id][2]]).toEqual([s.id, s.weight === 'aside' ? 0 : 6, 6])
        if (s.weight === 'aside') expect(g[s.id][1] >= 6).toBe(true)
        expect(checkBox([...g[s.id]], shapeOf(s))).toEqual([])
      }
    }
  })
  it('줄 카드는 글이 모두 두 줄(46px)이어도 다섯 줄이 들어가는 높이, 읽는 길이 셋까지면 셋', () => {
    const g = arrange([card('a'), card('b')], {}, (c) => (c.id === 'b' ? 3 : undefined))
    const room = (h: number) => h * 68 - 12 - 2 - 44 - 8
    expect([g.a[3], room(g.a[3]) >= 5 * 46, room(g.a[3] - 1) < 5 * 46, g.b[3], room(g.b[3]) >= 3 * 46]).toEqual([5, true, true, 3, true])
    expect([rowsFit(4, false, false), rowsFit(2, false, true), rowsFit(5, true, false)]).toEqual([6, 2, 5])
  })
  it('배치에 없는 카드는 빈 자리에 — 적힌 카드는 움직이지 않는다', () => {
    const boxes: Grid = { [MEMO_ID]: [0, 0, 6, 6], a: [6, 0, 6, 4], b: [0, 6, 6, 4] }
    const g = arrange([card('new'), card('a'), card('b')], boxes)
    expect([g.a, g.b, g.new, overlaps(g)]).toEqual([boxes.a, boxes.b, [6, 4, 6, 5], []])
  })
  it('파일에 겹치게 · 최소보다 작게 · 떨어지게 적어도 겹치지 않고 위로 붙는다', () => {
    const g = arrange([card('a'), card('b'), card('c')], { a: [0, 0, 1, 1], b: [0, 0, 12, 8], c: [3, 50, 6, 3] })
    expect(overlaps(g)).toEqual([])
    expect([g.a[2] >= 3, g[MEMO_ID][0], g[MEMO_ID][1], Math.max(...Object.values(g).map((b) => b[1])) < 30]).toEqual([true, 0, 0, true])
  })
})

describe('옮기기 · 크기 · 더하기 — 아무렇게나 해도', () => {
  it('3000번: 겹침 0 · 12칸 안 · 최소 이상 · 메모는 제자리', () => {
    const roll = dice(7)
    const n = (max: number) => Math.floor(roll() * max)
    const kinds = ['rows', 'count', 'notice', 'shortcut'] as const
    const cards = new Map(Array.from({ length: 12 }, (_, i) => [`c${i}`, card(`c${i}`, kinds[i % 4], i === 3 ? { go: { kind: 'web', href: '-', place: '-', received: true } } : {})]))
    const minOf = (id: string) => (id === MEMO_ID ? CARD_SHAPES.memo.min : minOfCard(cards.get(id)!))
    let g = arrange([...cards.values()])
    const how = { first: 0, smaller: 0, push: 0 }
    for (let i = 0; i < 3000; i++) {
      const ids = Object.keys(g)
      const id = ids[n(ids.length)]
      if (i % 3 === 0) g = place(g, id, [n(14) - 1, n(20), n(14), n(10)], minOf)
      else if (i % 3 === 1) g = nudge(g, id, ([[1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1]] as const)[n(8)], minOf)
      else if (id !== MEMO_ID) {
        g = without(g, id, minOf)
        const s = spotFor(g, id, cards.get(id)!, n(4) ? [n(12), n(18)] : null, minOf)
        expect(s.grid[id]).toEqual(s.box)
        if (s.how !== 'push') expect(s.moved).toBe(0)
        how[s.how]++
        g = s.grid
      }
      const bad = [...overlaps(g), ...Object.entries(g).flatMap(([k, [x, y, w, h]]) => (x < 0 || y < 0 || x + w > GRID_COLS || h > MAX_H || w < minOf(k).w || h < minOf(k).h ? [k] : []))]
      if (bad.length || g[MEMO_ID][0] || g[MEMO_ID][1]) expect([i, bad, g[MEMO_ID]]).toEqual([i, [], [0, 0]])
    }
    expect(Object.values(how).every((x) => x > 0)).toBe(true)
  }, 60_000)
  it('커진 카드는 제자리를 지키고 이웃이 비켜선다', () => {
    const g: Grid = { [MEMO_ID]: [0, 0, 6, 6], a: [6, 0, 6, 3], b: [6, 3, 6, 3] }
    const next = place(g, 'a', [6, 0, 6, 6], () => ({ w: 1, h: 1 }))
    expect([next.a, next.b, readingOrder(next)]).toEqual([[6, 0, 6, 6], [6, 6, 6, 3], [MEMO_ID, 'a', 'b']])
  })
  it('받은 링크는 폭 2부터, 기다리는 카드는 앞 모습과 새 모습 둘 다 들어가는 크기', () => {
    expect(minOfCard(card('s', 'shortcut'))).toEqual({ w: 1, h: 1 })
    expect(minOfCard(card('s', 'shortcut', { go: { kind: 'web', href: '-', place: '-', received: true } }))).toEqual({ w: 2, h: 1 })
    expect(minOfCard(card('s', 'count', { pending: card('s') }))).toEqual({ w: 3, h: 2 })
  })
})

describe('카드의 네 단계', () => {
  it('고를 수 있는 자료는 서버가 잇는 것뿐이고, 고르자마자 서버의 검사를 지난다', () => {
    for (const p of ['ceo', 'parent', 'writer']) {
      const choices = tableChoices(p, homePages(p, pages))
      expect(choices.length > 1).toBe(true)
      for (const { table, name, about } of choices) {
        expect([table, tablesOf(bindContext(p, pages)).includes(table), !!name, typeof about]).toEqual([table, true, true, 'string'])
        const raw = { id: 'x', title: startTitle(table), source: startSource(table) } as RawCard
        const sources = [raw.source, ...whenChoices(table, pages).map((w) => withFilter(raw.source, whenOf(raw.source, pages), w.filter)), ...(raw.source.order ? orderChoices(table).map((o) => patch(raw.source, { order: [o.key] })) : [])]
        for (const source of sources) expect([JSON.stringify(source), layer(baseOf(p), pages, parseHome(Buffer.from(JSON.stringify({ persona: p, cards: [{ ...raw, source }] })), p)).problems]).toEqual([JSON.stringify(source), []])
      }
    }
  })
  it('손잡이가 없는 것은 남기고 말한다. 거름은 그 손잡이의 것만 바꾼다', () => {
    const raw = { id: 'a', title: 'a', note: '메모', source: { kind: 'table', table: 'portal.keywords', filter: [{ field: 'note', is: 'empty' }, { field: 'labelIds', is: 'label', value: '가마' }], order: ['-updatedAt', 'term'], row: { text: 'term', counts: [{ label: '링크', table: 'portal.keyword_links', by: 'keywordId' }] } } } as RawCard
    expect(fileOnly(raw, pages)).toEqual(['딸린 것 세기 "링크"', '메모 칸이 빈 것', '그다음 차례 키워드', '나에게 남기는 메모'])
    const off = withFilter(raw.source, labelOf(raw.source), undefined)
    expect([off.filter, withFilter(off, labelOf(off), undefined).filter]).toEqual([[{ field: 'note', is: 'empty' }], [{ field: 'note', is: 'empty' }]])
    // 고르기에 없는 때 · 곁글도 말한다
    const odd = { id: 'a', title: 'a', source: { kind: 'table', table: 'portal.links', filter: [{ field: 'updatedAt', is: 'today' }], row: { text: 'label', meta: ['lens', 'url'] } } } as RawCard
    expect([whenOf(odd.source, pages), fileOnly(odd, pages)]).toEqual([undefined, ['고친 때가 오늘인 것', '곁글 보이는 페르소나']])
    expect(withSource({ ...raw, activity: 'keywords', empty: '없다' } as RawCard, startSource('portal.links'))).toEqual({ id: 'a', title: 'a', note: '메모', source: startSource('portal.links') })
  })
  it('놓기 전에 아는 까닭: 빈 이름 · 보이지 않는 글자 · 열 수 없는 링크', () => {
    const to = goToOf((id) => (id === 1 ? { kind: 'web', href: 'https://a.example/', place: 'a.example' } : { kind: 'none', why: '없다' }))
    const of = (over: object) => draftProblems(cardOf({ id: 'a', title: '가마', source: { kind: 'shortcut', to: 'link:1' }, ...over } as RawCard, { pages, goTo: to }))
    expect([of({}), of({ title: ' ' }).length, of({ title: '가\u202e' }).length, of({ icon: { text: '세글자' } }).length, of({ source: { kind: 'shortcut', to: 'link:2' } })]).toEqual([[], 1, 1, 1, ['없다']])
  })
})

describe('고치는 한 판', () => {
  const links = (id: string, title = id): RawCard => ({ id, title, source: { kind: 'table', table: 'portal.links', row: { text: 'label' } } })
  const toCard = (raw: RawCard) => cardOf(raw, { pages, goTo: goToOf(() => ({ kind: 'none', why: '-' })) })
  const open = (file: Record<string, unknown> = {}) => {
    const raw = { persona: 'ceo', ...file }
    const base = baseOf('ceo')
    const view = layer(base, pages, parseHome(Buffer.from(JSON.stringify(raw)), 'ceo')).home as HomeView
    const read: HomeRead = { seen: 'x', writable: true, ids: [], cards: (file.cards as unknown[]) ?? [], hidden: (file.hidden as unknown[]) ?? [], layout: (file.layout as Record<string, Box>) ?? {}, base: base.sections }
    return begin(view, view.sections, read)
  }
  // 서버가 그 동작을 받은 뒤의 홈
  const after = (file: object, ops: unknown[]) => {
    const raw = applyOps(parseHome(Buffer.from(JSON.stringify({ persona: 'ceo', ...file })), 'ceo'), baseOf('ceo'), parseOps(JSON.parse(JSON.stringify(ops)))).raw
    const my = layer(baseOf('ceo'), pages, parseHome(Buffer.from(JSON.stringify(raw)), 'ceo'))
    return { raw, problems: my.problems, grid: arrange(my.home.sections, my.home.layout) }
  }
  it('손댄 것이 없으면 동작 0, 이름만 고치면 그 카드 하나만 — 배치도 다른 카드도 보내지 않는다', () => {
    const s = open({ cards: [links('a'), links('b')] })
    const w = untouched(s)
    expect(opsOf(s, w)).toEqual([])
    const raw = { ...rawFor(s, w, 'a')!, title: '새 이름' }
    expect(opsOf(s, withEdited(s, w, { raw, card: toCard(raw) }, w.grid))).toEqual([{ op: 'card-save', card: raw }])
  })
  it('기본 카드를 처음 고치면 기본의 글 그대로에서 — 화면이 붙인 칸은 안 실린다', () => {
    const s = open()
    expect(rawFor(s, untouched(s), 'keywords')).toEqual(baseOf('ceo').sections.find((x) => x.id === 'keywords'))
  })
  it('더하기 · 옮기기 · 감추기 · 지우기를 저장한 뒤의 홈 = 끝내기 전에 본 홈', () => {
    const file = { cards: [links('a'), links('b'), { id: 'bad', title: 'x', source: { kind: 'table', table: 'nope' } }], hidden: ['costs'] }
    const s = open(file)
    const minOf = (id: string) => (id === MEMO_ID ? CARD_SHAPES.memo.min : minOfCard(cardIn(s, w, id, toCard)!))
    let w = untouched(s)
    const made = links('links-abc234', '새 카드')
    w = withEdited(s, w, { raw: made, card: toCard(made) }, spotFor(w.grid, made.id, toCard(made), [7, 1], minOf).grid)
    w = withRemoved(s, w, 'a', without(w.grid, 'a', minOf))
    w = withHidden(w, 'team', without(w.grid, 'team', minOf))
    w = withShown(w, 'costs', spotFor(w.grid, 'costs', cardIn(s, w, 'costs', toCard)!, null, minOf).grid)
    w = { ...w, grid: place(w.grid, MEMO_ID, [0, 0, 5, 7], minOf) }
    expect(hiddenIn(s, w)).toEqual(['team'])
    const done = after(file, opsOf(s, w))
    expect([done.problems.length, same(done.grid, w.grid)]).toEqual([1, true]) // 까닭 하나 = 처음부터 틀린 카드
    expect([(done.raw.cards as RawCard[]).map((c) => c.id), done.raw.hidden]).toEqual([['b', 'bad', 'links-abc234'], ['team']])
  })
  it('감췄다가 다시 놓거나, 새 카드를 지우면 동작이 남지 않는다', () => {
    const s = open()
    const w0 = untouched(s)
    expect(opsOf(s, withShown(withHidden(w0, 'team', w0.grid), 'team', w0.grid))).toEqual([])
    const made = links('links-abc234')
    expect(opsOf(s, withRemoved(s, withEdited(s, w0, { raw: made, card: toCard(made) }, w0.grid), made.id, w0.grid))).toEqual([])
  })
  it('감췄던 내 카드를 다시 놓고 지우면 지우기만 남는다. 기본과 같은 id면 다시 놓기가 남는다', () => {
    const file = { cards: [links('a'), { ...(baseOf('ceo').sections.find((x) => x.id === 'costs') as object), title: '내 비용' }], hidden: ['a', 'costs'] }
    const s = open(file)
    for (const [id, ops] of [['a', [{ op: 'card-remove', id: 'a' }]], ['costs', [{ op: 'card-remove', id: 'costs' }, { op: 'show', id: 'costs' }]]] as const) {
      const w = withRemoved(s, withShown(untouched(s), id, s.grid), id, s.grid)
      expect(opsOf(s, w)).toEqual(ops)
      after(file, opsOf(s, w)) // 서버가 받는다
    }
  })
  it('처음 글로 돌아온 카드는 손댄 것이 아니다 (칸의 차례가 달라도)', () => {
    const s = open({ cards: [links('a')] })
    const edit = (w: ReturnType<typeof untouched>, raw: RawCard) => withEdited(s, w, { raw, card: toCard(raw) }, w.grid)
    const turned = { source: links('a').source, title: 'a', id: 'a' } as RawCard
    expect([opsOf(s, edit(untouched(s), turned)), opsOf(s, edit(edit(untouched(s), links('a', '새 이름')), links('a')))]).toEqual([[], []])
    const own = baseOf('ceo').sections.find((x) => x.id === 'keywords') as unknown as RawCard
    expect(opsOf(s, edit(untouched(s), own))).toEqual([])
  })
  it('지우거나 감춘 카드 · 배치가 파일에서도 바뀌었으면 함께 말한다. 파일이 이미 내 것과 같으면 손댈 것이 없다', () => {
    const s = open({ cards: [links('a'), links('b'), links('c')], layout: { a: [6, 0, 6, 3] } })
    let w = withRemoved(s, untouched(s), 'a', without(s.grid, 'a', () => ({ w: 1, h: 1 })))
    w = withHidden(w, 'b', without(w.grid, 'b', () => ({ w: 1, h: 1 })))
    w = withEdited(s, w, { raw: links('c', '새 c'), card: toCard(links('c', '새 c')) }, w.grid)
    const next = open({ cards: [links('a', '밖의 a'), links('b', '밖의 b'), links('c', '새 c')], layout: { team: [0, 6, 3, 2] } })
    expect(clashes(s, w, next)).toEqual([{ what: '지운', id: 'a' }, { what: '감춘', id: 'b' }, { what: '배치' }])
    expect(Object.keys(rebase(s, w, next, toCard).edited)).toEqual([])
  })
  it('그사이 파일이 바뀌면: 손댄 것은 남고 밖의 것도 들어온다. 둘 다 고친 카드는 말한다', () => {
    const s = open({ cards: [links('a'), links('b')] })
    let w = untouched(s)
    const raw = { ...links('a'), title: '내 것' }
    w = withEdited(s, w, { raw, card: toCard(raw) }, place(w.grid, 'team', [6, 0, 3, 2], () => ({ w: 1, h: 1 })))
    const file = { cards: [links('a', '밖의 것'), links('late')] }
    const next = open(file)
    const r = rebase(s, w, next, toCard)
    expect([cardIn(next, r, 'a', toCard)!.title, !!r.grid.late, !!r.grid.b, r.grid.team[2], overlaps(r.grid), clashes(s, w, next)]).toEqual(['내 것', true, false, 3, [], [{ what: '고친', id: 'a' }]])
    expect(same(after(file, opsOf(next, r)).grid, r.grid)).toBe(true)
    // 밖에서 지운 카드를 내가 고쳤으면 새로 더하는 것이 된다
    expect(opsOf(open(), rebase(s, w, open(), toCard))[0].op).toBe('card-add')
  })
})

describe('끄는 카드의 보이는 자리', () => {
  it('왼쪽 · 오른쪽 · 위는 판의 끝에서 멈추고 아래는 막지 않는다. 판보다 넓은 카드는 옆으로 가지 않는다', () => {
    const board = { left: 100, right: 1100, top: 50 }
    const room = roomIn({ left: 600, right: 1100, top: 250 }, board)
    expect([[900, 0], [-900, 0], [0, -900], [0, 900], [-20, 30]].map(([x, y]) => keepIn(room, x, y))).toEqual([[0, 0], [-500, 0], [0, -200], [0, 900], [-20, 30]])
    expect(keepIn(roomIn({ left: 90, right: 1110, top: 50 }, board), 300, 0)).toEqual([0, 0])
  })
})
