import { CARD_SHAPES, GRID_COLS, maxHIn, MEMO_ID, minOf as minOfShape, shapeOf, spanIn, type HomeBox, type HomeCard, type Span } from '@schemas/home-cards'

// 12칸 격자의 배치 계산 — 순수 함수 (docs/plan/plan-persona-home-next.md 새 7 · 새 9-2 · 새 9-6). 저장하는 것은 카드마다 [x, y, 폭, 높이] 넷뿐이고
// 화면은 그 수를 grid-column · grid-row에 적는다. 끌기 · 단추 · 키보드 · 더하기가 모두 이 파일을 부른다. 메모(MEMO_ID)는 자리가 늘 왼쪽 맨 위이고 크기만 바뀐다.
// 메모가 없는 판(상황의 홈)의 배치에는 MEMO_ID가 없다 — 배치에 있을 때만 그 자리를 잡는다
export const ONE_COLUMN_BELOW = 820 // 본문 폭(px)이 이보다 좁으면 한 줄 (창 1208px) — 바로가기 폭 2칸에서 다섯 글자 이름이 안 잘리는 가장 좁은 폭
export type Box = Readonly<HomeBox>
export type Grid = Readonly<Record<string, Box>>
export type MinOf = (id: string) => Span
// cols = 그리는 격자의 칸 수. 배치(Grid)의 수와 MinOf는 그 격자의 것이고, 카드 꼴의 크기(minOfCard · startSize)는 기준 칸이라 쓰는 자리에서 spanIn으로 곱한다

// 카드의 최소 (기준 칸). 받은 링크는 폭 2부터, 기다리는 카드는 앞 모습과 새 모습 둘 다 들어가는 크기 (어느 쪽으로 답해도 자리가 맞게)
export function minOfCard(c: HomeCard): Span {
  const now = c.min ?? minOfShape(shapeOf(c), !!c.go && 'received' in c.go)
  if (!c.pending) return now
  const next = minOfShape(shapeOf(c.pending), !!c.pendingGo && 'received' in c.pendingGo)
  return { w: Math.max(now.w, next.w), h: Math.max(now.h, next.h) }
}

export const hit = (a: Box, b: Box) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
export const fit = ([x, y, w, h]: Box, min: Span, cols: number = GRID_COLS): Box => {
  const width = clamp(w, min.w, cols)
  return [clamp(x, 0, cols - width), Math.max(0, y), width, clamp(h, min.h, maxHIn(cols))]
}
// 읽는 차례 = 위에서 아래, 왼쪽에서 오른쪽 (DOM 차례 = Tab 차례)
export const readingOrder = (g: Grid) => Object.keys(g).sort((a, b) => g[a][1] - g[b][1] || g[a][0] - g[b][0])
export const sameBox = (a: Box | undefined, b: Box | undefined) => !!a && !!b && a.every((n, i) => n === b[i])
export const same = (a: Grid, b: Grid) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => sameBox(a[k], b[k]))
// 격자의 줄 수 (여러 배치 중 가장 긴 것)
export const rowsOf = (...gs: Grid[]) => Math.max(0, ...gs.flatMap((g) => Object.values(g).map((b) => b[1] + b[3])))
export const taken = (g: Grid, x: number, y: number) => Object.values(g).some((b) => hit(b, [x, y, 1, 1]))
const isFree = (g: Grid, b: Box, cols: number) => b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= cols && Object.values(g).every((o) => !hit(b, o))

// 겹침을 풀고 위로 붙인다: 메모 다음에 middle(가운데 높이)의 차례로 하나씩 → 겹침은 늘 0, 빈 줄도 안 남는다
function pack(want: Grid, middle: (id: string) => number, cols: number, first?: string): Grid {
  const next: Record<string, Box> = Object.hasOwn(want, MEMO_ID) ? { [MEMO_ID]: want[MEMO_ID] } : {}
  const order = Object.keys(want).filter((k) => k !== MEMO_ID).sort((a, b) => middle(a) - middle(b) || (a === first ? -1 : b === first ? 1 : want[a][0] - want[b][0]))
  for (const k of order) {
    const [x, , w, h] = want[k]
    let y = want[k][1]
    while (!isFree(next, [x, y, w, h], cols)) y++
    while (y > 0 && isFree(next, [x, y - 1, w, h], cols)) y--
    next[k] = [x, y, w, h]
  }
  return next
}

// id를 box로. 나머지가 비켜선다
export function place(g: Grid, id: string, box: Box, minOf: MinOf, cols: number = GRID_COLS): Grid {
  const want: Grid = { ...g, [id]: fit(id === MEMO_ID ? [0, 0, box[2], box[3]] : box, minOf(id), cols) }
  // 자리는 그대로 크기만 바꿀 때는 바꾸기 전의 가운데로 줄을 선다 → 커진 카드가 제자리를 지키고 이웃이 비켜선다
  const stays = id !== MEMO_ID && box[0] === g[id][0] && box[1] === g[id][1]
  return pack(want, (k) => (stays && k === id ? g[id][1] + g[id][3] / 2 : want[k][1] + want[k][3] / 2), cols, id)
}

// 키 한 번 = 눈에 보이는 한 걸음. 위아래는 이웃 카드를 넘을 때까지 (한 칸은 위로 붙어 되돌아오므로)
export function nudge(g: Grid, id: string, [dx, dy, dw, dh]: readonly [number, number, number, number], minOf: MinOf, cols: number = GRID_COLS): Grid {
  const [x, y, w, h] = g[id]
  for (let n = 1; n <= (dy ? 2 * maxHIn(cols) : 1); n++) {
    const next = place(g, id, [x + dx, y + dy * n, w + dw, h + dh], minOf, cols)
    if (!same(g, next)) return next
  }
  return g
}

export function without(g: Grid, id: string, minOf: MinOf, cols: number = GRID_COLS): Grid {
  const { [id]: _, ...rest } = g
  if (!Object.hasOwn(rest, MEMO_ID)) return pack(rest, (k) => rest[k][1] + rest[k][3] / 2, cols)
  return place(rest, MEMO_ID, rest[MEMO_ID], minOf, cols)
}

// ── 새 카드의 자리 (새 9-6) ──
// first = 처음 크기 그대로 · smaller = 빈 자리에 맞춰 줄임 · push = 최소로도 안 들어가 이웃을 민다
export type Spot = { box: Box; how: 'first' | 'smaller' | 'push'; grid: Grid; moved: number } // moved = 비켜서는 카드 수
// cell = 누른 빈 칸 (없으면 처음 크기가 그대로 들어가는 첫 빈 자리)
// 누른 칸에서 시작하는 가장 큰 것 → 누른 칸을 품는 가장 큰 것 → 최소 크기로 놓고 민다. 놓은 뒤에는 다른 카드처럼 위로 붙는다
export function spotFor(g: Grid, id: string, card: HomeCard, cell: readonly [number, number] | null, minOf: MinOf, cols: number = GRID_COLS): Spot {
  const first = spanIn(CARD_SHAPES[shapeOf(card)].start, cols)
  const min = spanIn(minOfCard(card), cols)
  const land = (want: Box, how: Spot['how']): Spot => {
    const grid = place({ ...g, [id]: want }, id, want, (k) => (k === id ? min : minOf(k)), cols)
    return { box: grid[id], how, grid, moved: Object.keys(g).filter((k) => !sameBox(g[k], grid[k])).length }
  }
  if (!cell) return land(firstFree(g, 0, cols, first, cols), 'first')
  const [cx, cy] = cell
  const best = (starts: boolean) => {
    let top: Box | null = null
    for (let w = first.w; w >= min.w; w--)
      for (let h = first.h; h >= min.h; h--)
        for (let x = cx; x >= (starts ? cx : cx - w + 1); x--)
          for (let y = cy; y >= (starts ? cy : cy - h + 1); y--) if ((!top || w * h > top[2] * top[3]) && isFree(g, [x, y, w, h], cols)) top = [x, y, w, h]
    return top as Box | null
  }
  const box = best(true) ?? best(false)
  if (box) return land(box, box[2] === first.w && box[3] === first.h ? 'first' : 'smaller')
  return land([Math.min(cx, cols - min.w), cy, min.w, min.h], 'push')
}
function firstFree(g: Grid, from: number, to: number, { w, h }: Span, cols: number): Box {
  for (let y = 0; ; y++) for (let x = from; x + w <= to; x++) if (isFree(g, [x, y, w, h], cols)) return [x, y, w, h]
}

// ── 줄이 몇이나 들어가나 ── 카드의 안: 테두리 2 · 머리 44 · 아래 여백 8(표시가 있으면 띠 16). persona-home.css와 같은 수
// h는 모두 기준 줄의 수다 (촘촘한 격자에서는 0.5도 온다 — baseRows)
// 줄의 글은 두 줄까지 바꿔 보인다 → 줄마다 높이가 다르다. 여기서는 가장 낮을 때의 수(그려 볼 만큼)를 세고, 다 안 들어가는 줄은 CSS가 통째로 가린다
const ROW_PX = { one: 30, tall: 48 } as const
export const TABLE_PX = { head: 28, row: 32 } as const // 표 카드: 열 이름과 줄 (persona-home.css .home-card__table)
export const LINK_ROW_PX = 44 // 링크의 줄: 이름 한 줄과 갈 곳 한 줄, 늘 이 높이 (persona-home.css [data-links])
const ROW_FULL_PX = { one: 46, tall: 48 } as const // 처음 크기를 정할 때: 글이 모두 두 줄이어도 들어가게 (곁글을 아래에 두는 줄은 글이 카드 폭을 다 써서 거의 한 줄이다)
const CELL_PX = 68 // 한 줄 56 + 사이 12
export const baseRows = (h: number, cols: number) => (h * GRID_COLS) / cols
export const roomFor = (h: number, marked: boolean) => h * CELL_PX - 12 - 2 - 44 - (marked ? 16 : 8)
export const rowsFit = (h: number, tall: boolean, marked: boolean, links = false) => Math.max(1, Math.floor(roomFor(h, marked) / (links ? LINK_ROW_PX : ROW_PX[tall ? 'tall' : 'one'])))
// 표 카드에서 그려 볼 줄의 수. 숨은 열의 이름이 자리를 쓰면 카드가 더 줄인다
export const tableRowsFit = (h: number, marked: boolean) => Math.max(1, Math.floor((roomFor(h, marked) - TABLE_PX.head) / TABLE_PX.row))
export const isLinks = (c: HomeCard) => c.source.table === 'portal.links'
// 곁글이 셋을 넘보면 한 줄에 다 못 들어간다 → 글 아래에 곁글을 한 줄 더 (작가 홈의 책 · 교정). 링크의 줄은 늘 아래에 갈 곳이 선다
export const isTall = (c: HomeCard) => isLinks(c) || (c.source.row?.meta?.length ?? 0) + (c.source.row?.counts?.length ?? 0) > 2

// ── 배치에 적히지 않은 카드의 자리 ── 지금까지의 두 줄 모습: 메모와 그 아래 작은 것(aside)이 왼쪽 여섯 칸, 먼저 볼 것과 나머지가 오른쪽 여섯 칸.
// 저마다 제 쪽의 첫 빈 자리에 선다 — 배치가 하나도 없으면 두 줄이 되고, 있으면 빈 곳을 찾는다
const HALF = GRID_COLS / 2
const SHOWN_ROWS = 5
const START_MAX_H = 10 // 저절로 정하는 처음 크기는 여기까지. 더 크게는 사람이 늘린다 (MAX_H)
export function startSize(c: HomeCard, max = SHOWN_ROWS): Span {
  const shape = shapeOf(c)
  if (shape === 'count' || shape === 'shortcut' || shape === 'turns' || shape === 'now' || shape === 'services' || shape === 'calendar') return CARD_SHAPES[shape].start
  if (shape === 'table') return { w: HALF, h: CARD_SHAPES.table.start.h }
  if (shape === 'heading') return { w: HALF, h: 1 } // 제 쪽의 폭까지만
  if (shape === 'notice') return { w: HALF, h: CARD_SHAPES.notice.start.h }
  let h: number = CARD_SHAPES.rows.min.h
  while (h < START_MAX_H && roomFor(h, !!c.check) < max * (isLinks(c) ? LINK_ROW_PX : ROW_FULL_PX[isTall(c) ? 'tall' : 'one'])) h++
  return { w: HALF, h }
}

export function arrange(cards: readonly HomeCard[], boxes: Grid = {}, maxRows?: (c: HomeCard) => number | undefined, cols: number = GRID_COLS, memo = true): Grid {
  const [half, minIn] = [spanIn({ w: HALF, h: 0 }, cols).w, (c: HomeCard) => spanIn(minOfCard(c), cols)]
  const given: Record<string, Box> = !memo ? {} : { [MEMO_ID]: fit(boxes[MEMO_ID] ?? [0, 0, spanIn(CARD_SHAPES.memo.start, cols).w, spanIn(CARD_SHAPES.memo.start, cols).h], spanIn(CARD_SHAPES.memo.min, cols), cols) }
  for (const c of cards) if (Object.hasOwn(boxes, c.id)) given[c.id] = fit(boxes[c.id], minIn(c), cols)
  let want: Grid = given
  const packed = (w: Grid) => pack(w, (k) => w[k][1] + w[k][3] / 2, cols)
  // 내 배치에 없는 기본 카드: 저장소의 처음 자리에 끼운 것과 빈 자리에 세운 것 가운데 홈이 짧은 쪽. 넓은 카드는 반 폭으로도 세워 본다
  for (const c of cards) {
    if (!c.start || Object.hasOwn(given, c.id)) continue
    const first = fit(c.start, minIn(c), cols)
    const [, , w, h] = first
    const now = packed(want)
    const [free] = [firstFree(now, 0, cols, { w, h }, cols), firstFree(now, 0, cols, { w: Math.max(minIn(c).w, Math.min(w, half)), h }, cols)].sort((a, b) => a[1] - b[1])
    const [there, spot] = [{ ...want, [c.id]: first }, { ...now, [c.id]: free }]
    want = rowsOf(packed(there)) <= rowsOf(spot) ? there : spot
  }
  const g: Record<string, Box> = { ...packed(want) }
  const rest = cards.filter((c) => !Object.hasOwn(g, c.id))
  // 먼저 볼 것부터. 다만 이미 적힌 배치에 새로 더해진 기본 lead는 맨 뒤에 — 자리를 적지 않은 다른 카드를 밀지 않게 (이슈 #243)
  const placed = rest.length < cards.length
  const rank = (c: HomeCard) => (c.weight !== 'lead' ? 1 : placed && !c.mine ? 2 : 0)
  for (const c of rest.sort((a, b) => rank(a) - rank(b))) {
    const from = c.weight === 'aside' ? 0 : half
    g[c.id] = firstFree(g, from, from + half, spanIn(startSize(c, maxRows?.(c)), cols), cols)
  }
  return g
}

// 끄는 카드가 판 안에서 움직일 수 있는 폭(px): 왼쪽 · 오른쪽 · 위. 아래는 막지 않는다 — 새 줄에 놓을 수 있다
export type Room = readonly [left: number, right: number, top: number]
type Edges = Pick<DOMRect, 'left' | 'right' | 'top'>
export const roomIn = (card: Edges, board: Edges): Room => [Math.min(0, board.left - card.left), Math.max(0, board.right - card.right), Math.min(0, board.top - card.top)]
export const keepIn = ([left, right, top]: Room, dx: number, dy: number): [number, number] => [Math.max(left, Math.min(dx, right)), Math.max(top, dy)]
