// 페이지 스키마와 그 데이터 (spec-parent-data.md 6절). 화면은 표 이름을 모른다 — 페이지 스키마의 source가 알려 준다
import type { HomeView } from '@schemas/home-cards'
import type { HomeFilter, PageSchema } from '@schemas/page-schema'
import { getJson, patchJson, postJson } from '@madeleine/foundry/api'

export type Row = Record<string, unknown> & { id: number }

// pages = 표에 묶인 화면 (form · list · week-grid), homes = 페르소나 홈 (home 뷰 — 섹션 목록에 내 카드 파일을 겹친 것, 표에 묶이지 않음)
// borrowed = 홈 카드에만 빌려 쓰는 공통 화면 (schemas/home-reads.ts HOME_BORROWS — 작가의 링크 · 키워드)
// drawable = 상황의 홈에서만: 페르소나에서 끌어올 수 있는 화면의 선언. 자료의 줄은 없다
export const getPages = (persona: string) =>
  getJson<{ pages: PageSchema[]; homes?: HomeView[]; borrowed?: PageSchema[]; drawable?: PageSchema[]; errors: string[] }>(`/api/pages?persona=${encodeURIComponent(persona)}`)

function addFilter(params: URLSearchParams, filter: HomeFilter[] = [], today?: string) {
  for (const f of filter) params.append('filter', [f.field, f.is, ...(f.value === undefined ? [] : [f.value])].join(':'))
  if (filter.length && today) params.set('today', today)
}

// 거름을 지난 줄의 수 (줄은 받지 않는다 — 홈의 세기 카드)
export function getCount(table: string, filter?: HomeFilter[], today?: string, lens?: string) {
  const params = new URLSearchParams()
  addFilter(params, filter, today)
  if (lens) params.set('lens', lens)
  return getJson<{ count: number }>(`/api/data/${encodeURIComponent(table)}/count${params.size ? `?${params}` : ''}`)
}

// 살아 있는 줄만 (지운 줄은 휴지통에서)
// filter = 선언한 거름 (필드:거름 — 홈 섹션, 서버가 표 · 필드 · 거름을 검사). today · week의 기준 날은 화면이 이 PC의 지역 날짜로 준다
export function getRows(table: string, q: { field?: string; from?: string; to?: string; order?: string[]; filter?: HomeFilter[]; today?: string; lens?: string } = {}) {
  const params = new URLSearchParams()
  addFilter(params, q.filter, q.today)
  if (q.lens) params.set('lens', q.lens) // 이 페르소나에 보이는 것만 (schemas/home-reads.ts homeLensOf)
  if (q.field) params.set('field', q.field)
  if (q.from) params.set('from', q.from)
  if (q.to) params.set('to', q.to)
  if (q.order?.length) params.set('order', q.order.join(','))
  const qs = params.toString()
  return getJson<Row[]>(`/api/data/${encodeURIComponent(table)}${qs ? `?${qs}` : ''}`)
}

const path = (table: string, id?: number) => `/api/data/${encodeURIComponent(table)}${id === undefined ? '' : `/${id}`}`

export const getSingle = (table: string) => getJson<Row>(`${path(table)}/single`)
export const createRow = (table: string, values: Record<string, unknown>) => postJson<Row>(path(table), values)
export const patchRow = (table: string, id: number, values: Record<string, unknown>) => patchJson<{ row: Row; changed: number }>(path(table, id), values)

// 데이터가 바뀌었다고 알림 (설정을 고치면 껍데기의 맡는 영역 · 이름이, 링크를 저장하면 홈의 링크 카드가 따라오게)
export const DATA_CHANGED = 'madeleine:data-changed'
export const announceChange = (table: string) => window.dispatchEvent(new CustomEvent(DATA_CHANGED, { detail: { table } }))

// 링크나 키워드를 넣은 적이 있나 (휴지통까지)
export const getStarted = () => getJson<{ started: boolean }>('/api/portal/started')

// ── 휴지통 (앱마다, spec-parent-data.md 14절 · plan-route-rule.md 5-6절) ──
// 줄의 app = 그 줄이 보이는 앱 ('*' = 공통 표 — 모든 앱의 휴지통). 화면이 지금 주소의 앱으로 거른다 (trashOfApp)
// 받은 것(portal.received, 이슈 #43 덩이 5)도 쓰는 사이트의 휴지통에 붙는다 — 데이터 길 밖이라 id가 UUID 글이고, 되살리기는 전용 길
// (docs/plan/plan-vps-relay.md 15-5 3 (나) · docs/security/security-relay-pull.md R24). 그래서 줄의 id는 수 또는 글
export type TrashRow = Record<string, unknown> & { id: number | string; deletedAt: string }
export type TrashItem = { table: string; row: TrashRow; page: PageSchema | null; personas: string[]; app: string }
// 그 앱의 휴지통에 드는 줄만 (공통은 어느 앱에서나)
export const trashOfApp = <T extends Pick<TrashItem, 'app'>>(items: readonly T[], app: string): T[] => items.filter((i) => i.app === '*' || i.app === app)
export const getTrash = () => getJson<TrashItem[]>('/api/trash')
export const trashRow = (table: string, id: number) => postJson<{ changed: number }>(`${path(table, id)}/trash`, {})
export const restoreRow = (table: string, id: number) => postJson<{ changed: number }>(`${path(table, id)}/restore`, {})

// 데이터 길 밖의 표가 휴지통에 보탠 줄의 되살리는 길 — 그 기능의 묶음이 준다 (app/parts — 받은 것은 /api/received/<uuid>/restore).
// 꼴이 맞지 않으면 null (부르지 않는다)
export type TrashKind = { table: string; restorePath: (id: unknown) => string | null }
// 휴지통 줄 하나를 되살리는 길: 묶음이 준 표는 그 길, 그 밖은 데이터 길. 꼴이 맞지 않으면 null (부르지 않는다)
export function restorePathOf(table: string, id: unknown, kinds: readonly TrashKind[] = []): string | null {
  const own = kinds.find((k) => k.table === table)
  if (own) return own.restorePath(id)
  return typeof id === 'number' && Number.isInteger(id) ? `${path(table, id)}/restore` : null
}
// app = 지금 주소의 앱 — 길에 ?app=로 붙여, 다른 앱의 줄이면 API가 거절한다 (403)
export function restoreTrashed(table: string, id: unknown, kinds: readonly TrashKind[] = [], app?: string) {
  const to = restorePathOf(table, id, kinds)
  if (to === null) return Promise.reject(new Error('되살릴 줄의 id 꼴이 맞지 않는다'))
  return postJson<{ changed: number }>(app === undefined ? to : `${to}?app=${encodeURIComponent(app)}`, {})
}

// ── 영양 (docs/spec/spec-recipes.md 3절): 서버가 늘 재료에서 계산 ──
export type Amounts = { kcal: number; carbG: number; proteinG: number; fatG: number }
export type RecipeNutrition = { recipeId: number; name: string; servings: number; perServing: Amounts; counted: number; total: number; sources: string[] }
export const getNutrition = (recipeIds: number[]) =>
  getJson<{ recipes: RecipeNutrition[]; sum: Amounts; note: string }>(`/api/nutrition?recipes=${recipeIds.join(',')}`)
