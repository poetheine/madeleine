import guide from '@schemas/home-cards.schema.json'
import { HOME_READS, homeReadOf, LENS_TABLES } from '@schemas/home-reads'
import { CARD_ID_RE, isLocalServices, isNow, MEMO_ID, turnsRepoOf, type HomeCard, type HomeGo, type HomeKeyword } from '@schemas/home-cards'
import { cleanDress, withDress } from '@schemas/card-look'
import { CARD_TEXT_MAX, checkHomeSection, type HomeFilter, type HomeSource, type PageSchema } from '@schemas/page-schema'
import { situationHome } from '@schemas/situation-home'
import { keywordIdOf, linkIdOf, textProblem } from '@madeleine/db/home'

// 카드 하나의 선언을 화면의 네 단계로 — 순수 함수 (docs/plan/plan-persona-home-next.md 새 4). 자료와 칸의 이름은 안내(home-cards.schema.json)에서 읽는다: 에이전트가 읽는 말과 같다.
// 고치기는 늘 파일의 날것(RawCard)에서 시작하고 손댄 칸만 바꾼다 — 손잡이가 없는 칸은 그대로 남는다 (security-home-cards.md HC6)
export type RawCard = Record<string, unknown> & { id: string; title: string; source: Partial<HomeSource> & Record<string, unknown> }
export const isRaw = (v: unknown): v is RawCard => {
  const o = v as RawCard | null
  return typeof o === 'object' && o !== null && typeof o.id === 'string' && CARD_ID_RE.test(o.id) && o.id !== MEMO_ID && typeof o.source === 'object' && o.source !== null
}

type Told = { description: string; oneOf: { const: string; description: string }[] }
const told = guide.$defs.fields as Record<string, Told>
const toldOf = (table: string): Told | undefined => (Object.hasOwn(told, table) ? told[table] : undefined)
const afterPersona = (table: string) => (toldOf(table)?.description ?? table).replace(/^.*? · /, '')
export const tableName = (table: string) => afterPersona(table).split(' — ')[0]
const tableAbout = (table: string) => afterPersona(table).split(' — ')[1]?.split('. ')[0] ?? ''
export const fieldName = (table: string, key: string) => toldOf(table)?.oneOf.find((f) => f.const === key)?.description.split(' (')[0] ?? key
const has = (table: string, key: string) => !!toldOf(table)?.oneOf.some((f) => f.const === key)

// ── 1. 무엇을 ── 이 페르소나에 그 자료를 그리는 화면이 있는 것 (서버의 tablesOf와 같은 규칙). 하나만 고르면 나머지가 채워진 카드가 선다
type Start = Pick<HomeSource, 'order' | 'filter'> & { row: NonNullable<HomeSource['row']>; title?: string }
const STARTS: Record<string, Start> = {
  'portal.links': { order: ['-updatedAt'], row: { text: 'label', meta: ['updatedAt'] } },
  'portal.keywords': { order: ['-updatedAt'], row: { text: 'term', meta: ['updatedAt'] } },
  'portal.members': { order: ['id'], row: { text: 'name', meta: ['relation'] }, title: '구성원' },
  'portal.foods': { order: ['name'], row: { text: 'name', meta: ['kcal'] }, title: '식품 영양 성분' },
  'parent.meals': { order: ['date', 'slot'], filter: [{ field: 'date', is: 'week' }], row: { label: 'slot', text: 'menu', meta: ['date'] }, title: '이번 주 식단' },
  'parent.shopping': { order: ['id'], filter: [{ field: 'boughtOn', is: 'empty' }], row: { text: 'item', meta: ['qty'] }, title: '살 것' },
  'parent.recipes': { order: ['name'], row: { text: 'name', meta: ['servings'] }, title: '레시피' },
  'parent.recipe_ingredients': { order: ['name'], row: { text: 'name', meta: ['qty'] }, title: '재료' },
  'writer.books': { row: { text: 'title', meta: ['status'] }, title: '책' },
  'writer.edits': { row: { text: 'post', meta: ['at'] }, title: '교정 기다림' },
  'writer.posts': { row: { text: 'title', meta: ['published'] }, title: '최근 발행' },
}
// 표로 놓을 때의 곁의 열 (docs/plan/plan-table-card.md 5-2절: 처음은 열 셋). 링크는 갈 곳 열이 저절로 서서 셋이 된다. 긴 글(메모 · 만드는 법)은 넣지 않는다
const TABLE_META: Record<string, string[]> = {
  'portal.keywords': ['labelIds', 'updatedAt'],
  'portal.members': ['relation', 'birthYear'],
  'portal.foods': ['kcal', 'proteinG'],
  'parent.shopping': ['qty', 'createdAt'],
  'parent.recipes': ['servings', 'createdAt'],
  'parent.recipe_ingredients': ['qty', 'recipeId'],
  'writer.books': ['status', 'posts'],
  'writer.edits': ['book', 'at'],
  'writer.posts': ['book', 'published'],
}
export type TableChoice = { table: string; name: string; about: string } // 제 읽는 길(책 · 교정 · 발행)이 있으면 앞에
export const tableChoices = (persona: string, pages: readonly PageSchema[]): TableChoice[] =>
  [...new Set([...Object.entries(HOME_READS).flatMap(([t, r]) => (r.persona === persona ? [t] : [])), ...pages.filter((p) => p.persona === persona).map((p) => p.source.table)])]
    .filter((t) => Object.hasOwn(STARTS, t))
    .map((table) => ({ table, name: tableName(table), about: tableAbout(table) }))

// 모달의 목록: 자료(이 페르소나의 표) · 열기 · 꾸밈 (새 9-10). 종류는 선언에서 안다 — key는 고르기에만 쓴다
export const KEYWORD_KIND = 'keyword'
export type Kind = { key: string; name: string; about: string }
export type Lender = { id: string; label: string } // 상황의 홈에 자료를 내주는 페르소나
// 페르소나의 자료를 고르는 key. 이름만 있다 — 자료는 고른 뒤 미리 보기가 처음 읽는다 (docs/spec/spec-situations.md 5-4절)
const drawnKey = (of: string, table: string) => `${of}:${table}`
export const parseKey = (key: string): { of?: string; table: string } => {
  const at = key.indexOf(':')
  return at < 0 ? { table: key } : { of: key.slice(0, at), table: key.slice(at + 1) }
}
const drawnKinds = (lenders: readonly Lender[], pages: readonly PageSchema[]): Kind[] =>
  lenders.flatMap(({ id, label }) => tableChoices(id, pages).filter((t) => !LENS_TABLES.includes(t.table)).map((t) => ({ key: drawnKey(id, t.table), name: t.name, about: [label, t.about].filter(Boolean).join(' · ') })))
// lenders = 상황의 홈에서만
// calendar = 이 판이 달력 카드를 그리는가 (app/parts/calendar.tsx)
export function kindChoices(persona: string, pages: readonly PageSchema[], lenders?: readonly Lender[], calendar = false): { name: string; items: Kind[] }[] {
  const tables = tableChoices(persona, pages)
  const both = ['portal.links', 'portal.keywords'].every((t) => tables.some((x) => x.table === t))
  return [
    { name: lenders ? '담을 수 있는 자료' : '자료', items: [...tables.map(({ table, ...t }) => ({ key: table, ...t })), ...(both ? [{ key: KEYWORD_KIND, name: '키워드 하나와 그 링크', about: '고른 키워드에 붙은 링크' }] : [])] },
    ...(lenders?.length ? [{ name: '페르소나의 자료', items: drawnKinds(lenders, pages) }] : []),
    { name: '열기', items: [{ key: 'shortcut', name: '바로가기', about: '누르면 한 곳을 연다' }] },
    ...(calendar ? [{ name: '날짜', items: [{ key: 'calendar', name: '달력', about: '오늘과 이번 달, 공휴일' }] }] : []),
    { name: '나누기', items: [{ key: 'heading', name: '구분 제목', about: '카드 무리 위의 글 한 줄' }] },
  ]
}
export const kindOf = (s: RawCard['source']): string | undefined => (s.kind !== 'table' ? s.kind : keywordOnly(s) ? KEYWORD_KIND : s.of ? drawnKey(s.of, s.table ?? '') : s.table)

export const startTitle = (table: string) => STARTS[table]?.title ?? `최근 ${tableName(table)}`
// held = 상황의 홈: 새 카드는 이 상황에 담긴 것에서 시작한다 (docs/spec/spec-situations.md 5-4절)
// of = 페르소나의 자료: 담는 자료가 아니므로 좁히지 않는다
export function startSource(table: string, held = false, of?: string): HomeSource & Record<string, unknown> {
  const { title: _, ...start } = STARTS[table]
  return { kind: 'table', ...(of ? { of } : {}), table, ...structuredClone(start), ...(held && !of ? { filter: [{ ...HELD }] } : {}) } as HomeSource & Record<string, unknown>
}

export const startKeyword = (ref: string): HomeSource & Record<string, unknown> => ({ ...startSource('portal.links'), filter: [{ field: 'id', is: 'keyword', value: ref }] })
// 화면이 채우는 이름. 못 찾은 키워드 · 구분 제목은 빈 이름 — 사람이 적는다
export function autoTitle(s: RawCard['source'], o: { keywordTo: (id: number) => HomeKeyword; linkName: (to: string) => string }): string {
  if (s.kind === 'shortcut') return o.linkName(s.to ?? '')
  if (s.kind === 'calendar') return '달력'
  if (s.kind !== 'table') return ''
  const only = keywordOnly(s)
  if (!only) return startTitle(s.table ?? '')
  const now = o.keywordTo(keywordIdOf({ filter: [only] }) ?? 0)
  return 'term' in now ? now.term : ''
}

// 자료가 바뀌면 앞 자료에 매인 칸은 뺀다 (누르면 갈 화면 · 빈 때의 글). 나머지(메모 · 무게 …)는 남긴다
export function withSource(raw: RawCard, source: RawCard['source']): RawCard {
  const { activity: _a, empty: _e, icon: _i, color: _c, ...rest } = raw
  return { ...rest, source } as RawCard
}
// 칸 하나를 바꾸거나 뺀다 (undefined = 뺌 — 파일에 빈 칸을 남기지 않는다). 칸의 차례는 그대로
export function patch<T extends Record<string, unknown>>(o: T, over: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries({ ...o, ...over }).filter(([, v]) => v !== undefined)) as T
}

// ── 2. 어떤 것만 ── 손잡이는 둘: 레이블 하나 · 때 하나. 나머지 거름은 그대로 두고, 모두 합쳐 둘까지
export type WhenChoice = { key: string; name: string; filter: HomeFilter }
export function whenChoices(table: string, pages: readonly PageSchema[]): WhenChoice[] {
  const dates = [...new Set(pages.filter((p) => p.source.table === table).flatMap((p) => p.cells.filter((c) => c.type === 'date').map((c) => c.key)))]
  const one = (field: string, is: 'today' | 'week', name: string): WhenChoice => ({ key: `${field}:${is}`, name, filter: { field, is } })
  return [
    ...dates.flatMap((k) => [one(k, 'today', `${fieldName(table, k)}가 오늘인 것`), one(k, 'week', `${fieldName(table, k)}가 이번 주인 것`)]),
    ...(has(table, 'updatedAt') ? [one('updatedAt', 'week', '이번 주에 고친 것')] : []),
    ...(has(table, 'createdAt') ? [one('createdAt', 'week', '이번 주에 넣은 것')] : []),
  ]
}
export const hasLabels = (table: string) => has(table, 'labelIds')
const isLabel = (f: HomeFilter) => f.is === 'label'
export const filtersOf = (s: RawCard['source']): HomeFilter[] => (Array.isArray(s.filter) ? s.filter : [])
export const keywordOnly = (s: RawCard['source']) => filtersOf(s).find((f) => f.is === 'keyword')
export const labelOf = (s: RawCard['source']) => filtersOf(s).find(isLabel)
// 상황의 홈에서만: 카드가 보일 것 — 새 칸이 아니라 거름 situation · label의 있고 없음이다. both = 파일에서 둘 다 적은 것 (틀린 것이 아니다, 둘 다 맞는 줄)
const HELD: HomeFilter = { field: 'situationIds', is: 'situation' }
export const heldOf = (s: RawCard['source']) => filtersOf(s).find((f) => f.is === 'situation')
export type See = 'held' | 'label' | 'both' | 'all'
export const seeOf = (s: RawCard['source']): See => (heldOf(s) ? (labelOf(s) ? 'both' : 'held') : labelOf(s) ? 'label' : 'all')
// 고른 것 하나만 남긴다. 때 · 키워드는 그대로
export function withSee(s: RawCard['source'], see: 'held' | 'all' | { label: string }): RawCard['source'] {
  const next: HomeFilter | undefined = see === 'held' ? { ...HELD } : see === 'all' ? undefined : { field: 'labelIds', is: 'label', value: see.label }
  const was = labelOf(s) ?? heldOf(s)
  const one = was && heldOf(s) && was !== heldOf(s) ? withFilter(s, heldOf(s), undefined) : s
  return withFilter(one, was, next)
}
// 카드 하나의 보일 것 바꾸기. 기본 카드의 빈 때 글 · 출처 글은 "담긴 것"을 말하므로 다른 것을 고르면 빼고, 담긴 것으로 돌아오면 고치기 전의 것을 되돌린다. 사람이 적은 글은 그대로 둔다
const SAID = situationHome('').sections
export function seeCard(raw: RawCard, source: RawCard['source'], before?: RawCard): RawCard {
  const said = SAID.find((b) => b.source.table === source.table)
  if (!heldOf(source)) return patch({ ...raw, source: raw.source.ref === said?.source.ref ? patch(source, { ref: undefined }) : source }, raw.empty === said?.empty ? { empty: undefined } : {})
  const was = before && heldOf(before.source) ? before : undefined
  return patch({ ...raw, source: patch(source, { ref: source.ref ?? was?.source.ref }) }, { empty: raw.empty ?? was?.empty })
}
// 고르기에 있는 때만 손잡이가 맡는다. 파일에서 적은 다른 때(고친 때가 오늘 …)는 글에서만 고치는 것
export const whenOf = (s: RawCard['source'], pages: readonly PageSchema[]) => {
  const known = whenChoices(s.table ?? '', pages)
  return filtersOf(s).find((f) => known.some((w) => w.filter.field === f.field && w.filter.is === f.is))
}
// 그 손잡이가 맡은 거름(was) 하나만 바꾼다. 없으면 더한다
export function withFilter(s: RawCard['source'], was: HomeFilter | undefined, next: HomeFilter | undefined): RawCard['source'] {
  const list = filtersOf(s)
  const at = was ? list.indexOf(was) : -1
  const now = at < 0 ? [...list, ...(next ? [next] : [])] : list.flatMap((f, i) => (i === at ? (next ? [next] : []) : [f]))
  return patch(s, { filter: now.length ? now : undefined })
}

// ── 3. 어떻게 보일지 ──
export const isOwnRead = (table: string) => !!homeReadOf(table) // 차례 · 거름이 읽는 길에 정해져 있다 (작가 홈의 셋)
export function orderChoices(table: string, now?: string): { key: string; name: string }[] {
  const text = STARTS[table]?.row.text
  const first = STARTS[table]?.order?.[0]
  const name = (o: string) => {
    const key = o.replace(/^-/, '')
    if (o === '-updatedAt') return '최근 고친 것부터'
    if (o === '-createdAt') return '최근 넣은 것부터'
    if (o === 'id') return '넣은 차례'
    return `${fieldName(table, key)}${o.startsWith('-') ? ' 거꾸로' : ' 차례'}`
  }
  return [...new Set([first, has(table, 'updatedAt') && '-updatedAt', has(table, 'createdAt') && '-createdAt', text, now].filter((x): x is string => !!x))].map((key) => ({ key, name: name(key) }))
}
type Row = NonNullable<HomeSource['row']>
export type Look = 'list' | 'table' | 'count'
export const lookOf = (s: RawCard['source']): Look => (s.show === 'count' || s.show === 'table' ? s.show : 'list')
export type KeptRow = Pick<RawCard['source'], 'row' | 'order'> & { list?: Row } // 세기로 바꾸기 전의 줄 모양 · list = 표로 바꾸기 전의 줄 모양
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const wideOf = (table: string, start: Row): Row => ({ ...start, ...(TABLE_META[table] ? { meta: TABLE_META[table] } : {}) })
// 목록의 row를 표로. 표에서 주소 칸은 그려지지 않는다 (갈 곳 열이 대신한다). 목록도 갈 곳을 보일 때 건너뛰던 칸이다
const toTable = (table: string, start: Row, row: Row): Row =>
  sameJson(row, start) ? wideOf(table, start) : table === 'portal.links' && row.meta?.includes('url') ? patch(row, { meta: row.meta.filter((k) => k !== 'url') }) : row
// 표의 row를 목록으로: 표가 저절로 더한 열만 거둔다. 사람이 더하고 뺀 것은 남는다. was = 표로 바꾸기 전의 목록. 모르면(저장한 표를 다시 연 때) 처음 모습에서 온 표만 거둔다
function toList(table: string, start: Row, row: Row, was?: Row): Row {
  const wide = wideOf(table, start)
  if (!was && !sameJson(row.meta?.filter((k) => wide.meta?.includes(k)), wide.meta)) return row
  const list = was ?? start
  const auto = (toTable(table, start, list).meta ?? []).filter((k) => !list.meta?.includes(k))
  if (sameJson(row, toTable(table, start, list))) return list
  const meta = row.meta?.filter((k) => !auto.includes(k))
  return meta?.length ? { ...row, meta } : row
}
// 목록 ↔ 표 ↔ 세기. 목록과 표는 같은 row를 쓴다: 고른 것이 그대로 건너가고, 손대지 않은 처음 모습만 저마다의 처음 모습으로 바뀐다.
// 열이 한도를 넘으면 말없이 빼지 않는다 — 넘은 채로 보이고 사람이 뺄 것을 고른다 (HC52)
export function withLook(s: RawCard['source'], look: Look, kept?: KeptRow): { source: RawCard['source']; kept?: KeptRow } {
  const table = s.table ?? ''
  const start = startSource(table)
  const now = lookOf(s)
  const list = now === 'list' ? undefined : kept?.list // 목록에서는 앞서 다녀온 표의 것을 쓰지 않는다
  if (look === 'count') return { source: patch(s, { row: undefined, order: undefined, show: 'count' }), kept: { row: s.row, order: s.order, list } }
  const back = now === 'count'
  const row = (back ? kept?.row : s.row) ?? start.row!
  const next = look === 'table' ? toTable(table, start.row!, row) : now === 'list' ? row : toList(table, start.row!, row, list)
  return { source: patch(s, { show: look === 'table' ? 'table' : undefined, row: structuredClone(next), ...(back && !isOwnRead(table) ? { order: kept?.order ?? start.order } : {}) }), ...(look === 'table' && { kept: { list: list ?? (now === 'table' ? undefined : row) } }) }
}

// 표의 열 — 첫 열과 갈 곳은 늘 그 자리라 뺀다. 화면에 서는 차례 그대로
export type ColumnAt = { key: string; name: string; from: 'label' | 'counts' | 'meta' }
export const columnsAt = (table: string, row: Row): ColumnAt[] => [
  ...(row.label === undefined ? [] : [{ key: row.label, name: fieldName(table, row.label), from: 'label' as const }]),
  ...(row.counts ?? []).map((c, i) => ({ key: `count_${i}`, name: c.label, from: 'counts' as const })),
  ...(row.meta ?? []).map((k) => ({ key: k, name: fieldName(table, k), from: 'meta' as const })),
]
// 한 자리 옮긴 row. 옮길 수 없으면 null. 앞글은 곁글과 자리를 바꾸는 때 곁글이 된다 (표에서는 뜻이 같다). 딸린 수는 저희끼리만 — 선언에서 늘 곁글 앞에 선다
export function moveColumn(row: Row, at: number, by: -1 | 1): Row | null {
  const cols = columnsAt('', row)
  const [a, b] = [cols[at], cols[at + by]]
  if (!a || !b) return null
  const swap = <T,>(list: readonly T[], i: number, j: number) => list.map((x, n) => (n === i ? list[j] : n === j ? list[i] : x))
  if (a.from === b.from && a.from !== 'label') {
    const first = cols.findIndex((c) => c.from === a.from)
    return a.from === 'meta' ? { ...row, meta: swap(row.meta!, at - first, at + by - first) } : { ...row, counts: swap(row.counts!, at - first, at + by - first) }
  }
  if (a.from !== 'label' && b.from !== 'label') return null
  const meta = [row.label!, ...(row.meta ?? [])]
  return patch(row, { label: undefined, meta: row.counts?.length ? meta : swap(meta, 0, 1) })
}
export function dropColumn(row: Row, at: number): Row {
  const cols = columnsAt('', row)
  const { from } = cols[at]
  if (from === 'label') return patch(row, { label: undefined })
  const first = cols.findIndex((c) => c.from === from)
  const rest = <T,>(list: readonly T[]) => (list.length > 1 ? list.filter((_, i) => i !== at - first) : undefined)
  return patch(row, from === 'meta' ? { meta: rest(row.meta!) } : { counts: rest(row.counts!) })
}
export const addColumn = (row: Row, key: string): Row => ({ ...row, meta: [...(row.meta ?? []), key] })
// 더할 수 있는 열. 링크의 주소는 갈 곳 열이 대신한다 (HC55)
export const columnChoices = (table: string, row: Row) => metaChoices(table, row.text).filter((f) => f.key !== row.label && !row.meta?.includes(f.key) && !(table === 'portal.links' && f.key === 'url'))

export const metaChoices = (table: string, text: string | undefined) =>
  (toldOf(table)?.oneOf ?? []).filter((f) => f.const !== 'id' && f.const !== text && f.const !== 'lens').map((f) => ({ key: f.const, name: f.description.split(' (')[0] }))

// ── 손잡이가 없는 것: 읽어서 보이고 그대로 둔다 ──
const KEPT: [string, string][] = [['empty', '빈 때의 글'], ['activity', '누르면 가는 화면'], ['area', '맡는 영역'], ['weight', '배치에 없을 때의 자리'], ['note', '나에게 남기는 메모'], ['css', '손으로 적은 스타일']]
export function fileOnly(raw: RawCard, pages: readonly PageSchema[]): string[] {
  const s = raw.source
  const table = typeof s.table === 'string' ? s.table : ''
  const held = [labelOf(s), heldOf(s), whenOf(s, pages), keywordOnly(s)]
  const beside = new Set(metaChoices(table, s.row?.text).map((f) => f.key))
  const inTable = s.show === 'table' // 표에서는 앞글 · 딸린 수 · 곁글이 모두 화면에서 옮기고 빼는 열이다
  return [
    ...(inTable ? [] : (s.row?.counts ?? []).map((c) => `딸린 것 세기 "${c.label}"`)),
    ...filtersOf(s).filter((f) => !held.includes(f)).map((f) => filterWord(table, f)),
    ...(inTable ? [] : (s.row?.meta ?? [])).filter((k) => !beside.has(k)).map((k) => `곁글 ${fieldName(table, k)}`),
    ...(s.row?.label && !inTable ? [`앞글 ${fieldName(table, s.row.label)}`] : []),
    ...(s.row && STARTS[table] && s.row.text !== STARTS[table].row.text ? [`줄의 글 ${fieldName(table, s.row.text)}`] : []),
    ...((s.order?.length ?? 0) > 1 ? [`그다음 차례 ${s.order!.slice(1).map((o) => fieldName(table, o.replace(/^-/, ''))).join(' · ')}`] : []),
    ...(s.ref ? ['출처 글'] : []),
    ...KEPT.flatMap(([k, name]) => (raw[k] === undefined ? [] : [name])),
  ]
}

// ── 사람 말로 (기본 카드와 내 카드를 견줄 때) ──
export function filterWord(table: string, f: HomeFilter, keyword?: HomeKeyword): string {
  if (f.is === 'label') return `"${f.value}" 레이블이 붙은 것`
  if (f.is === 'keyword') return `"${keyword && 'term' in keyword ? keyword.term : f.value}" 키워드에 붙은 것`
  if (f.is === 'situation') return '이 상황에 담긴 것'
  return `${fieldName(table, f.field)}${{ today: '가 오늘인 것', week: '가 이번 주인 것', empty: ' 칸이 빈 것', yes: ' 칸이 참인 것' }[f.is]}`
}
// 표의 열을 화면에 서는 차례로 — 폭이 좁아 숨은 열까지 모두 (HC57)
const columnWords = (table: string, row: HomeSource['row']) => (!row ? [] : [fieldName(table, row.text), ...(table === 'portal.links' ? ['갈 곳'] : []), ...columnsAt(table, row).filter((c) => table !== 'portal.links' || c.key !== 'url').map((c) => c.name)])
// 목록의 링크 줄에도 갈 곳이 늘 선다. 곁글에 적은 주소 칸은 그 자리에 다시 그려지지 않는다
const listWords = (table: string, row: HomeSource['row']) => {
  const links = table === 'portal.links'
  return [
    ...[row?.label, row?.text].flatMap((k) => (k ? [fieldName(table, k)] : [])),
    ...(links ? ['갈 곳(사이트 주소)'] : []),
    ...(row?.meta ?? []).filter((k) => !links || k !== 'url').map((k) => fieldName(table, k)),
    ...(row?.counts ?? []).map((x) => x.label),
  ]
}
export function describeCard(c: Pick<HomeCard, 'title' | 'source' | 'keyword'>): { what: string; text: string }[] {
  const { table = '', filter = [], order = [], row, show, kind, to } = c.source
  if (kind !== 'table') return [{ what: '이름', text: c.title }, { what: '무엇을', text: kind === 'shortcut' ? `바로가기 ${to ?? ''}` : kind === 'heading' ? '구분 제목' : kind === 'calendar' ? `달력 · ${c.source.week === 'monday' ? '월요일' : '일요일'}부터 · 공휴일 ${c.source.holidays === false ? '안 보임' : '보임'}` : kind === 'document' ? `문서 ${c.source.doc ?? ''}${c.source.from === 'end' ? ' · 끝에서부터' : ''}` : turnsRepoOf(c.source) ? `답이나 확인을 기다리는 이슈 · ${turnsRepoOf(c.source) === 'company' ? '회사' : '제품'}` : isNow(c.source) ? '에이전트가 적어 둔 지금' : isLocalServices(c.source) ? '내 로컬 서비스의 켜짐 · 꺼짐' : '안내 카드' }]
  return [
    { what: '이름', text: c.title },
    { what: '무엇을', text: tableName(table) },
    { what: '어떤 것만', text: filter.map((f) => filterWord(table, f, c.keyword)).join(' · ') || '모두' },
    { what: '차례', text: order.map((o) => orderChoices(table, o).find((x) => x.key === o)!.name).join(' · ') || '정해진 차례' },
    { what: '보이는 꼴', text: show === 'count' ? '세기' : show === 'table' ? `표 — ${columnWords(table, row).join(' · ')}` : `목록 — ${listWords(table, row).join(' · ')}` },
  ]
}

// ── 날것 → 그릴 카드 ── 안 적어도 되는 칸을 서버와 같은 뜻으로 채운다 (home-file.ts fill). 저장할 때는 날것을 보낸다
export function cardOf(raw: RawCard, o: { pages: readonly PageSchema[]; goTo: (to: string | undefined) => HomeGo; keywordTo?: (id: number) => HomeKeyword }): HomeCard {
  const { kind, table } = raw.source
  const { dress, problems } = cleanDress(raw)
  const keyword = kind === 'table' ? keywordIdOf({ filter: filtersOf(raw.source) }) : null
  const activity = kind === 'table' && raw.activity === undefined ? (homeReadOf(table ?? '')?.pages[0] ?? o.pages.find((p) => p.source.table === table && (!raw.source.of || p.persona === raw.source.of))?.route) : raw.activity
  return {
    weight: 'normal',
    empty: kind === 'shortcut' ? '갈 곳이 없다' : kind === 'heading' ? '자료가 없는 글 한 줄' : kind === 'calendar' ? '이번 달과 오늘' : kind === 'document' ? '문서를 쓰면 여기에 보인다' : '맞는 줄이 생기면 여기에 온다',
    ...withDress(raw, dress), // 꾸밈은 검사를 지난 것만 (서버와 같은 함수)
    ...(problems.length > 0 && { lookProblems: problems }),
    ...(activity === undefined ? {} : { activity }),
    source: { ref: kind === 'shortcut' ? '내 카드 — 바로가기' : kind === 'heading' ? '내 카드 — 구분 제목' : kind === 'calendar' ? '내 카드 — 달력' : kind === 'document' ? '내 카드 — 문서' : `내 카드 — ${table}`, ...raw.source },
    mine: true,
    ...(kind === 'shortcut' ? { go: o.goTo(raw.source.to) } : {}),
    ...(keyword !== null && o.keywordTo ? { keyword: o.keywordTo(keyword) } : {}),
  } as HomeCard
}
export const goToOf = (linkGo: (id: number) => HomeGo, pageGo?: (to: string | undefined) => HomeGo | null) => (to: string | undefined): HomeGo => {
  const id = linkIdOf(to)
  return id === null ? (pageGo?.(to) ?? { kind: 'screen', to: to ?? '' }) : linkGo(id)
}

// 놓기 전에 화면에서 아는 까닭 — 서버가 끝내기 때 다시 본다
// before = 고치기 전의 글. 처음부터 가리키던 키워드가 휴지통에 있는 것은 막지 않는다 — 이름은 바꿀 수 있게 (까닭은 2단계에 보인다)
export function draftProblems(card: HomeCard, before?: RawCard): string[] {
  const { mine: _m, go, keyword, min: _n, lookProblems: _l, ...section } = card // 꾸밈에서 뺀 값은 막지 않는다: 카드는 그리고, 까닭은 꾸밈 자리가 말한다
  if (!card.title.trim()) return ['이름이 비었다 — 이름을 적으면 놓을 수 있다']
  const text = (what: string, v: string, max: number) => {
    const why = textProblem(v, max)
    return why ? [`${what}: ${why}`] : []
  }
  return [
    ...text('이름', card.title, CARD_TEXT_MAX.title),
    ...(card.icon && 'text' in card.icon ? text('그림 글자', card.icon.text, CARD_TEXT_MAX.icon) : []),
    ...checkHomeSection(section),
    ...(go?.kind === 'none' ? [go.why] : []),
    ...(keyword && 'why' in keyword && !(before && keywordIdOf({ filter: filtersOf(before.source) }) === keyword.id) ? [keyword.why] : []),
  ]
}
