// 레이블의 형과 순수 함수 (docs/plan/plan-labels.md 5 · 8절, 이슈 #89). 시안 plan/labels/model/types.ts에서 끌어올림
// 서버 규칙은 packages/db/src/labels.ts — 색 목록 · 길이 · 같게 보는 규칙은 같아야 한다 (시험 labels.test.ts가 견줌)
// 렌즈(lens — 어느 페르소나에서 보이나)와 섞지 않는다: 레이블은 사용자의 분류, 모든 페르소나에서 같은 목록

// 색은 고른 이름 하나 (hex를 받지 않는다). 화면은 이름 → --label-<이름>-bg · -fg · -line 토큰으로 그린다
export const LABEL_COLORS = ['gray', 'brown', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const
export type LabelColor = (typeof LABEL_COLORS)[number]

// 색 이름의 한국어 (고르기 칸 · 화면 읽기에 — 색만으로 뜻을 전하지 않게 이름을 늘 함께)
export const LABEL_COLOR_NAMES: Record<LabelColor, string> = {
  gray: '회색',
  brown: '갈색',
  red: '빨강',
  orange: '주황',
  yellow: '노랑',
  green: '초록',
  teal: '청록',
  blue: '파랑',
  purple: '보라',
  pink: '분홍',
}

// 쓰는 곳: words = 키워드 · 링크, books = 책. 서로 보이지 않는 두 목록이다 (docs/plan/plan-bookshelf.md 15절)
export type LabelScope = 'words' | 'books'

export const LABEL_NAME_MAX = 50
export const LABEL_IDS_MAX = 20 // 줄 하나에 붙는 수
export const LABEL_DESC_MAX = 200
export const LABEL_FILTER_MAX = 12 // 거르기 줄에 펼쳐 두는 단추 수 (넘으면 걸음 4의 고르기 상자, 정한 것 6)
export const CHIP_MAX = 2 // 줄에 보이는 칩 수 (나머지는 "+N", 8-1절)

// portal.labels 한 줄 (살아 있는 것만 받아 온다 — 휴지통 레이블은 칩 · 거르기 · 고르기에서 사라진다)
export type Label = {
  id: number
  name: string
  color: LabelColor
  description: string
  position: number
}

// GET /api/data/portal.labels/usage → 레이블 id마다 붙은 수 (살아 있는 키워드 · 링크 · 책만 셈)
export type LabelUsage = Record<string, { keywords: number; links: number; library?: number }>

// 거르기: 고른 레이블을 모두 가진 줄 (none = "레이블 없음"만)
export type LabelFilter = { ids: number[]; none: boolean }
export const NO_FILTER: LabelFilter = { ids: [], none: false }

export const isLabelColor = (v: unknown): v is LabelColor => typeof v === 'string' && (LABEL_COLORS as readonly string[]).includes(v)

// 같게 보는 규칙 (packages/db/src/keywords.ts normalizeTerm · labels.ts normalizeName과 같음)
export const normalizeName = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

// 받아 온 줄 → 레이블 (모르는 색은 회색으로)
export function toLabel(r: Record<string, unknown>): Label {
  return {
    id: Number(r.id),
    name: String(r.name ?? ''),
    color: isLabelColor(r.color) ? r.color : 'gray',
    description: String(r.description ?? ''),
    position: Number(r.position ?? 0),
  }
}

// 설정의 차례 (position, 같으면 id)
export const byPosition = (labels: readonly Label[]): Label[] => [...labels].sort((a, b) => a.position - b.position || a.id - b.id)

// 줄의 labelIds (글자로 와도) → 수 목록
export const labelIdsOf = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [])

// 줄에 붙은 살아 있는 레이블, 설정의 차례로 (저장 차례가 아니라). labels는 이미 차례대로 받은 목록
export const labelsOfRow = (ids: readonly number[], labels: readonly Label[]): Label[] => labels.filter((l) => ids.includes(l.id))

// 칩 둘까지 + 나머지 (8-1절)
export function splitChips<T>(labels: readonly T[], max = CHIP_MAX): { shown: T[]; rest: T[] } {
  return { shown: labels.slice(0, max), rest: labels.slice(max) }
}

// 거르기 규칙: 고른 레이블을 모두 가진 줄 · "레이블 없음"은 살아 있는 레이블이 하나도 없는 줄 (휴지통 레이블은 셈에서 뺀다)
export function matchLabels(ids: readonly number[], f: LabelFilter, alive: ReadonlySet<number>): boolean {
  const mine = ids.filter((id) => alive.has(id))
  if (f.none) return mine.length === 0
  return f.ids.every((id) => mine.includes(id))
}

export const filterOn = (f: LabelFilter) => f.none || f.ids.length > 0

// 거르기 줄의 모양 (정한 것 6): 열둘까지는 누름 단추를 펼쳐 두고, 넘으면 "레이블 ▾" 고르기 상자 하나
export const pickerNeeded = (count: number) => count > LABEL_FILTER_MAX

// 고르기 상자의 찾기: 이름에 찾는 말이 들어 있는 레이블 (같게 보는 규칙 — 대소문자 · 빈칸 · 전각 무시). 차례는 그대로
export function findLabels<T extends Pick<Label, 'name'>>(labels: readonly T[], q: string): T[] {
  const key = normalizeName(q)
  return key ? labels.filter((l) => normalizeName(l.name).includes(key)) : [...labels]
}

// 단추 하나 켜고 끄기 ("레이블 없음"이 켜져 있었으면 끈다)
export const toggleLabel = (f: LabelFilter, id: number): LabelFilter => ({ none: false, ids: f.ids.includes(id) ? f.ids.filter((x) => x !== id) : [...f.ids, id] })
// "레이블 없음" (켜면 다른 레이블이 꺼짐)
export const toggleNone = (f: LabelFilter): LabelFilter => ({ ids: [], none: !f.none })

// 주소 ?labels=1,3 · ?labels=none → 거르기. 휴지통 · 없는 id · 숫자가 아닌 것은 조용히 뺀다 (8-3절)
export function parseLabelParam(raw: string | null, alive: ReadonlySet<number>): LabelFilter {
  if (!raw) return NO_FILTER
  if (raw.trim() === 'none') return { ids: [], none: true }
  const ids: number[] = []
  for (const part of raw.split(',')) {
    const t = part.trim()
    if (!/^\d+$/.test(t)) continue
    const id = Number(t)
    if (alive.has(id) && !ids.includes(id)) ids.push(id)
  }
  return { ids, none: false }
}

// 거르기 → 주소 값 (거르지 않으면 null — 주소에서 뺀다)
export function labelParam(f: LabelFilter): string | null {
  if (f.none) return 'none'
  return f.ids.length ? f.ids.join(',') : null
}

// 셈 글 (aria-live): "「신경과학」 — 6 / 18" · "「신경과학」 + 「읽을거리」 모두 가진 것 — 4 / 18" · "레이블 없는 것 — 2 / 18"
export function filterSummary(f: LabelFilter, labels: readonly Label[], shown: number, total: number): string {
  if (f.none) return `레이블 없는 것 — ${shown} / ${total}`
  const names = f.ids.map((id) => `「${labels.find((l) => l.id === id)?.name ?? id}」`)
  return `${names.join(' + ')}${names.length > 1 ? ' 모두 가진 것' : ''} — ${shown} / ${total}`
}

// 새 레이블의 색: 아직 안 쓴 색 가운데 팔레트 차례 첫째, 다 쓰였으면 회색 (서버 nextColor와 같음 — 폼의 처음 값)
export const nextColor = (used: readonly string[]): LabelColor => LABEL_COLORS.find((c) => !used.includes(c)) ?? 'gray'

// 차례 바꾸기: i번째를 d만큼 (끝을 넘으면 그대로 null)
export function moveId(ids: readonly number[], i: number, d: -1 | 1): number[] | null {
  const j = i + d
  if (i < 0 || i >= ids.length || j < 0 || j >= ids.length) return null
  const next = [...ids]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

// 폼의 문제 (서버가 다시 본다): 빈 이름 · 길이 · 같은 이름 (labels = 살아 있는 레이블 — 휴지통 줄과 겹치면 서버의 409가 같은 자리에 보인다)
export function nameProblem(name: string, id: number | null, labels: readonly Label[]): string | null {
  const t = name.trim()
  if (!t) return '이름을 적는다'
  if (t.length > LABEL_NAME_MAX) return `이름은 ${LABEL_NAME_MAX}자까지 (지금 ${t.length}자)`
  const key = normalizeName(t)
  const clash = labels.find((l) => l.id !== id && normalizeName(l.name) === key)
  return clash ? `같은 이름의 레이블이 이미 있다: 「${clash.name}」 (대소문자 · 빈칸 · 전각 차이는 같게 본다)` : null
}
