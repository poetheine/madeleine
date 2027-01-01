// 페이지 스키마로 묶인 데이터 읽기 · 쓰기 (docs/spec/spec-parent-data.md 5 · 6절)
// - 어떤 표를 쓸 수 있나: tables/index.ts의 DATA_TABLES
// - 그 표의 어떤 필드를 쓸 수 있나: 그 표를 source로 둔 페이지 스키마들의 칸(cells.key) 합집합
// - 고친 것은 한 칸 = 한 줄로 기록 표에 남는다 (어느 기록 표인가: tables/index.ts의 editLogOf — 부모 표는 parent.edits, 키워드 게시판 표는 portal.edits)
// - 표마다 서버 규칙이 있으면 넣기 · 고치기 앞에 부른다 (keywords.ts의 TABLE_RULES: term_key · 같은 키워드 거절 · 링크 주소)
// - 지우기 = 휴지통 (deleted_at에 지운 때). 데이터는 제자리, 휴지통 화면 하나가 모든 표의 지운 줄을 모은다 (spec-parent-data.md 14절)
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { and, asc, desc, eq, getTableColumns, gte, isNotNull, isNull, lte, sql, type SQL } from 'drizzle-orm'
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core'
import { checkPageSchema, isHomePage, type AnyPageSchema, type HomePageSchema, type PageSchema } from '../../../schemas/page-schema.ts'
import { visible } from '../../../schemas/unknown-keys.ts'
import { APP_HREF_MAX } from './app-links.ts'
import type { Exec } from './client.ts'
import { EditError } from './edit-error.ts'
import { TABLE_RULES, uniqueViolation } from './keywords.ts'
import { HOLDING_TABLES, mustBeOpen, parseSituationIds, type SituationStates } from './situation-into.ts'
import { CODE_FIELDS, isMissingRelation, isWordLabel, labelClash, LABEL_NAME_MAX } from './labels.ts'
import { keywordOf, keywordRefId } from './home-pure.ts'
import { filterWhere, LABEL_FIELD, lensWhere, parseFilters, type LabelLook } from './row-filter.ts'
import { keywords } from './tables/portal/keywords.ts'
import { labels } from './tables/portal/labels.ts'
import { appOfTable, DATA_TABLES, editLogOf, inApp, isTableApp, QUIET_ERROR_TABLES, type DataTableName } from './tables/index.ts'

export const SCHEMAS_ROOT = fileURLToPath(new URL('../../../schemas', import.meta.url))

// schemas/pages 아래 모든 페이지 스키마 (모양이 틀린 파일은 errors에).
// pages = 표에 묶인 화면 (읽기 · 쓰기 · 휴지통이 이것만 본다), homes = 페르소나 홈 (home 뷰 — 섹션 목록, 표에 묶이지 않음)
export function loadPages(): { pages: PageSchema[]; homes: HomePageSchema[]; errors: string[] } {
  const pages: PageSchema[] = []
  const homes: HomePageSchema[] = []
  const errors: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.name.endsWith('.json')) {
        const where = path.slice(SCHEMAS_ROOT.length + 1).replaceAll('\\', '/')
        let raw: unknown
        try {
          raw = JSON.parse(readFileSync(path, 'utf8'))
        } catch (e) {
          errors.push(`${where}: JSON이 아니다 (${String(e)})`)
          continue
        }
        const found = checkPageSchema(raw, where)
        if (found.length) errors.push(...found)
        else if (isHomePage(raw as AnyPageSchema)) homes.push(raw as HomePageSchema)
        else pages.push(raw as PageSchema)
      }
    }
  }
  walk(join(SCHEMAS_ROOT, 'pages'))
  return { pages, homes, errors }
}

export function tableOf(name: string): PgTable {
  if (!Object.hasOwn(DATA_TABLES, name)) throw new EditError(404, `없는 표: ${name}`)
  return DATA_TABLES[name as DataTableName] as unknown as PgTable
}

export function columnsOf(name: string): Record<string, PgColumn> {
  return getTableColumns(tableOf(name)) as Record<string, PgColumn>
}

// 쓸 수 있는 필드 = 그 표를 가리키는 페이지 스키마들의 칸 + 코드 목록 CODE_FIELDS (페이지 스키마 화면이 없는 표 — 레이블은 설정 화면이 그린다)
export function writableFields(pages: PageSchema[], table: string): Set<string> {
  const keys = new Set<string>(CODE_FIELDS[table] ?? [])
  for (const p of pages) if (p.source.table === table) for (const c of p.cells) keys.add(c.key)
  return keys
}

// 비워 둔 칸 중 기본값이 있는 칸: 보내지 않고 DB 기본값을 쓴다 (예: 식품 기준량 100g)
const SKIP = Symbol('skip')

// 화면에서 온 값 → 필드 값 (필드의 종류에 맞춰). 맞지 않으면 거절
function coerce(column: PgColumn, key: string, value: unknown): unknown {
  if (value === null || value === undefined || value === '') {
    if (column.dataType === 'array') return []
    if (column.notNull) {
      if (column.dataType === 'string' && column.hasDefault) return ''
      if (column.hasDefault) return SKIP
      throw new EditError(400, `${key}는 비울 수 없다`)
    }
    return null
  }
  switch (column.dataType) {
    case 'string':
      if (typeof value !== 'string' && typeof value !== 'number') throw new EditError(400, `${key}는 글자여야 한다`)
      if (column.columnType === 'PgDateString' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw new EditError(400, `${key}는 YYYY-MM-DD`)
      return String(value).slice(0, 2000)
    case 'number': {
      const n = Number(value)
      // 정수 칸(integer · serial)과 소수 칸(double precision: 영양 성분)을 가른다
      const decimal = column.columnType === 'PgDoublePrecision' || column.columnType === 'PgReal'
      if (decimal ? !Number.isFinite(n) : !Number.isInteger(n)) throw new EditError(400, `${key}는 ${decimal ? '수' : '정수'}여야 한다`)
      if (n < 0) throw new EditError(400, `${key}는 0보다 작을 수 없다`)
      return n
    }
    case 'boolean':
      if (typeof value !== 'boolean') throw new EditError(400, `${key}는 참 · 거짓`)
      return value
    case 'array':
      // textarea 칸이 text[] 필드에 묶이면 글자로 온다: 줄마다 하나 (키워드의 변형). 빈 줄은 뺀다
      if (typeof value === 'string')
        return value
          .split(/\r?\n/)
          .map((v) => v.trim())
          .filter(Boolean)
      if (!Array.isArray(value)) throw new EditError(400, `${key}는 목록이어야 한다`)
      return value.map((v) => String(v))
    default:
      throw new EditError(400, `${key}는 화면에서 고칠 수 없는 종류 (${column.dataType})`)
  }
}

// 긴 글을 자르지 않고 거절하는 칸: 잘린 주소는 다른 곳을 열 수 있다. 표의 규칙은 자른 뒤에 돌아 원래 길이를 모르므로 여기서 본다
const WHOLE: Record<string, string> = { 'portal.links': 'url', 'portal.library': 'noteUrl' }

function pick(pages: PageSchema[], table: string, input: unknown): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new EditError(400, '본문은 { 필드: 값 }')
  const allowed = writableFields(pages, table)
  const columns = columnsOf(table)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    if (!allowed.has(key) || !columns[key]) throw new EditError(400, `${table}.${key}는 화면에서 고칠 수 없다 (페이지 스키마의 칸이 아님)`)
    if (WHOLE[table] === key && typeof value === 'string' && value.length > APP_HREF_MAX) throw new EditError(400, `주소는 ${APP_HREF_MAX}자까지`)
    const v = coerce(columns[key], key, value)
    if (v !== SKIP) out[key] = v
  }
  return out
}

export type ListQuery = { from?: string; to?: string; field?: string; order?: string[]; filter?: string[]; today?: string; lens?: string } // lens = 이 페르소나에 보이는 것만 (홈 카드 — row-filter.ts lensWhere)

// 거름 label에 적힌 이름 → 레이블 id. 같게 보는 규칙은 레이블을 만들 때와 같다 (labels.ts labelClash — 대소문자 · 빈칸 · 전각).
// 없는 이름 · 휴지통의 레이블은 빈 목록이 아니라 까닭으로 거절한다. 까닭에는 적은 이름만 — 다른 레이블 이름은 싣지 않는다
export function labelFinder(all: readonly { id: number; name: string; nameKey: string; deletedAt: Date | null }[]) {
  return (name: string): number => {
    const typed = visible(name.trim().slice(0, LABEL_NAME_MAX))
    const found = labelClash(name, all)
    if (!found) throw new EditError(404, `「${typed}」 레이블이 없다 — 설정의 레이블 이름과 같은지 본다`)
    if (found.deletedAt) throw new EditError(404, `「${typed}」 레이블은 휴지통에 있다 — 되살리거나 카드의 거름을 고친다`)
    return found.id
  }
}

// 살아 있는 줄 + 거름. 줄 읽기와 세기가 같은 조건을 쓴다
async function liveWhere(db: Exec, table: string, { filter: raw = [], today, lens }: Pick<ListQuery, 'filter' | 'today' | 'lens'>): Promise<SQL[]> {
  const columns = columnsOf(table)
  const filters = parseFilters(raw)
  const seen = lensWhere(table, lens)
  let look: LabelLook | undefined
  if (filters.some((f) => f.is === 'label' || (f.is === 'empty' && f.field === LABEL_FIELD))) {
    const read = (where?: SQL) => db.select({ id: labels.id, name: labels.name, nameKey: labels.nameKey, deletedAt: labels.deletedAt }).from(labels).where(where)
    const missing = <T>(then: () => T) => (e: unknown) => {
      if (isMissingRelation(e)) return then() // 마이그레이션 전
      throw e
    }
    // 책 레이블은 보지 않는다. 쓰는 곳의 칸이 아직 없으면 온 레이블, 표가 없으면 빈 목록
    const all = await read(isWordLabel).catch(missing(() => read().catch(missing(() => []))))
    look = { find: labelFinder(all), alive: all.filter((l) => !l.deletedAt).map((l) => l.id) }
  }
  const where = filterWhere(columns, filters, today, look)
  // 키워드가 없거나 휴지통에 있으면 빈 목록이 아니라 까닭으로 (레이블과 같게)
  for (const f of filters) {
    const id = f.is === 'keyword' ? keywordRefId(f.value) : null
    if (id === null) continue
    const [row] = await db.select({ id: keywords.id, term: keywords.term, lens: keywords.lens, deletedAt: keywords.deletedAt }).from(keywords).where(eq(keywords.id, id))
    const found = keywordOf(id, row, lens)
    if ('why' in found) throw new EditError(404, found.why)
  }
  return [...(columns.deletedAt ? [isNull(columns.deletedAt)] : []), ...seen, ...where]
}

// 거름을 지난 살아 있는 줄의 수 (홈의 세기 카드). 줄은 읽지 않는다
export async function countRows(db: Exec, table: string, q: Pick<ListQuery, 'filter' | 'today' | 'lens'> = {}): Promise<{ count: number }> {
  const where = await liveWhere(db, table, q)
  try {
    return { count: await db.$count(tableOf(table), and(...where)) }
  } catch (e) {
    if (isMissingTable(e)) return { count: 0 }
    throw e
  }
}

// 살아 있는 줄만 (지운 줄은 휴지통에서만 보인다). 거름 · 차례의 필드는 그 표의 것만 — 목록 밖은 거절
export async function listRows(db: Exec, table: string, q: ListQuery = {}) {
  const columns = columnsOf(table)
  const where = await liveWhere(db, table, q)
  if (q.field) {
    if (!Object.hasOwn(columns, q.field)) throw new EditError(400, `없는 필드: ${q.field}`)
    const col = columns[q.field]
    if (q.from) where.push(gte(col, q.from))
    if (q.to) where.push(lte(col, q.to))
  }
  // '-필드' = 큰 것부터 (키워드: 고친 때 최근 것부터)
  const order = (q.order ?? [])
    .map((k) => (k.startsWith('-') ? { key: k.slice(1), down: true } : { key: k, down: false }))
    .map((o) => {
      if (!Object.hasOwn(columns, o.key)) throw new EditError(400, `없는 차례 필드: ${o.key}`)
      return o.down ? desc(columns[o.key]) : asc(columns[o.key])
    })
  try {
    return await selectLive(db, table, where.length ? and(...where) : undefined, order.length ? order : columns.id ? [asc(columns.id)] : [])
  } catch (e) {
    // 표가 아직 없다 (코드가 마이그레이션보다 먼저 온 때 — portal.labels): 빈 목록. 화면은 "레이블이 없다"로 보인다
    if (isMissingTable(e)) return []
    throw e
  }
}

// 고른 칸만 읽는 꼴 (drizzle select(칸들) · select() 둘을 한 꼴로)
type Selector = (pick?: Record<string, PgColumn>) => { from: (t: PgTable) => { where: (w?: SQL) => { orderBy: (...o: SQL[]) => Promise<unknown[]> } } }

// 칸이 아직 없다 (Postgres 42703 — 코드가 마이그레이션보다 먼저 온 때, 예: 키워드 · 링크의 label_ids):
// 있는 칸만 다시 읽고, 없는 칸은 빈 값(배열 칸은 [])으로 채운다. 마이그레이션 뒤에는 이 길을 타지 않는다
async function selectLive(db: Exec, table: string, where: SQL | undefined, order: SQL[]): Promise<Record<string, unknown>[]> {
  const t = tableOf(table)
  const select = ((pick?: Record<string, PgColumn>) => (pick ? db.select(pick) : db.select())) as unknown as Selector
  try {
    return (await select().from(t).where(where).orderBy(...order)) as Record<string, unknown>[]
  } catch (e) {
    if (!isMissingColumn(e)) throw e
    const { name, schema } = getTableConfig(t)
    const live = new Set(
      ((await db.execute(sql`select column_name from information_schema.columns where table_schema = ${schema ?? 'public'} and table_name = ${name}`)) as unknown as { column_name: string }[]).map(
        (r) => r.column_name,
      ),
    )
    const columns = columnsOf(table)
    const pick: Record<string, PgColumn> = {}
    const missing: Record<string, unknown> = {}
    for (const [key, col] of Object.entries(columns)) {
      if (live.has(col.name)) pick[key] = col
      else missing[key] = col.dataType === 'array' ? [] : null
    }
    if (!Object.keys(missing).length) throw e
    warnMissing(table, Object.keys(missing))
    const rows = (await select(pick).from(t).where(where).orderBy(...order)) as Record<string, unknown>[]
    return rows.map((r) => ({ ...r, ...missing }))
  }
}

const warned = new Set<string>()
function warnMissing(table: string, keys: string[]) {
  const key = `${table}:${keys.join(',')}`
  if (warned.has(key)) return
  warned.add(key)
  console.warn(`${table}: DB에 아직 없는 칸 ${keys.join(' · ')} — 마이그레이션 전이라 빈 값으로 읽는다 (pnpm db:migrate)`)
}

// Postgres 42703 = 없는 칸
function isMissingColumn(e: unknown): boolean {
  for (let cur = e as { code?: string; cause?: unknown } | undefined, i = 0; cur && i < 3; cur = cur.cause as typeof cur, i++) if (cur.code === '42703') return true
  return false
}

// 유일 색인에 걸린 오류를 까닭 글로 (그 밖의 오류는 그대로).
// QUIET_ERROR_TABLES(자리 메모 · 책장)는 규칙의 까닭 글(EditError) 말고는 SQLSTATE 낱말만 — drizzle 오류 글에는 넣은 값(params)이 실려
// 응답(onError)으로 나가던 때부터 (security-cue-store.md C14)
async function friendly<T>(job: () => Promise<T>, table?: string): Promise<T> {
  let quiet: string | null = null
  try {
    return await job()
  } catch (e) {
    const known = uniqueViolation(e)
    if (known) throw known
    if (table === undefined || !QUIET_ERROR_TABLES.has(table) || e instanceof EditError) throw e
    quiet = sqlStateOf(e)
  }
  // catch 밖에서 — 원래 오류와 이어지지 않게. 25006 = 읽기 전용 트랜잭션 (개발 사이트 — onError의 403과 같은 뜻)
  throw new EditError(quiet === '25006' ? 403 : 500, `${table}: DB 오류 ${quiet}`)
}

// SQLSTATE(다섯 글자) · 연결 오류 이름만 꺼낸다. 그 밖의 글자는 버림 (received.ts receivedErrorCode와 같은 꼴)
const STATE_RE = /^(?:[0-9A-Z]{5}|[A-Z][A-Z0-9_]{2,39})$/
export function sqlStateOf(e: unknown): string {
  for (let cur = e as { code?: unknown; cause?: unknown } | undefined, i = 0; cur && typeof cur === 'object' && i < 5; i++) {
    if (typeof cur.code === 'string' && STATE_RE.test(cur.code)) return cur.code
    if (!cur.cause) break
    cur = cur.cause as typeof cur
  }
  return 'unknown'
}

// 새 줄에 꼭 있어야 하는데(기본값이 없는 not null) 오지 않은 칸. DB까지 가면 까닭 없는 500이 된다. 표의 규칙(TABLE_RULES)이 제 까닭으로 먼저 거절하고, 여기는 남은 것을 모든 표에서 한 번에 본다
function lackingFields(pages: PageSchema[], table: string, values: Record<string, unknown>): string[] {
  const columns = columnsOf(table)
  return [...writableFields(pages, table)].filter((k) => columns[k]?.notNull && !columns[k].hasDefault && values[k] === undefined)
}

// states를 주면 새 링크 · 키워드가 본문의 situationIds에 담긴 채 생긴다 (한 트랜잭션). 화면의 칸이 아니라 따로 받는다 — 고치기(updateRow)는 받지 않는다
export async function createRow(db: Exec, pages: PageSchema[], table: string, input: unknown, states?: SituationStates) {
  let into: string[] = []
  if (states && HOLDING_TABLES.has(table) && typeof input === 'object' && input !== null && 'situationIds' in input) {
    const { situationIds, ...rest } = input
    into = parseSituationIds(situationIds)
    input = rest
  }
  const picked = pick(pages, table, input)
  return friendly(() =>
    db.transaction(async (tx) => {
      const ruled = TABLE_RULES[table] ? await TABLE_RULES[table](tx, picked, null) : picked
      const lacking = lackingFields(pages, table, ruled)
      if (lacking.length) throw new EditError(400, `꼭 있어야 하는 칸이 없다: ${lacking.join(' · ')}`)
      const values = into.length ? { ...ruled, situationIds: into } : ruled
      const [row] = (await tx.insert(tableOf(table)).values(values).returning()) as Record<string, unknown>[]
      await tx.insert(editLogOf(table)).values({ table, rowId: Number(row.id), field: '(new)', before: null, after: values })
      if (states) mustBeOpen(into, states)
      return row
    }),
    table,
  )
}

export async function updateRow(db: Exec, pages: PageSchema[], table: string, id: number, input: unknown) {
  const picked = pick(pages, table, input)
  if (!Object.keys(picked).length) throw new EditError(400, '고칠 칸이 없다')
  const t = tableOf(table)
  const columns = columnsOf(table)
  return friendly(() =>
    db.transaction(async (tx) => {
      const [before] = (await tx.select().from(t).where(eq(columns.id, id))) as Record<string, unknown>[]
      if (!before) throw new EditError(404, `${table}에 ${id}번이 없다`)
      const values = TABLE_RULES[table] ? await TABLE_RULES[table](tx, picked, before) : picked
      const changed = Object.entries(values).filter(([k, v]) => JSON.stringify(before[k]) !== JSON.stringify(v))
      if (!changed.length) return { row: before, changed: 0 }
      const set = Object.fromEntries(changed)
      if (columns.updatedAt) set.updatedAt = new Date()
      const [row] = (await tx.update(t).set(set).where(eq(columns.id, id)).returning()) as Record<string, unknown>[]
      for (const [field, after] of changed)
        await tx.insert(editLogOf(table)).values({ table, rowId: id, field, before: before[field] ?? null, after: after ?? null })
      return { row, changed: changed.length }
    }),
    table,
  )
}

// 링크나 키워드를 하나라도 넣은 적이 있나 (휴지통에 있는 것도 센다) — 첫 화면의 안내는 없을 때만 (docs/plan/plan-first-run.md 4절)
export async function hasStarted(db: Exec): Promise<boolean> {
  for (const table of ['portal.links', 'portal.keywords']) if ((await db.select({ id: columnsOf(table).id }).from(tableOf(table)).limit(1)).length) return true
  return false
}

// ── 휴지통 (하나): 데이터는 각 표에 그대로, deleted_at만 적는다 ──
// 지울 수 있는 표 = deleted_at 칸이 있는 표 (설정처럼 줄 하나뿐인 표는 없음)
export const trashable = (table: string) => !!columnsOf(table).deletedAt

// app = 부른 휴지통의 앱 (plan-route-rule.md 5-6절). 주면 그 앱의 휴지통에 드는 표(TABLE_APPS가 그 앱이거나 '*')만 — 다른 앱의 줄이면 403
// 주지 않으면 앱을 따지지 않는다 (휴지통 밖에서 되살리는 길 — 설정 화면의 레이블처럼 공통 표만 쓴다)
async function setDeleted(db: Exec, table: string, id: number, deleted: boolean, app?: string) {
  const t = tableOf(table)
  const columns = columnsOf(table)
  if (!columns.deletedAt) throw new EditError(400, `${table}는 지울 수 없는 표`)
  if (app !== undefined) {
    if (!isTableApp(app)) throw new EditError(400, '모르는 앱')
    const own = appOfTable(table)
    if (!own || !inApp(own, app)) throw new EditError(403, `${table}의 줄은 ${app} 앱의 휴지통에 없다`)
  }
  return friendly(() => db.transaction(async (tx) => {
    const [before] = (await tx.select().from(t).where(eq(columns.id, id))) as Record<string, unknown>[]
    if (!before) throw new EditError(404, `${table}에 ${id}번이 없다`)
    const was = before.deletedAt ?? null
    if ((was !== null) === deleted) return { row: before, changed: 0 }
    const at = deleted ? new Date() : null
    const [row] = (await tx.update(t).set({ deletedAt: at }).where(eq(columns.id, id)).returning()) as Record<string, unknown>[]
    await tx.insert(editLogOf(table)).values({ table, rowId: id, field: deleted ? '(trash)' : '(restore)', before: was, after: at })
    return { row, changed: 1 }
  }), table)
}

export const trashRow = (db: Exec, table: string, id: number) => setDeleted(db, table, id, true)
export const restoreRow = (db: Exec, table: string, id: number, app?: string) => setDeleted(db, table, id, false, app)

// Postgres 42P01 = 없는 표 (drizzle이 cause로 감쌀 수 있다)
function isMissingTable(e: unknown): boolean {
  for (let cur = e as { code?: string; cause?: unknown } | undefined, i = 0; cur && i < 3; cur = cur.cause as typeof cur, i++) if (cur.code === '42P01') return true
  return false
}

// 모든 표(DATA_TABLES)의 지운 줄을 한 목록으로 (최근에 지운 것부터). 받은 것 · 서비스 표는 DATA_TABLES 밖이라 여기서 나오지 않는다
export async function listTrash(db: Exec) {
  const out: { table: string; row: Record<string, unknown> }[] = []
  for (const table of Object.keys(DATA_TABLES)) {
    const columns = columnsOf(table)
    if (!columns.deletedAt) continue
    let rows: Record<string, unknown>[]
    try {
      rows = await selectLive(db, table, isNotNull(columns.deletedAt), [desc(columns.deletedAt)])
    } catch (e) {
      // 표가 아직 없다 (코드가 마이그레이션보다 먼저 온 때): 그 표만 건너뛰고 휴지통은 계속 보인다
      if (isMissingTable(e)) continue
      throw e
    }
    for (const row of rows) out.push({ table, row })
  }
  return out.sort((a, b) => String(b.row.deletedAt).localeCompare(String(a.row.deletedAt)))
}

// form + single: 줄 하나뿐인 표(설정). 없으면 기본값으로 만든다
export async function singleRow(db: Exec, table: string) {
  const t = tableOf(table)
  const [row] = (await db.select().from(t).limit(1)) as Record<string, unknown>[]
  if (row) return row
  const [made] = (await db.insert(t).values({}).returning()) as Record<string, unknown>[]
  return made
}
