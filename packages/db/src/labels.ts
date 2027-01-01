// 레이블의 서버 규칙 (docs/plan/plan-labels.md 5 · 6절, 이슈 #89 — 15-1 정한 것)
// 데이터 길(data.ts)이 표마다 부른다 (keywords.ts의 TABLE_RULES가 이어 붙인다). 화면이 막는 것만으로는 막지 않는다
// - portal.labels: name_key를 서버가 씀 · 이름 비면 · 50자 넘으면 400 · 같은 이름(휴지통 줄 포함)이면 409 · 색은 열 개 가운데 · 설명 200자
//   새 줄의 position = 끝 (서버가 정함), 색이 없으면 아직 안 쓴 색 가운데 팔레트 차례 첫째 (다 쓰였으면 gray)
// - 키워드 · 링크의 labelIds: 정수 배열 · 겹침 빼고 작은 수부터 (책은 붙인 차례대로 — 첫 레이블이 꽂을 선반) · 20개까지 · 없는 id 400 · 새로 더하는 휴지통 레이블 400
//   (이미 붙어 있던 휴지통 레이블 id는 그대로 둔다 — 고치기 칸에 안 보여도 저장할 때 날아가지 않게)
// - 차례(order) · 붙은 수(usage) 끝점
// - 쓰는 곳(scope) 둘 — words = 키워드 · 링크 …, books = 책 — 은 서로 보이지 않는 두 목록이다: 이름 겹침 · 색 고르기 · 차례 · 붙이기를 쪽마다 본다 (docs/plan/plan-bookshelf.md 15절)
// 이 파일은 keywords.ts를 가져오지 않는다 (keywords.ts가 이 파일을 가져와 TABLE_RULES에 넣으므로 — 돌고 도는 가져오기를 막음)
import { and, asc, eq, inArray, isNull, max } from 'drizzle-orm'
import type { PageSchema } from '../../../schemas/page-schema.ts'
import type { Exec } from './client.ts'
import { EditError } from './edit-error.ts'
import { editLogOf } from './tables/index.ts'
import { keywords } from './tables/portal/keywords.ts'
import { labels } from './tables/portal/labels.ts'
import { library } from './tables/portal/library.ts'
import { links } from './tables/portal/links.ts'
import { placeNotes } from './tables/portal/place-notes.ts'
import { shortcuts } from './tables/portal/shortcuts.ts'

// 색은 고른 이름 하나 (hex를 받지 않는다). 화면은 이름 → --label-<이름>-bg · -fg · -line 토큰으로 그린다 (packages/shell/src/tokens.css — @madeleine/shell)
export const LABEL_COLORS = ['gray', 'brown', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const
export type LabelColor = (typeof LABEL_COLORS)[number]
// 쓰는 곳. 만든 뒤에는 바꾸지 않는다
export const LABEL_SCOPES = ['words', 'books'] as const
export type LabelScope = (typeof LABEL_SCOPES)[number]
export const LABEL_NAME_MAX = 50
export const LABEL_DESC_MAX = 200
export const LABEL_IDS_MAX = 20 // 줄 하나에 붙는 레이블 수
const DB_INT_MAX = 2_147_483_647 // id 칸(integer)의 끝. 넘는 수는 DB 오류가 되기 전에 거절한다

// 같게 보는 규칙: keywords.ts normalizeTerm과 같음 (NFKC → 앞뒤 빈칸 지움 → 가운데 빈칸 여럿을 하나로 → 영문 소문자). 시험이 둘이 같은지 본다
export const normalizeName = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

export const isLabelColor = (v: unknown): v is LabelColor => typeof v === 'string' && (LABEL_COLORS as readonly string[]).includes(v)

export const isWordLabel = eq(labels.scope, 'words') // 이름으로 짝을 찾는 자리(링크 담기 · 제안 · 홈의 거름)는 이쪽만 본다. 책 레이블은 짝이 되지 않는다
const isLabelScope = (v: unknown): v is LabelScope => typeof v === 'string' && (LABEL_SCOPES as readonly string[]).includes(v)

type LabelLike = { id: number; name: string; nameKey: string; color?: string; deletedAt?: Date | string | null }

// 같은 이름의 레이블 (휴지통 줄도 — 유일 색인이 자리를 지키므로)
export function labelClash(name: string, others: readonly LabelLike[]): LabelLike | null {
  const key = normalizeName(name)
  return others.find((o) => o.nameKey === key) ?? null
}

export function labelClashMessage(other: LabelLike): string {
  const trashed = other.deletedAt ? ' — 휴지통에 있다 (휴지통에서 되살린다)' : ''
  return `같은 이름의 레이블이 이미 있다: 「${other.name}」 (대소문자 · 빈칸 · 전각 차이는 같게 본다)${trashed}`
}

// 색이 없을 때: 살아 있는 레이블이 아직 안 쓴 색 가운데 팔레트 차례 첫째, 다 쓰였으면 gray
export function nextColor(used: readonly string[]): LabelColor {
  const taken = new Set(used)
  return LABEL_COLORS.find((c) => !taken.has(c)) ?? 'gray'
}

type Values = Record<string, unknown>

// 이름 · 색 · 설명 검사 (DB 없이). others = 같은 쪽의 다른 레이블 모두 (휴지통 포함, 고치는 줄 자신은 뺀 것)
export function checkLabelValues(values: Values, before: Values | null, others: readonly LabelLike[]): Values {
  const out = { ...values }
  delete out.nameKey // 화면이 보낸 값은 믿지 않는다
  delete out.position // 차례는 order 끝점만
  if (before !== null && 'scope' in out) throw new EditError(400, '레이블을 쓰는 곳은 바꾸지 않는다 — 다른 쪽에도 쓰려면 거기에 새로 만든다')
  if (before === null && !('name' in out)) throw new EditError(400, '레이블 이름은 비울 수 없다')
  if ('name' in out) {
    const name = String(out.name ?? '').trim()
    if (!name) throw new EditError(400, '레이블 이름은 비울 수 없다')
    if (name.length > LABEL_NAME_MAX) throw new EditError(400, `레이블 이름은 ${LABEL_NAME_MAX}자까지 (지금 ${name.length}자)`)
    const clash = labelClash(name, others)
    if (clash) throw new EditError(409, labelClashMessage(clash), clash.deletedAt ? { trashed: clash.id } : {}) // 화면이 되살리기를 내놓게
    out.name = name
    out.nameKey = normalizeName(name)
  }
  if ('color' in out) {
    const color = out.color
    if ((color === '' || color === null || color === undefined) && before === null) delete out.color // 새 줄: 서버가 고름
    else if (!isLabelColor(color)) throw new EditError(400, `색은 ${LABEL_COLORS.join(' · ')} 가운데 하나`)
  }
  if (before === null && !('color' in out)) out.color = nextColor(others.filter((o) => !o.deletedAt).map((o) => o.color ?? ''))
  if ('description' in out) {
    const desc = String(out.description ?? '').trim()
    if (desc.length > LABEL_DESC_MAX) throw new EditError(400, `레이블 설명은 ${LABEL_DESC_MAX}자까지 (지금 ${desc.length}자)`)
    out.description = desc
  }
  return out
}

// portal.labels: 새 줄이면 before = null
export async function labelRules(tx: Exec, values: Values, before: Values | null): Promise<Values> {
  const scope = (before ?? values).scope ?? 'words'
  if (!isLabelScope(scope)) throw new EditError(400, `레이블을 쓰는 곳은 ${LABEL_SCOPES.join(' · ')} 가운데 하나`)
  const others = await tx
    .select({ id: labels.id, name: labels.name, nameKey: labels.nameKey, color: labels.color, deletedAt: labels.deletedAt })
    .from(labels)
    .where(eq(labels.scope, scope))
  const out = checkLabelValues(values, before, before ? others.filter((o) => o.id !== Number(before.id)) : others)
  if (before === null) {
    const [{ last }] = await tx.select({ last: max(labels.position) }).from(labels).where(eq(labels.scope, scope))
    out.position = (last ?? -1) + 1
    out.scope = scope
  }
  return out
}

// ── 키워드 · 링크의 labelIds ──

// 화면에서 온 값 → 정수 배열 (글자로 와도 수로). 겹침 빼고 작은 수부터 (고친 기록의 전 · 후가 흔들리지 않게).
// ordered = 온 차례를 지킨다: 책은 첫 레이블이 꽂을 선반이다 (docs/plan/plan-bookshelf.md 16절)
export function parseLabelIds(raw: unknown, ordered = false): number[] {
  const list = raw === null || raw === undefined || raw === '' ? [] : raw
  if (!Array.isArray(list)) throw new EditError(400, 'labelIds는 목록이어야 한다')
  const ids = list.map((v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v))
  for (const id of ids) if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || id > DB_INT_MAX) throw new EditError(400, 'labelIds는 레이블 id(양의 정수) 목록')
  const out = [...new Set(ids as number[])]
  if (!ordered) out.sort((a, b) => a - b)
  if (out.length > LABEL_IDS_MAX) throw new EditError(400, `레이블은 줄 하나에 ${LABEL_IDS_MAX}개까지`)
  return out
}

// 있는 레이블 id인가 · 새로 더하는 것이 휴지통 레이블인가. known = 그 id들의 레이블 (휴지통 포함), before = 고치기 전 붙어 있던 id
export function checkLabelIds(ids: readonly number[], before: readonly number[], known: readonly { id: number; deletedAt: Date | string | null }[]): number[] {
  const byId = new Map(known.map((l) => [l.id, l]))
  const had = new Set(before)
  for (const id of ids) {
    const l = byId.get(id)
    if (!l) throw new EditError(400, `없는 레이블: ${id}번`)
    if (l.deletedAt && !had.has(id)) throw new EditError(400, `휴지통에 있는 레이블은 새로 붙이지 않는다: ${id}번 (설정에서 되살린다)`)
  }
  return [...ids]
}

const idsOf = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n)) : [])

// 표 규칙 안에서: labelIds가 있으면 정리 · 검사. scope = 그 표에 붙는 레이블의 쪽
export async function labelIdsRule(tx: Exec, values: Values, before: Values | null, scope: LabelScope = 'words'): Promise<Values> {
  if (!('labelIds' in values)) return values
  const ids = parseLabelIds(values.labelIds, scope === 'books')
  const known = ids.length ? await tx.select({ id: labels.id, scope: labels.scope, deletedAt: labels.deletedAt }).from(labels).where(inArray(labels.id, ids)) : []
  const other = known.find((l) => l.scope !== scope)
  if (other) throw new EditError(400, scope === 'books' ? `책에는 책 레이블만 붙인다: ${other.id}번은 키워드 · 링크의 레이블이다` : `책 레이블은 책에만 붙인다: ${other.id}번`)
  return { ...values, labelIds: checkLabelIds(ids, idsOf(before?.labelIds), known) }
}

// ── 차례: POST /api/data/portal.labels/order { ids } ──
// 한쪽의 살아 있는 레이블 모두를 빠짐없이 한 번씩 (아니면 400 — 두 쪽이 섞여도). 바뀐 줄만 → [{ id, before, after }]
export function planOrder(raw: unknown, alive: readonly { id: number; position: number }[]): { id: number; before: number; after: number }[] {
  const body = raw as { ids?: unknown } | null
  if (typeof body !== 'object' || body === null || !Array.isArray(body.ids)) throw new EditError(400, '본문은 { ids: [레이블 id …] }')
  const ids = body.ids.map((v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v))
  if (!ids.every((id): id is number => typeof id === 'number' && Number.isInteger(id))) throw new EditError(400, 'ids는 정수 목록')
  const live = new Map(alive.map((l) => [l.id, l.position]))
  if (new Set(ids).size !== ids.length) throw new EditError(400, 'ids에 같은 id가 두 번 있다')
  if (ids.length !== live.size || ids.some((id) => !live.has(id)))
    throw new EditError(400, `ids는 살아 있는 레이블 ${live.size}개를 빠짐없이 한 번씩 (휴지통 · 없는 id는 넣지 않는다)`)
  return ids.flatMap((id, i) => (live.get(id) === i ? [] : [{ id, before: live.get(id)!, after: i }]))
}

export async function orderLabels(db: Exec, input: unknown) {
  return db.transaction(async (tx) => {
    const all = await tx.select({ id: labels.id, position: labels.position, scope: labels.scope }).from(labels).where(isNull(labels.deletedAt))
    // 어느 쪽인지는 보낸 첫 번호가 말한다
    const first = Number((input as { ids?: unknown[] } | null)?.ids?.[0])
    const scope = all.find((l) => l.id === first)?.scope ?? 'words'
    const plan = planOrder(input, all.filter((l) => l.scope === scope))
    const log = editLogOf('portal.labels')
    const at = new Date()
    for (const p of plan) {
      await tx.update(labels).set({ position: p.after, updatedAt: at }).where(eq(labels.id, p.id))
      await tx.insert(log).values({ table: 'portal.labels', rowId: p.id, field: 'position', before: p.before, after: p.after })
    }
    const rows = await tx.select().from(labels).where(and(eq(labels.scope, scope), isNull(labels.deletedAt))).orderBy(asc(labels.position), asc(labels.id))
    return { changed: plan.length, rows }
  })
}

// ── 붙은 수: GET /api/data/portal.labels/usage → { "<id>": { keywords, links, shortcuts?, placeNotes?, library? } } ──
// 살아 있는 줄만 센다 (휴지통 레이블의 id도 센다 — 되살리면 그대로 돌아오는 자리라서).
// Cue 새 표 둘(#116 덩이 2)과 책장(#211)은 그 목록을 넘겼을 때만 칸이 생긴다 — 옛 화면 · 옛 응답 꼴은 그대로 (설정 화면 글은 덩이 4)
type UsageSlot = { keywords: number; links: number; shortcuts?: number; placeNotes?: number; library?: number }
export type LabelUsage = Record<string, UsageSlot>
type IdLists = readonly (readonly number[])[]

export function countUsage(keywordIds: IdLists, linkIds: IdLists, more: { shortcuts?: IdLists; placeNotes?: IdLists; library?: IdLists } = {}): LabelUsage {
  const out: LabelUsage = {}
  const extra = (['shortcuts', 'placeNotes', 'library'] as const).filter((k) => more[k] !== undefined)
  const bump = (id: number, k: keyof UsageSlot) => {
    const slot = (out[String(id)] ??= { keywords: 0, links: 0, ...Object.fromEntries(extra.map((e) => [e, 0])) })
    slot[k] = (slot[k] ?? 0) + 1
  }
  for (const ids of keywordIds) for (const id of new Set(ids)) bump(id, 'keywords')
  for (const ids of linkIds) for (const id of new Set(ids)) bump(id, 'links')
  for (const k of extra) for (const ids of more[k] ?? []) for (const id of new Set(ids)) bump(id, k)
  return out
}

// 표가 아직 없으면 (마이그레이션 전) 빈 목록 — 키워드 · 링크 셈은 그대로 나간다
async function idsOrNone(read: () => Promise<{ ids: number[] | null }[]>): Promise<number[][]> {
  try {
    return (await read()).map((r) => r.ids ?? [])
  } catch (e) {
    if (isMissingRelation(e)) return []
    throw e
  }
}

export async function labelUsage(db: Exec): Promise<LabelUsage> {
  const [k, l, s, p, b] = await Promise.all([
    db.select({ ids: keywords.labelIds }).from(keywords).where(isNull(keywords.deletedAt)),
    db.select({ ids: links.labelIds }).from(links).where(isNull(links.deletedAt)),
    idsOrNone(() => db.select({ ids: shortcuts.labelIds }).from(shortcuts).where(isNull(shortcuts.deletedAt))),
    idsOrNone(() => db.select({ ids: placeNotes.labelIds }).from(placeNotes).where(isNull(placeNotes.deletedAt))),
    idsOrNone(() => db.select({ ids: library.labelIds }).from(library).where(isNull(library.deletedAt))),
  ])
  return countUsage(
    k.map((r) => r.ids ?? []),
    l.map((r) => r.ids ?? []),
    { shortcuts: s, placeNotes: p, library: b },
  )
}

// 휴지통 화면용 페이지 모양 (GET /api/trash가 portal.labels 줄에 붙인다). 레이블은 페이지 스키마 화면이 없어서 코드로 짠다.
// persona가 빈 글이라 휴지통 화면의 "페르소나" 글은 빠지고, personas는 서버가 모든 페르소나로 채운다
export const LABELS_TRASH_PAGE: PageSchema = {
  id: 'portal.labels',
  persona: '',
  route: 'settings',
  title: '레이블',
  view: 'list',
  source: { table: 'portal.labels', order: ['position'] },
  summary: ['name', 'description'],
  cells: [
    { key: 'name', label: '이름', type: 'text' },
    { key: 'description', label: '설명', type: 'text' },
  ],
}
const BOOK_LABELS_TRASH_PAGE: PageSchema = { ...LABELS_TRASH_PAGE, id: 'portal.labels.books', title: '책 레이블' } // 이름이 같은 둘이 나란히 있어도 가려진다
export const labelTrashPage = (row: { scope?: unknown }) => (row.scope === 'books' ? BOOK_LABELS_TRASH_PAGE : LABELS_TRASH_PAGE)

// 데이터 길에서 쓸 수 있는 칸 가운데 페이지 스키마에 없는 것 (설정 화면이 그리는 표 · 책장의 상세에 끼운 조각이 적는 칸)
export const CODE_FIELDS: Record<string, readonly string[]> = {
  'portal.labels': ['name', 'color', 'description', 'scope'], // scope는 만들 때만 (checkLabelValues)
  'portal.library': ['isbn'],
}

// 마이그레이션 전 (표 · 칸이 아직 없음): Postgres 42P01 없는 표 · 42703 없는 칸 (drizzle이 cause로 감쌀 수 있다)
export function isMissingRelation(e: unknown): boolean {
  for (let cur = e as { code?: string; cause?: unknown } | undefined, i = 0; cur && i < 3; cur = cur.cause as typeof cur, i++)
    if (cur.code === '42P01' || cur.code === '42703') return true
  return false
}
