// 판마다 기본 카드가 빠지고 더해질 때의 홈 (이슈 #145): 앞 판에서 저장한 배치를 새 판에서 열고, 새 판에서 저장한 것을 앞 판에서 연다.
// 파일을 쓰지 않는다 — 글을 그대로 겹쳐 본다. 실제 두 판(작업실의 선언 · 공개판에 덮는 선언)은 둘 다 있는 저장소에서만
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadPages } from '../../../packages/db/src/data.ts'
import { applyOps, checkEdited, fileText } from '../../../packages/db/src/home-edit.ts'
import { layer, parseHome, type HomeFile } from '../../../packages/db/src/home-file.ts'
import { HOME_LIMITS, MEMO_ID, type HomeBox, type HomeView } from '../../../schemas/home-cards.ts'
import { homeReadOf } from '../../../schemas/home-reads.ts'
import type { HomePageSchema, HomeSection } from '../../../schemas/page-schema.ts'
import { arrange, hit, rowsOf, sameBox, type Grid } from '../src/widgets/persona-home/model/grid'

const { pages } = loadPages()
const NONE = { state: 'none' } as const
const open = (base: HomePageSchema, file: HomeFile) => layer(base, pages, file, NONE)
const gridOf = (v: HomeView) => arrange(v.sections, v.layout, (c) => homeReadOf(c.source.table ?? '')?.max)
// 화면의 끝내기: 선 카드의 자리를 모두 적는다 (model/edit.ts opsOf)
function save(base: HomePageSchema, file: HomeFile, grid: Grid): HomeFile {
  const edited = applyOps(file, base, [{ op: 'layout', boxes: Object.fromEntries(Object.entries(grid).map(([id, b]) => [id, [...b]])) }])
  const text = fileText(edited.raw)
  checkEdited(base, pages, { before: file, confirmed: NONE, edited, text, next: NONE })
  return parseHome(Buffer.from(text), base.persona)
}
const rawOf = (f: HomeFile) => (f.state === 'ok' ? f.raw : {}) as { layout: Record<string, HomeBox>; hidden?: string[]; note?: string }
const overlaps = (g: Grid) => Object.keys(g).flatMap((a, i, all) => all.slice(i + 1).filter((b) => hit(g[a], g[b])).map((b) => `${a}×${b}`))
// 아래에 카드가 있는데 통째로 빈 줄
const gaps = (g: Grid) => Array.from({ length: rowsOf(g) }, (_, y) => y).filter((y) => !Object.values(g).some((b) => b[1] <= y && y < b[1] + b[3]))
const ids = (b: HomePageSchema) => [MEMO_ID, ...b.sections.map((s) => s.id)].sort()

const FIRST = new URL('../../../release/files/first/schemas/pages/', import.meta.url)
const WORK = new URL('../../../schemas/pages/', import.meta.url)
const both = existsSync(FIRST)
const read = (root: URL, who: string) => JSON.parse(readFileSync(new URL(`${who}/home.json`, root), 'utf8')) as HomePageSchema

const section = (id: string, over: object = {}): HomeSection => ({ id, title: id, weight: 'normal', empty: '-', source: { kind: 'table', ref: '-', table: 'portal.links', row: { text: 'label' } }, ...over }) as HomeSection
const base = (sections: string[], layout?: Record<string, HomeBox>): HomePageSchema => ({ id: 'ceo.home', persona: 'ceo', route: '', title: '오늘', view: 'home', sections: sections.map((s) => section(s)), ...(layout && { layout }) }) as HomePageSchema
const file = (raw: object): HomeFile => parseHome(Buffer.from(JSON.stringify({ persona: 'ceo', ...raw })), 'ceo')

describe('판 사이를 오가기', () => {
  it.runIf(both)('작업실의 홈에서 저장한 배치 ↔ 공개판의 홈: 까닭 0 · 겹침 0 · 빈 줄 0 · 빠진 카드의 줄은 남는다', () => {
    for (const who of ['ceo', 'writer', 'parent'])
      for (const [from, to] of [[WORK, FIRST], [FIRST, WORK]] as const) {
        const [a, b] = [read(from, who), read(to, who)]
        const at = open(a, NONE)
        const saved = save(a, NONE, gridOf(at.home))
        const there = open(b, saved)
        const g = gridOf(there.home)
        expect([who, there.problems, Object.keys(g).sort(), overlaps(g), gaps(g)]).toEqual([who, [], ids(b), [], []])
        // 새 판에서 저장해도 앞 판의 줄이 그대로 있고, 앞 판으로 돌아가면 그 자리에 선다
        const again = save(b, saved, g)
        const gone = Object.keys(rawOf(saved).layout).filter((id) => !ids(b).includes(id))
        for (const id of gone) expect([who, id, rawOf(again).layout[id]]).toEqual([who, id, rawOf(saved).layout[id]])
        const back = open(a, again)
        const h = gridOf(back.home)
        expect([who, back.problems, Object.keys(h).sort(), overlaps(h), gaps(h)]).toEqual([who, [], ids(a), [], []])
      }
  })
  it.runIf(both)('작가의 홈: 새 링크 카드가 내 카드 사이에 끼지 않고 메모 아래의 빈 자리에 선다', () => {
    const [a, b] = [read(WORK, 'writer'), read(FIRST, 'writer')]
    const g = gridOf(open(b, save(a, NONE, gridOf(open(a, NONE).home))).home)
    expect([g.books, g.published, g.links]).toEqual([[6, 0, 6, 5], [6, 5, 6, 3], [0, 6, 6, 3]])
  })
  it('처음 자리가 내 배치와 어울리면 그 자리에, 내 카드의 차례는 그대로', () => {
    const b = base(['new', 'mine'], { memo: [0, 0, 6, 6], new: [6, 0, 6, 6], mine: [0, 6, 12, 3] })
    expect(gridOf(open(b, file({ layout: { mine: [6, 16, 6, 5], old: [6, 0, 6, 7] } })).home)).toEqual({ memo: [0, 0, 6, 6], new: [6, 0, 6, 6], mine: [6, 6, 6, 5] })
    // 메모의 크기만 바꿨으면 내 배치가 아니다 — 처음 자리 그대로에서 비켜선다
    expect(gridOf(open(b, file({ layout: { memo: [0, 0, 6, 7] } })).home)).toEqual({ memo: [0, 0, 6, 7], new: [6, 0, 6, 6], mine: [0, 7, 12, 3] })
    expect(open(b, NONE).home).toEqual(b)
  })
  it('지어낸 배치 여럿에서도 겹침 · 빈 줄이 없고, 내 카드끼리의 위아래가 바뀌지 않는다', () => {
    let n = 7
    const dice = (k: number) => ((n = (n * 1103515245 + 12345) & 0x7fffffff), Math.floor((n / 0x7fffffff) * k))
    for (let i = 0; i < 300; i++) {
      const box = (): HomeBox => {
        const w = 3 + dice(10)
        return [dice(13 - w), dice(20), w, 2 + dice(6)]
      }
      const b = base(['a', 'b', 'x', 'y'], { memo: [0, 0, 6, 6], a: [6, 0, 6, 3], b: [6, 3, 6, 3], x: [0, 6, 12, 3], y: box() })
      const layout = { memo: [0, 0, 5 + dice(4), 6 + dice(2)], a: box(), b: box(), old: box(), older: box() }
      const r = open(b, file({ layout }))
      const g = gridOf(r.home)
      expect([r.problems, Object.keys(g).sort(), overlaps(g), gaps(g)]).toEqual([[], ids(b), [], []])
      const alone = arrange(r.home.sections.filter((s) => ['a', 'b'].includes(s.id)), r.home.layout)
      if (alone.a[1] + alone.a[3] <= alone.b[1] && alone.a[0] < alone.b[0] + alone.b[2] && alone.b[0] < alone.a[0] + alone.a[2]) expect(g.a[1]).toBeLessThan(g.b[1])
    }
  })
})

describe('이 판에 없는 카드의 줄', () => {
  const b = base(['links', 'keywords'])
  const said = (raw: object) => open(b, file(raw))
  it('까닭 없이 넘기고 이름만 알린다. 있는 카드와 비슷하면 잘못 적은 것으로 말한다 — 그 카드의 줄이 따로 있으면 아니다', () => {
    const r = said({ layout: { issues: [0, 6, 6, 2] }, hidden: ['next', 'issues'] })
    expect([r.problems, r.absent, r.home.problems, r.home.hiddenCards]).toEqual([[], ['next', 'issues'], undefined, undefined])
    expect(said({ layout: { link: [6, 0, 6, 3] } }).problems[0]).toContain('`links`를 쓰려 했나')
    expect(said({ layout: { meno: [0, 0, 6, 6] } }).problems[0]).toContain('`memo`를 쓰려 했나')
    expect(said({ hidden: ['keyword'] }).problems[0]).toContain('hidden[0]')
    expect(said({ layout: { link: [6, 0, 6, 3], links: [6, 3, 6, 3] }, hidden: ['keyword', 'keywords'] }).problems).toEqual([])
    for (const bad of ['Links!', '', 'x'.repeat(61)]) expect([bad, said({ layout: { [bad]: [0, 0, 6, 3] } }).problems.length]).toEqual([bad, 1])
  })
  it('저장해도 다른 칸과 함께 남고, 한도를 넘을 때만 오래된 것부터 뺀다', () => {
    const old = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`old-${i}-card`, [0, 0, 6, 2]]))
    const start = file({ note: '내 글', hidden: ['next'], layout: old(59) })
    const saved = rawOf(save(b, start, gridOf(open(b, start).home)))
    expect([saved.note, saved.hidden, Object.keys(saved.layout).length]).toEqual(['내 글', ['next'], HOME_LIMITS.layout])
    expect(['old-0-card', 'old-1-card', 'old-2-card', 'links', 'keywords', MEMO_ID].map((id) => id in saved.layout)).toEqual([false, false, true, true, true, true])
    const full = file({ hidden: Array.from({ length: 60 }, (_, i) => `old-${i}-card`) })
    const { raw } = applyOps(full, b, [{ op: 'hide', id: 'links' }])
    expect([(raw.hidden as string[]).length, (raw.hidden as string[])[0], (raw.hidden as string[]).at(-1)]).toEqual([60, 'old-1-card', 'links'])
  })
  it('없던 카드가 돌아오면 저장해 둔 자리에 선다', () => {
    const r = open(base(['links', 'issues']), file({ layout: { links: [6, 0, 6, 3], issues: [0, 6, 6, 2] } }))
    expect(sameBox(gridOf(r.home).issues, [0, 6, 6, 2])).toBe(true)
  })
})
