// 파일의 격자(grid): 12칸과 24칸의 파일을 읽고, 화면에서 저장해도 그 격자의 수로 남는지. 모두 지어낸 카드와 임시 폴더로
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountHome } from '../../core-api/src/home/route.ts'
import { mountPages } from '../../core-api/src/pages.ts'
import { loadPages } from '../../../packages/db/src/data.ts'
import { applyOps, checkEdited, fileText, parseOps } from '../../../packages/db/src/home-edit.ts'
import { layer, parseHome, type HomeFile } from '../../../packages/db/src/home-file.ts'
import { CARD_SHAPES, GRID_COLS, gridOf, MAX_H, MEMO_ID, regridBox, shapeOf, type HomeBox, type HomeCard, type HomeView } from '../../../schemas/home-cards.ts'
import type { HomePageSchema } from '../../../schemas/page-schema.ts'
import { cardOf, goToOf, type RawCard } from '../src/widgets/persona-home/model/decl'
import { begin, clashes, opsOf, rebase, untouched, type HomeRead, type Start } from '../src/widgets/persona-home/model/edit'
import { arrange, hit, minOfCard, nudge, place, spotFor, without, type Box, type Grid } from '../src/widgets/persona-home/model/grid'
vi.mock('../../../packages/db/src/data.ts', async (real) => (await import('./ceo-home')).withCeoHome(await real()))

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const ROOT = new URL('../../..', import.meta.url).pathname
const { pages, homes } = loadPages()
const base = homes.find((h) => h.persona === 'ceo') as HomePageSchema
const NONE = { state: 'none' } as const

const made: string[] = []
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'home-cols-'))
  made.push(d)
  return d
}
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })))

const rows = (id: string): RawCard => ({ id, title: id, source: { kind: 'table', table: 'portal.links', row: { text: 'label' } } })
const CARDS = [rows('a'), rows('b'), { ...rows('n'), source: { kind: 'table', table: 'portal.links', show: 'count' } }, { id: 's', title: 's', source: { kind: 'shortcut', to: 'keywords' } }, { id: 'h', title: 'h', source: { kind: 'heading' } }] as RawCard[]
const LAYOUT: Record<string, Box> = { memo: [0, 0, 6, 6], a: [6, 0, 6, 4], n: [6, 4, 3, 2], s: [9, 4, 1, 1], h: [0, 6, 12, 1], b: [0, 7, 5, 3] }
const times = (g: Grid, k: number) => Object.fromEntries(Object.entries(g).map(([id, b]) => [id, b.map((n) => n * k) as unknown as HomeBox]))
const fileOf = (raw: object): HomeFile => parseHome(Buffer.from(JSON.stringify({ persona: 'ceo', ...raw })), 'ceo')
const seen = (raw: object, b = base) => layer(b, pages, fileOf(raw))
const drawn = (v: HomeView) => arrange(v.sections, v.layout, undefined, v.cols)
const overlaps = (g: Grid) => Object.keys(g).flatMap((a, i, all) => all.slice(i + 1).filter((b) => hit(g[a], g[b])).map((b) => `${a}×${b}`))
const dice = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed / 0x7fffffff)

describe('grid를 읽기', () => {
  it('cols: 12 · 24 · 없음은 그대로, 12의 다른 배수는 비율로, 그 밖은 까닭', () => {
    const read = (cols: unknown) => { const g = gridOf({ cols }); return [g.cols, g.drawn, g.known, g.problems.length, g.notes.length] }
    expect([undefined, 12, 24].map(read)).toEqual([[12, 12, true, 0, 0], [12, 12, true, 0, 0], [24, 24, true, 0, 0]])
    expect([36, 48].map(read)).toEqual([[36, 24, false, 0, 1], [48, 24, false, 0, 1]])
    for (const bad of [18, 0, -12, 12.5, '24', null, true, [24], 1e300]) expect([bad, read(bad)]).toEqual([bad, [null, 12, false, 1, 0]])
    for (const bad of ['24', 24, null, [24]]) expect([bad, gridOf(bad).cols, gridOf(bad).known, gridOf(bad).problems.length]).toEqual([bad, null, false, 1])
    expect(gridOf(undefined)).toEqual({ cols: 12, drawn: 12, known: true, problems: [], notes: [], later: [] })
  })
  it('row와 square: 틀리면 그 칸만 무시한다. 맞으면 아직 쓰지 않는다고만', () => {
    const read = (o: object) => { const g = gridOf({ cols: 24, ...o }); return [g.drawn, g.known, g.problems.map((m) => m.split(':')[0]), g.later] }
    for (const row of [44, 56, 96, 'fit']) expect([row, read({ row })]).toEqual([row, [24, true, [], ['grid.row']]])
    for (const row of [43, 97, 56.5, '56', null]) expect([row, read({ row })]).toEqual([row, [24, true, ['grid.row'], []]])
    for (const square of [true, false]) expect(read({ square })).toEqual([24, true, [], ['grid.square']])
    expect(read({ square: 'yes' })).toEqual([24, true, ['grid.square'], []])
  })
  it('모르는 칸은 까닭을 말하고 나머지는 그대로 읽는다', () => {
    const g = gridOf({ cols: 24, colz: 1 })
    expect([g.cols, g.problems.length, g.problems[0].includes('"colz"')]).toEqual([24, 1, true])
  })
})

describe('파일을 겹치기', () => {
  it('grid가 없는 파일: 응답에 더한 칸이 없고, cols 12를 적은 것과 배치가 같다', () => {
    const plain = seen({ cards: CARDS, layout: LAYOUT })
    const told = seen({ cards: CARDS, layout: LAYOUT, grid: { cols: 12 } })
    expect([plain.problems, 'cols' in plain.home, 'cols' in told.home, told.home]).toEqual([[], false, false, plain.home])
    expect(plain.home.layout).toEqual(LAYOUT)
  })
  it('두 배로 적은 24칸 파일 = 12칸 파일의 두 배. 배치가 없거나 반쯤 있어도', () => {
    const based = { ...base, layout: { memo: [0, 0, 6, 6], ...Object.fromEntries(base.sections.slice(0, 2).map((s, i) => [s.id, [6 * i, 6, 6, 8]])) } } as HomePageSchema
    for (const b of [base, based])
      for (const layout of [{}, LAYOUT, { memo: LAYOUT.memo }, { a: LAYOUT.a }]) {
        const [one, two] = [seen({ cards: CARDS, layout }, b), seen({ cards: CARDS, layout: times(layout as Grid, 2), grid: { cols: 24 } }, b)]
        expect([one.problems, two.problems, two.home.cols]).toEqual([[], [], 24])
        expect(drawn(two.home)).toEqual(times(drawn(one.home), 2))
      }
  })
  it('최소와 한도도 두 배: 12칸의 수를 24칸 파일에 적으면 작다고 말한다', () => {
    const why = (box: number[], cols = 24) => seen({ cards: CARDS, layout: { a: box }, grid: { cols } }).problems
    expect(why([18, 0, 6, 2 * MAX_H])).toEqual([])
    expect(why([0, 0, 6, 3])[0]).toContain('최소 폭 6 · 높이 4 (24칸 격자의 수)')
    expect(why([19, 0, 6, 4])[0]).toContain('24칸을 넘는다')
    expect(why([0, 0, 6, 2 * MAX_H + 1])[0]).toContain(`${2 * MAX_H}까지`)
  })
  it('36칸은 비율로 옮겨 그린다. 18칸은 까닭을 말하고 기본 배치 — 어느 쪽이든 카드는 모두 남는다', () => {
    const all = Object.keys(drawn(seen({ cards: CARDS }).home)).sort()
    const wide = seen({ cards: CARDS, layout: times(LAYOUT, 3), grid: { cols: 36 } })
    expect([wide.problems, wide.home.cols, wide.home.layout, wide.home.notes?.length, wide.gridNotes.length]).toEqual([[], 24, times(LAYOUT, 2), 1, 1])
    for (const cols of [18, 0, '24']) {
      const odd = seen({ cards: CARDS, layout: LAYOUT, grid: { cols } })
      expect([odd.problems.length, odd.home.cols, odd.home.layout]).toEqual([1, undefined, base.layout])
      expect(Object.keys(drawn(odd.home)).sort()).toEqual(all)
    }
    expect(Object.keys(drawn(wide.home)).sort()).toEqual(all)
  })
})

// 화면의 고치는 한 판
const toCard = (raw: RawCard) => cardOf(raw, { pages, goTo: goToOf(() => ({ kind: 'none', why: '-' })) })
const open = (raw: Any): Start => {
  const { home } = seen(raw)
  const read: HomeRead = { seen: 'x', writable: true, ids: [], cards: raw.cards ?? [], hidden: raw.hidden ?? [], layout: raw.layout ?? {}, base: base.sections }
  return begin(home, home.sections, read)
}
const minOf = (s: Start) => (id: string) => { const m = id === MEMO_ID ? CARD_SHAPES.memo.min : minOfCard(s.shown[id]); return { w: (m.w * s.cols) / GRID_COLS, h: (m.h * s.cols) / GRID_COLS } }

// ── 저장: 실제 길을 임시 폴더에 붙여 ──
const ORIGIN = 'http://127.0.0.1:43999'
function site(raw: object, links: object[] = []) {
  const dir = tmp()
  const path = join(dir, 'ceo.json')
  writeFileSync(path, JSON.stringify({ persona: 'ceo', ...raw }))
  const app = new Hono().basePath('/api')
  const readLinks = async () => links
  mountHome(app as never, { placeOf: () => ({ dir, own: false }), origins: new Set([ORIGIN]), readLinks: readLinks as never, log: () => {} })
  mountPages(app as never, () => dir, readLinks as never)
  const post = async (action: string, body: object = {}) => {
    const r = await app.request(`/api/home/ceo/${action}`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { status: r.status, body: (await r.json()) as Any }
  }
  const now = () => JSON.parse(readFileSync(path, 'utf8')) as Any
  const act = async (action: string, o: object) => post(action, { seen: (await post('read')).body.seen, ...o })
  const home = async () => ((await (await app.request('/api/pages?persona=ceo')).json()) as { homes: HomeView[] }).homes[0]
  return { post, now, act, home, write: (v: object) => writeFileSync(path, JSON.stringify({ persona: 'ceo', ...v })), text: () => readFileSync(path, 'utf8') }
}
const GRID = { cols: 24, square: true, row: 'fit', later: { x: [1] } }
const KEPT = { costs: [0, 60, 12, 4], 'gone-k7w3ta': [3, 50, 7, 5] } // 감춘 카드 · 이 판에 없는 카드
const FULL = { cards: CARDS, grid: GRID, hidden: ['costs', 'gone-x3g9bz'], layout: { ...times(LAYOUT, 2), ...KEPT } }

describe('저장해도 파일의 격자로 남는다', () => {
  it('API: 카드 하나를 옮기면 그 줄만 바뀐다. grid는 모르는 칸까지 그대로', async () => {
    const t = site(FULL)
    const before = t.now()
    const r = await t.act('save', { ops: [{ op: 'layout', boxes: { s: [21, 9, 3, 3] } }] })
    expect(r.status).toBe(200)
    expect(t.now()).toEqual({ ...before, layout: { ...before.layout, s: [21, 9, 3, 3] } })
    expect((await t.act('save', { ops: [{ op: 'layout', boxes: { a: [0, 0, 3, 2] } }] })).status).toBe(400) // 12칸의 최소로는 작다
  })
  it('API: 카드를 더하고 지우고 감춰도 grid와 나머지 줄은 그대로', async () => {
    const t = site(FULL)
    const before = t.now()
    for (const op of [{ op: 'card-add', card: rows('new') }, { op: 'card-remove', id: 'b' }, { op: 'hide', id: 'n' }]) expect((await t.act('save', { ops: [op] })).status).toBe(200)
    const { b: _, ...rest } = before.layout
    expect([t.now().grid, t.now().layout, t.now().hidden]).toEqual([GRID, rest, [...before.hidden, 'n']])
  })
  it('API: 받은 링크의 바로가기는 24칸에서 폭 4부터', async () => {
    const t = site({ cards: [{ id: 'r', title: 'r', source: { kind: 'shortcut', to: 'link:1' } }], grid: { cols: 24 } }, [{ id: 1, url: 'https://kiln.example/', origin: 'received', deletedAt: null }])
    const put = async (w: number) => (await t.act('save', { ops: [{ op: 'layout', boxes: { r: [12, 0, w, 2] } }] })).status
    expect([await put(3), await put(4)]).toEqual([400, 200])
    t.write({ ...t.now(), layout: { r: [22, 0, 2, 2] } })
    expect((await t.home()).layout!.r).toEqual([20, 0, 4, 2])
  })
  it('API: 이 판이 모르는 격자의 파일은 한 글자도 바꾸지 않는다', async () => {
    for (const grid of [{ cols: 36 }, { cols: 18 }, { cols: '24' }, 24]) {
      const t = site({ ...FULL, grid })
      const text = t.text()
      const read = (await t.post('read')).body
      expect([read.writable, read.why.includes('grid.cols')]).toEqual([false, true])
      for (const op of [{ op: 'layout', boxes: { s: [0, 20, 2, 2] } }, { op: 'card-add', card: rows('new') }, { op: 'hide', id: 'a' }]) expect((await t.act('save', { ops: [op] })).status).toBe(409)
      expect(t.text()).toBe(text)
    }
  })
  it('화면 밖에서 없어진 카드를 되돌릴 때: 그사이 파일의 격자가 바뀌었으면 자리도 옮긴다', async () => {
    for (const [from, to, at] of [[12, 24, [0, 14, 10, 6]], [24, 12, [0, 7, 5, 3]]] as const) {
      const of = (cols: number, cards = CARDS) => ({ cards, grid: { cols }, layout: times(Object.fromEntries(Object.entries(LAYOUT).filter(([id]) => id === MEMO_ID || cards.some((c) => c.id === id))), cols / GRID_COLS) })
      const t = site(of(from))
      expect((await t.act('seen', { id: 'b' })).status).toBe(200)
      t.write(of(to, CARDS.filter((c) => c.id !== 'b')))
      expect((await t.act('revert', { id: 'b' })).status).toBe(200)
      expect([from, t.now().grid, t.now().layout.b]).toEqual([from, { cols: to }, at])
    }
  })

  it('화면: 손대지 않으면 동작 0. 하나를 옮기면 옮긴 것과 파일에 없던 자리만 보낸다', () => {
    const everything = { ...FULL, layout: { ...FULL.layout, ...times(drawn(seen({ cards: CARDS, hidden: FULL.hidden, layout: LAYOUT }).home), 2) } }
    const s = open(everything)
    expect([s.cols, opsOf(s, untouched(s))]).toEqual([24, []])
    const grid = nudge(s.grid, 's', [1, 0, 0, 0], minOf(s), s.cols)
    expect(opsOf(s, { ...untouched(s), grid })).toEqual([{ op: 'layout', boxes: { s: [19, 8, 2, 2] } }])
    const { raw } = applyOps(fileOf(everything), base, parseOps(opsOf(s, { ...untouched(s), grid })))
    expect(raw).toEqual({ persona: 'ceo', ...everything, layout: { ...everything.layout, s: [19, 8, 2, 2] } })
  })
  it('화면: 고치는 사이 파일의 격자가 바뀌면 손댄 배치도 새 격자의 수로', () => {
    for (const [from, to] of [[12, 24], [24, 12]]) {
      const of = (cols: number) => open({ cards: CARDS, grid: { cols }, layout: times(LAYOUT, cols / GRID_COLS) })
      const [old, next] = [of(from), of(to)]
      const work = { ...untouched(old), grid: place(old.grid, 'b', times({ b: [7, 7, 5, 3] }, from / GRID_COLS).b, minOf(old), from) }
      const moved = rebase(old, work, next, toCard).grid
      expect([from, moved]).toEqual([from, times(work.grid, to / from)])
      expect(clashes(old, work, next)).toEqual([]) // 같은 배치를 다른 격자로 적은 것은 부딪힘이 아니다
    }
  })
})

describe('무작위로 — 읽고 · 옮기고 · 저장하기를 되풀이', () => {
  const least = (c: HomeCard, cols: number) => { const m = CARD_SHAPES[shapeOf(c)].min; return [(m.w * cols) / GRID_COLS, (m.h * cols) / GRID_COLS] }
  const faults = (v: HomeView, g: Grid, cols: number) => [
    ...overlaps(g),
    ...Object.entries(g).flatMap(([id, [x, y, w, h]]) => {
      const c = v.sections.find((s) => s.id === id)
      const [mw, mh] = c ? least(c, cols) : [(5 * cols) / GRID_COLS, (6 * cols) / GRID_COLS]
      return x < 0 || y < 0 || x + w > cols || w < mw || h < mh || h > (MAX_H * cols) / GRID_COLS || ![x, y, w, h].every(Number.isInteger) ? [`${id} ${g[id]}`] : []
    }),
  ]
  it('600번: 겹침 0 · 최소보다 작은 카드 0 · 격자와 감춘 줄 · 모르는 줄은 늘 그대로', () => {
    const roll = dice(175)
    const n = (max: number) => Math.floor(roll() * max)
    for (const cols of [12, 24]) {
      const k = cols / GRID_COLS
      for (let round = 0; round < 12; round++) {
        const layout = { ...KEPT, ...Object.fromEntries(CARDS.filter(() => n(3)).map((c) => [c.id, [n(cols), n(20 * k), 1 + n(cols), 1 + n(MAX_H * k)]])) } as Record<string, HomeBox>
        for (const [id, [x, y, w, h]] of Object.entries(layout)) if (x + w > cols) layout[id] = [cols - w, y, w, h]
        let file = fileOf({ cards: CARDS, grid: { ...GRID, cols }, hidden: ['costs'], layout })
        for (let step = 0; step < 25; step++) {
          const raw = (file as Any).raw
          const s = open(raw)
          const v = seen(raw).home
          expect([cols, round, step, faults(v, s.grid, cols)]).toEqual([cols, round, step, []])
          const ids = Object.keys(s.grid)
          const id = ids[n(ids.length)]
          let grid = n(2) ? place(s.grid, id, [n(cols), n(24 * k), 1 + n(cols), 1 + n(9 * k)], minOf(s), cols) : nudge(s.grid, id, ([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]] as const)[n(4)], minOf(s), cols)
          if (id !== MEMO_ID && !n(3)) grid = spotFor(without(grid, id, minOf(s), cols), id, s.shown[id], n(2) ? [n(cols), n(12 * k)] : null, minOf(s), cols).grid
          const ops = opsOf(s, { ...untouched(s), grid })
          if (!ops.length) continue
          const edited = applyOps(file, base, parseOps(JSON.parse(JSON.stringify(ops))))
          const text = fileText(edited.raw)
          checkEdited(base, pages, { before: file, confirmed: NONE, edited, text, next: NONE })
          file = fileOf(JSON.parse(text))
          const now = (file as Any).raw
          expect([now.grid, now.layout.costs, now.layout['gone-k7w3ta'], drawn(seen(now).home)]).toEqual([{ ...GRID, cols }, KEPT.costs, KEPT['gone-k7w3ta'], grid])
        }
      }
    }
  }, 120_000)
  it('아무 12칸 배치나 두 배로 적으면 그린 자리도 두 배다. 36칸에서 옮겨도 겹침 0 · 최소 이상', () => {
    const roll = dice(24)
    const n = (max: number) => Math.floor(roll() * max)
    for (let i = 0; i < 300; i++) {
      const layout = Object.fromEntries([...CARDS, { id: 'memo' }].filter(() => n(4)).map(({ id }) => { const c = seen({ cards: CARDS }).home.sections.find((x) => x.id === id); const [w, h] = c ? least(c, 12) : [5, 6]; const W = w + n(13 - w); return [id, id === 'memo' ? [0, 0, W, h + n(9 - h)] : [n(13 - W), n(24), W, h + n(9 - h)]] })) as Record<string, Box>
      const at = (k: number) => seen({ cards: CARDS, layout: times(layout, k), grid: { cols: 12 * k } })
      const [one, two] = [at(1), at(2)]
      expect([i, one.problems, two.problems, drawn(two.home)]).toEqual([i, [], [], times(drawn(one.home), 2)])
      const off = Object.fromEntries(Object.entries(times(layout, 3)).map(([id, [x, y, w, h]]) => [id, id === 'memo' ? [x, y, w, h] : [Math.min(x + n(3), 36 - w), y + n(3), w, h]]))
      const odd = seen({ cards: CARDS, layout: off, grid: { cols: 36 } })
      expect([i, odd.problems, faults(odd.home, drawn(odd.home), 24)]).toEqual([i, [], []])
    }
  }, 60_000)
  it('옮겨 적기: 12 → 24 → 12는 제자리', () => {
    for (const b of Object.values(LAYOUT)) expect(regridBox(regridBox([...b] as HomeBox, 12, 24), 24, 12)).toEqual(b)
  })
})

describe('pnpm schema:check', () => {
  const check = (raw: object) => {
    const dir = tmp()
    writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', ...raw }))
    const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts')], { env: { PATH: process.env.PATH, MADELEINE_HOME_DIR: dir }, encoding: 'utf8' })
    return { status: r.status, text: r.stdout + r.stderr }
  }
  it('square와 row는 아직 쓰지 않는다고, 모르는 격자는 그대로 둔다고 말한다. 틀린 것이 아니다', () => {
    const on = check({ grid: { cols: 24, square: true, row: 'fit' } })
    expect([on.status, on.text.includes('grid.square · grid.row: 이 판은 아직 쓰지 않는다')]).toEqual([0, true])
    const wide = check({ grid: { cols: 36 } })
    expect([wide.status, wide.text.includes('이 판이 모르는 격자')]).toEqual([0, true])
    expect(check({ cards: [] }).text.includes('grid.')).toBe(false)
  }, 60_000)
  it('틀린 cols · row는 까닭과 함께 실패', () => {
    const bad = check({ grid: { cols: 18, row: 43 } })
    expect([bad.status, bad.text.includes('grid.cols: "18"'), bad.text.includes('grid.row: "43"')]).toEqual([1, true, true])
  }, 60_000)
})
