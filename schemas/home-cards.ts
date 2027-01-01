// 내 카드 파일(자료 폴더의 home/<페르소나>.json)의 모양 (docs/plan/plan-persona-home-next.md 새 3 · 새 7 · 새 9-1).
// 화면 · API · schema:check가 같이 쓰는 순수 TS. 파일을 읽어 저장소의 home.json 위에 겹치는 일은 packages/db/src/home-file.ts,
// 사람 · 에이전트가 읽는 설명은 schemas/home-cards.schema.json과 schemas/README.md
import type { Dress } from './card-look.ts'
import type { HomePageSchema, HomeSection } from './page-schema.ts'
import { hint, quote, tooMany, unknownKeys } from './unknown-keys.ts'

// ── 카드 꼴의 칸 — 여기 한 곳에만 (새 9-1 · 잰 근거는 새 9-2). 파일 검사 · 화면 격자 · 안내문이 이 표를 읽는다 ──
// min = 이보다 작아지지 않는다 · start = 처음 놓을 때의 크기. 최대는 모든 꼴이 폭 GRID_COLS · 높이 MAX_H
export const GRID_COLS = 12
export const MAX_H = 20
export const CARD_SHAPES = {
  shortcut: { name: '바로가기', min: { w: 1, h: 1 }, start: { w: 2, h: 1 } }, // source.kind: "shortcut". 폭이 모양을 정한다 — 1이면 아이콘만, 2부터 이름과 갈 곳 (새 9-10)
  count: { name: '세기', min: { w: 2, h: 2 }, start: { w: 3, h: 2 } }, // source.show: "count"
  rows: { name: '줄', min: { w: 3, h: 2 }, start: { w: 6, h: 3 } },
  table: { name: '표', min: { w: 3, h: 3 }, start: { w: 8, h: 5 } }, // source.show: "table" (이슈 #259)
  turns: { name: '내 차례', min: { w: 3, h: 2 }, start: { w: 6, h: 7 } }, // source.kind: "file" + table: ISSUE_TURNS. 막대와 목록 (docs/plan/plan-issue-turn-card.md 5-3)
  now: { name: '지금', min: { w: 3, h: 2 }, start: { w: 6, h: 8 } }, // source.kind: "file" + table: NOW. 칸 셋이 가득 차도(5 · 5 · 3) 셋째 칸까지 보이는 높이 (이슈 #243, docs/spec/spec-now-card.md)
  services: { name: '내 로컬 서비스', min: { w: 3, h: 2 }, start: { w: 6, h: 5 } }, // source.kind: "file" + table: LOCAL_SERVICES (이슈 #151)
  document: { name: '문서', min: { w: 3, h: 2 }, start: { w: 6, h: 4 } }, // source.kind: "document". 자료 폴더의 마크다운 문서 하나를 읽기만 (docs/spec/spec-document-card.md)
  calendar: { name: '달력', min: { w: 2, h: 2 }, start: { w: 6, h: 7 } }, // source.kind: "calendar". 작으면 다가오는 공휴일 → 격자 차례로 빠지고 오늘이 남는다 (docs/plan/plan-home-calendar.md 14절)
  heading: { name: '구분 제목', min: { w: 2, h: 1 }, start: { w: 12, h: 1 } }, // source.kind: "heading". 자료도 갈 곳도 없는 글 한 줄 (새 9-10)
  notice: { name: '안내', min: { w: 3, h: 2 }, start: { w: 3, h: 2 } },
  memo: { name: '메모', min: { w: 3, h: 6 }, start: { w: 6, h: 6 } }, // 왼쪽 맨 위 고정 — 카드로 선언하지 않고, 크기만 layout에 MEMO_ID로 적는다
} as const
export type CardShape = keyof typeof CARD_SHAPES
// ── 격자 (파일의 grid) ── 기준 칸 = 12칸 격자의 한 칸. 위의 표와 저장소의 기본 배치는 늘 기준 칸의 수다.
// 촘촘한 격자는 기준 칸을 똑같이 나눈 것이고 카드 사이는 그대로다 → 수를 배수(k)만큼 곱하면 화면의 자리가 같다
export const DRAWN_COLS = [12, 24] as const // 이 판이 그리는 격자
export const GRID_KEYS = ['cols', 'square', 'row'] as const
export const ROW_PX = { min: 44, max: 96 } as const
const scaleOf = (cols: number) => cols / GRID_COLS
// cols = layout의 수가 어느 격자의 것인가 (null = 알 수 없어 layout을 쓰지 않는다) · drawn = 그릴 격자 · known = 이 판이 아는 격자라 화면에서 저장해도 된다
// notes = 틀린 것이 아닌 말 · later = 아직 모양에 쓰지 않는 칸 (schema:check만 말한다)
export type HomeGrid = { cols: number | null; drawn: number; known: boolean; problems: string[]; notes: string[]; later: string[] }
export function gridOf(raw: unknown): HomeGrid {
  const out: HomeGrid = { cols: GRID_COLS, drawn: GRID_COLS, known: true, problems: [], notes: [], later: [] }
  if (raw === undefined) return out
  const lost = (why: string): HomeGrid => ({ ...out, cols: null, known: false, problems: [`${why}. layout을 읽지 않고 기본 배치를 그린다`, ...out.problems] })
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return lost('grid: { "cols": 12 } 꼴이어야 한다')
  const { cols = GRID_COLS, square, row } = raw as Record<string, unknown>
  out.problems.push(...unknownKeys('grid', raw as Record<string, unknown>, GRID_KEYS))
  if (square !== undefined && typeof square !== 'boolean') out.problems.push(`grid.square: ${quote(square)} — true나 false. 이 칸만 무시한다`)
  else if (square !== undefined) out.later.push('grid.square')
  const rowOk = row === 'fit' || (Number.isInteger(row) && (row as number) >= ROW_PX.min && (row as number) <= ROW_PX.max)
  if (row !== undefined && !rowOk) out.problems.push(`grid.row: ${quote(row)} — ${ROW_PX.min} ~ ${ROW_PX.max}의 정수나 "fit". 이 칸만 무시한다`)
  else if (row !== undefined) out.later.push('grid.row')
  if (!Number.isSafeInteger(cols) || (cols as number) <= 0 || (cols as number) % GRID_COLS) return lost(`grid.cols: ${quote(cols)} — 따옴표 없는 수 ${DRAWN_COLS.join('나 ')}여야 한다`)
  const n = cols as number
  if (DRAWN_COLS.some((c) => c === n)) return { ...out, cols: n, drawn: n }
  const finest = Math.max(...DRAWN_COLS)
  return { ...out, cols: n, drawn: finest, known: false, notes: [`grid.cols: ${n}은 이 판이 모르는 격자다 — 비율로 옮겨 그리고 파일은 그대로 둔다`] }
}
// 다른 격자의 수로. 네 변을 가까운 칸에 붙인다 (나누어떨어지면 잃는 것이 없다). 겹침을 푸는 일은 화면 몫
export function regridBox([x, y, w, h]: HomeBox, from: number, to: number): HomeBox {
  if (from === to) return [x, y, w, h]
  const at = (n: number) => Math.round((n * to) / from)
  return [at(x), at(y), Math.max(1, at(x + w) - at(x)), Math.max(1, at(y + h) - at(y))]
}
// 기준 칸의 크기를 그 격자의 수로
export const spanIn = ({ w, h }: Span, cols: number): Span => ({ w: w * scaleOf(cols), h: h * scaleOf(cols) })
export const maxHIn = (cols: number) => MAX_H * scaleOf(cols)

export const MEMO_ID = 'memo' // layout에서만 쓰는 이름 — 카드의 id로는 쓰지 못한다

// 꼴은 선언에서 저절로 나온다. 카드에 사람이 적지 않는다
export function shapeOf({ source: s }: Pick<HomeSection, 'source'>): CardShape {
  if (s.kind === 'shortcut' || s.kind === 'heading' || s.kind === 'document' || s.kind === 'calendar') return s.kind
  if (s.kind === 'table') return s.show === 'count' || s.show === 'table' ? s.show : 'rows'
  return turnsRepoOf(s) ? 'turns' : isNow(s) ? 'now' : isLocalServices(s) ? 'services' : 'notice'
}
// 앱이 읽을 줄 아는 파일 (source.kind: "file"의 table에 적는 이름) → 어느 저장소의 사본인가. 답 · 확인을 기다리는 이슈뿐이고 CEO 홈에서만 (이슈 #148 · #150)
// 낱말은 apps/core-api/src/issue-turns/shape.ts TURN_REPOS와 짝. 모르는 이름은 안내 카드로 그린다 → 이름을 더해도 옛 화면 · 옛 API의 홈이 깨지지 않는다
export const ISSUE_TURNS = { 'issue-turns': 'product', 'issue-turns-company': 'company' } as const
export const turnsRepoOf = (s: { kind?: unknown; table?: unknown }) => (s.kind === 'file' && typeof s.table === 'string' && Object.hasOwn(ISSUE_TURNS, s.table) ? ISSUE_TURNS[s.table as keyof typeof ISSUE_TURNS] : undefined)
// 내 로컬 서비스의 켜짐 · 꺼짐 (이슈 #151). 파일이 아니라 API의 좁은 길에서 오지만, 새 kind를 쓰면 옛 API가 홈을 통째로 거절하므로 같은 꼴로 적는다. 표 portal.local_services는 닫힌 자료 그대로다
export const LOCAL_SERVICES = 'local-services'
export const isLocalServices = (s: { kind?: unknown; table?: unknown }) => s.kind === 'file' && s.table === LOCAL_SERVICES
// 에이전트가 적어 둔 "지금" (이슈 #243). 공개판에는 없다. 켜 둔 홈의 알림(home)이 오면 이 이름으로 카드를 다시 읽게 한다
export const NOW = 'now'
export const isNow = (s: { kind?: unknown; table?: unknown }) => s.kind === 'file' && s.table === NOW
// 앱이 자료를 읽어 그리는 file 카드 (나머지 file은 안내 카드) — 이 페르소나의 홈에서만
export const FILE_CARDS_PERSONA = 'ceo'
export const isFileCard = (s: { kind?: unknown; table?: unknown }) => turnsRepoOf(s) !== undefined || isNow(s) || isLocalServices(s)

// 상황의 홈에서 기다리는 새 카드의 까닭 가운데 하나. 화면의 글이 이것으로 갈린다 (판정은 packages/db/src/home-confirm.ts)
export const NEW_OUTSIDE = '이 상황 밖의 자료를 읽는 새 카드'

export const HOME_FILE_KEYS = ['$schema', 'persona', 'cards', 'hidden', 'grid', 'layout', 'note'] as const
// 파일 전체의 한도: problems = 화면에 싣는 까닭의 수 (schema:check는 모두 출력한다)
export const HOME_LIMITS = { cards: 40, hidden: 60, layout: 60, problems: 20 } as const
export const CARD_ID_RE = /^[a-z][a-z0-9-]{0,59}$/

// ── 새 카드의 id (새 9-11): 종류 + 무작위 6자 — links-k3f9tq ──
// 앞의 낱말은 사람이 알아보기 위한 것이다. 프로그램은 id로 종류를 판단하지 않는다 (shapeOf가 선언에서). 이름 · 자료를 바꿔도 id는 그대로 둔다.
// used = 어디에든 쓰인 id (read 응답의 ids와, 아직 저장하지 않은 새 카드의 것)
const ID_LETTERS = 'abcdefghjkmnpqrstvwxyz23456789' // 헷갈리는 0 o 1 l i u를 뺀 30자
const ID_LENGTH = 6
export function newCardId(source: Pick<HomeSection['source'], 'kind' | 'table' | 'show'>, used: Iterable<string>, random: (b: Uint8Array<ArrayBuffer>) => void = (b) => void crypto.getRandomValues(b)): string {
  const taken = new Set(used)
  const shape = shapeOf({ source: { ref: '', ...source } })
  const word = ((shape === 'rows' || shape === 'table') && source.table?.split('.').at(-1)?.toLowerCase().replace(/[^a-z0-9]+/g, '-')) || shape
  const fair = 256 - (256 % ID_LETTERS.length) // 이보다 큰 바이트는 버린다 — 나머지로 고르면 앞 글자가 더 자주 나온다
  const bytes = new Uint8Array(16)
  for (;;) {
    let tail = ''
    while (tail.length < ID_LENGTH) {
      random(bytes)
      for (const b of bytes) if (b < fair && tail.length < ID_LENGTH) tail += ID_LETTERS[b % ID_LETTERS.length]
    }
    const id = `${word}-${tail}`
    if (!taken.has(id)) return id
  }
}

// layout의 한 칸: [x, y, 폭, 높이] — x · y는 0부터. shape가 없으면(틀린 카드) 최소 칸은 보지 않는다. cols = 이 수의 격자
export function checkBox(box: unknown, shape?: CardShape, cols: number = GRID_COLS): string[] {
  if (!Array.isArray(box) || box.length !== 4 || !box.every((n) => Number.isInteger(n))) return ['[x, y, 폭, 높이] — 정수 넷이어야 한다']
  const [x, y, w, h] = box as number[]
  const bad: string[] = []
  if (x < 0 || y < 0) bad.push('x · y는 0부터')
  if (w < 1 || h < 1) bad.push('폭 · 높이는 1부터')
  else if (shape) {
    const { name } = CARD_SHAPES[shape]
    const min = spanIn(CARD_SHAPES[shape].min, cols)
    if (w < min.w || h < min.h) bad.push(`폭 ${w} · 높이 ${h}은 "${name}" 카드에 작다 — 최소 폭 ${min.w} · 높이 ${min.h}${cols === GRID_COLS ? '' : ` (${cols}칸 격자의 수)`}`)
  }
  if (shape === 'memo' && (x !== 0 || y !== 0)) bad.push('메모는 왼쪽 맨 위에 고정 — [0, 0, 폭, 높이]')
  if (h > maxHIn(cols)) bad.push(`높이 ${h}은 너무 크다 — ${maxHIn(cols)}까지`)
  if (x + w > cols) bad.push(`${cols}칸을 넘는다 (x ${x} + 폭 ${w} = ${x + w})`)
  return bad
}

export type Span = { w: number; h: number }
// 받은 링크의 바로가기는 폭 2부터 — 한 칸에는 호스트와 "받은 링크"가 늘 보일 자리가 없다 (security-home-cards.md 정할 것 6 (가)).
// 링크가 받은 것인지는 DB를 보는 API만 안다.
export const RECEIVED_MIN_W = 2
export const minOf = (shape: CardShape, received = false): Span => (received ? { ...CARD_SHAPES[shape].min, w: Math.max(CARD_SHAPES[shape].min.w, RECEIVED_MIN_W) } : CARD_SHAPES[shape].min)

// 최소(min = 기준 칸)보다 작은 자리를 최소로 키운다 (오른쪽 끝을 넘으면 왼쪽으로). 다른 카드와 겹치는 것을 비켜 세우는 일은 화면 몫
export function growBox([x, y, w, h]: HomeBox, min: Span, cols: number = GRID_COLS): HomeBox {
  const least = spanIn(min, cols)
  const width = Math.max(w, least.w)
  return [Math.min(x, cols - width), y, width, Math.max(h, least.h)]
}

// shapes = 카드 id → 꼴 (기본 카드 · 내 카드 모두, 그리고 메모)
export function checkLayout(layout: unknown, shapes: ReadonlyMap<string, CardShape | undefined>, cols: number = GRID_COLS): string[] {
  if (typeof layout !== 'object' || layout === null || Array.isArray(layout)) return ['layout: { "카드 id": [x, y, 폭, 높이] } 꼴이어야 한다']
  const entries = Object.entries(layout)
  const why = tooMany(entries.length, HOME_LIMITS.layout)
  return [
    ...(why ? [`layout: ${why}`] : []),
    ...entries.slice(0, HOME_LIMITS.layout).flatMap(([id, box]) =>
      shapes.has(id) ? checkBox(box, shapes.get(id), cols).map((m) => `layout.${id}: ${m}`) : [`layout: ${quote(id)}은 없는 카드 — ${hint(id, [...shapes.keys()])}`],
    ),
  ]
}

// ── API가 주는 홈: 저장소의 선언에 내 카드를 겹친 것. 내 파일도 확인 사본도 없으면 저장소의 선언 그대로(더한 칸 없음) ──
// 바로가기의 갈 곳 — 그릴 때마다 서버가 다시 판정해 넣는다 (security-home-cards.md HC27 ~ HC31). href는 판정이 돌려준 것만
export type HomeGo =
  | { kind: 'web'; href: string; place: string; received?: true } // place = 호스트 · received = 남이 보낸 링크
  | { kind: 'app'; href: string; place: string; received?: true } // place = 앱 이름
  | { kind: 'screen'; to: string }
  | { kind: 'none'; why: string; unread?: true } // unread = DB를 읽지 못했다 — 켜 둔 홈은 보던 것을 그대로 둔다
// 기다리는 바로가기의 새 갈 곳 — 글로만. 받아들이기 전에는 고리를 만들지 않는다 (G4)
export type HomePendingGo = { kind: 'web' | 'app'; place: string; received?: true } | Exclude<HomeGo, { href: string }>
// 거름 keyword가 가리키는 키워드의 지금 이름 — 그릴 때마다 서버가 다시 읽는다 (번호만으로는 무엇인지 모른다). 휴지통 · 없는 번호면 까닭
export type HomeKeyword = { id: number; term: string } | { id: number; why: string; unread?: true }
// 확인 사본과 견준 결과 (HC20 ~ HC23). 칸이 없으면 확인한 그대로다
//   new = 확인 안 한 카드 · changed = 화면 밖에서 바뀌었지만 넓어지지 않아 바로 보임 · waiting = 넓어져서 앞 모습을 보이고 있음(새 선언은 pending)
export type HomeCheck = {
  state: 'new' | 'changed' | 'waiting' | 'same' // same = 카드는 그대로, 기본이나 갈 곳만 바뀜
  changes: string[] // 사람 말
  lines: string[] // 바뀐 글의 줄 ("- …" · "+ …")
  fresh?: true // 앞 모습이 없는 새 카드가 기다림 (상황의 홈에서만) — 자리와 까닭만 그리고, 되돌리면 지워진다
  goChanged?: true // 바로가기: 카드는 그대로인데 링크 화면에서 주소가 다른 사이트 · 앱으로 바뀌었다 (정할 것 7 (나) — 새 곳을 열되 알린다)
  baseChanged?: true // 확인한 뒤 저장소의 기본 카드가 바뀌었다
  lookOnly?: true // 꾸밈만 기다린다: 자료는 지금 카드의 것이고 꾸밈만 확인된 것이다 (docs/security/security-card-style.md CS9)
  lookOff?: true // 기다리는 꾸밈을 이 판이 그리지 못한다: 받아들일 수 없고 되돌리기만 된다 (card-look.ts DRAWN_PARTS)
  lookGone?: true // 기다리는 꾸밈의 그림 파일이 없거나 받지 못할 것이다: 받아들일 수 없고 되돌리기만 된다
  lookLost?: true // 확인해 둔 그림의 파일이 바뀌었거나 없다: 앞 그림을 보일 수 없고, 되돌리면 그림 없이 색만 남는다 (docs/security/security-card-style.md CS12)
}
//   min = 꼴의 최소보다 커야 할 때만 (받은 링크) · start = 내 배치에 없는 기본 카드의 처음 자리. 내 배치와 어울리는 자리는 화면이 고른다 (model/grid.ts arrange)
//   mine = 내 파일에서 온 카드 (글이 사용자의 것이라 갈무리 보기에서 가린다) · problems = 이 카드를 못 그리는 까닭 (자리만 지킨다)
//   look · css = 그릴 꾸밈: 검사를 지났고 확인된 것만. 파일 그림은 이름 대신 지문으로 · pendingDress = 기다리는 꾸밈 · lookProblems = 꾸밈에서 뺀 값의 까닭 (카드는 그린다)
export type HomeCard = HomeSection & { pendingDress?: Dress; lookProblems?: string[]; mine?: true; problems?: string[]; start?: HomeBox; check?: HomeCheck; pending?: HomeSection; go?: HomeGo; pendingGo?: HomePendingGo; keyword?: HomeKeyword; pendingKeyword?: HomeKeyword; min?: Span }
export type HomeBox = [x: number, y: number, w: number, h: number]
// title은 다듬은 글이다 (화면은 파일의 날것 이름을 그리지 않는다 — V3)
//   waiting = 화면 밖에서 풀려 기다림 · broken = 글이 틀려 그릴 수 없음 · check = 감춘 사이 넓어져 이 카드의 선언도 확인을 기다림
//   look · pendingDress = 그때 꾸밈도 기다리면 확인된 것과 새것 (확인 창이 나란히 그린다)
export type HiddenCard = { id: string; title: string; waiting?: true; broken?: true; check?: HomeCheck; look?: Dress['look']; pendingDress?: Dress }
export type HomeView = Omit<HomePageSchema, 'sections'> & {
  sections: HomeCard[]
  problems?: string[] // 파일 전체 · 감춤 · 배치의 까닭
  notes?: string[] // 안내 (틀린 것이 아님)
  seen?: string // 읽은 파일의 지문 — 저장 · 받아들이기에 함께 보낸다. 없으면 'none'
  cols?: number // layout · start의 수가 어느 격자의 것인가. 없으면 12
  layout?: Record<string, HomeBox> // 카드 id → 자리. 맞는 것만. 자리가 없는 카드를 채우는 일은 화면 몫
  hiddenCards?: HiddenCard[] // 감춘 카드
  gone?: { id: string; title: string }[] // 확인한 뒤 화면 밖에서 없어진 카드
  unread?: true // 카드 파일이나 상황 파일이 틀려 읽지 못한 채 만든 답 — 켜 둔 홈은 이것으로 갈아 끼우지 않는다 (docs/security/security-home-live.md HL8 · HL13). 파일이 없는 것 · 카드 하나가 틀린 것에는 붙지 않는다
}
export const UNREAD_CARDS = '내 카드 파일을 쓰지 못해 기본 홈을 그린다' // 그때 까닭의 앞머리
