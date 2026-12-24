// 읽기 거름 (docs/plan/plan-persona-home.md 단위 2 · plan-persona-home-next.md 새 4): GET /api/data/:table?filter=필드:거름&today=YYYY-MM-DD (label은 필드:label:이름 · keyword는 id:keyword:keyword:12 · situation은 situationIds:situation:<상황 id>)
// 받는 것은 그 표의 필드 이름과 HOME_FILTERS의 거름 이름뿐 — 목록 밖은 거절한다. 값(날짜)은 매개 변수로만 들어간다 (문자열을 SQL에 잇지 않음)
// 오늘은 화면이 준 이 PC의 지역 날짜. 여기서는 시계를 보지 않는다.
// 날짜 칸은 날짜 글자만으로 셈한다. 때 칸(시각까지 든 것)은 그 날의 첫 순간을 이 PC의 시간대로 구해 [첫 순간, 다음 날 첫 순간)으로 — API가 같은 PC에서 돈다
import { and, arrayContains, arrayOverlaps, eq, gte, isNull, lt, lte, not, or, sql, type SQL } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'
import { homeLensOf } from '../../../schemas/home-reads.ts'
import { CARD_LIMITS, HOME_FILTERS, type HomeFilter } from '../../../schemas/page-schema.ts'
import { isSituationId } from '../../../schemas/situation-schema.ts'
import { EditError } from './edit-error.ts'
import { keywordRefId } from './home-pure.ts'
import { keywordLinks } from './tables/portal/keyword-links.ts'
import { keywords } from './tables/portal/keywords.ts'
import { links } from './tables/portal/links.ts'

const FILTERS_MAX = CARD_LIMITS.filter
export const LABEL_FIELD = 'labelIds'
// 거름 situation을 쓰는 칸 — 링크 · 키워드에 같은 이름으로 있다
export const SITUATION_FIELD = 'situationIds'
// 거름 keyword(키워드 하나에 붙은 링크)를 쓰는 자리 하나
export const KEYWORD_TABLE = 'portal.links'
export const KEYWORD_FIELD = 'id'

// 'date:today' → { field: 'date', is: 'today' } · 'labelIds:label:가마' → { …, value: '가마' } (이름에는 : 도 들 수 있다)
export function parseFilters(raw: readonly string[]): HomeFilter[] {
  if (raw.length > FILTERS_MAX) throw new EditError(400, `거름은 ${FILTERS_MAX}개까지`)
  return raw.map((s) => {
    const m = /^([A-Za-z][A-Za-z0-9]*):([a-z]+)(?::([\s\S]*))?$/.exec(s)
    if (!m) throw new EditError(400, 'filter는 필드:거름')
    if (!(HOME_FILTERS as readonly string[]).includes(m[2])) throw new EditError(400, `없는 거름: ${m[2]} (있는 것: ${HOME_FILTERS.join(' · ')})`)
    const value = m[3]
    if (m[2] === 'keyword') {
      if (keywordRefId(value) === null) throw new EditError(400, '거름 keyword에는 키워드의 번호가 필요하다 (id:keyword:keyword:12)')
    } else if (m[2] === 'situation') {
      // 꼴만 본다. 상황이 있는지는 묻지 않는다 (없으면 0줄)
      if (value === undefined || !isSituationId(value)) throw new EditError(400, '거름 situation에는 상황의 id가 필요하다 (situationIds:situation:<상황 id>)')
    } else if (m[2] === 'label' ? !value?.trim() : value !== undefined) throw new EditError(400, m[2] === 'label' ? '거름 label에는 레이블 이름이 필요하다' : `거름 ${m[2]}에는 값을 적지 않는다`)
    return { field: m[1], is: m[2] as HomeFilter['is'], ...(value !== undefined && { value }) }
  })
}

// 있는 날짜인 YYYY-MM-DD만 (2026-02-30은 거절)
export function checkDay(day: string | undefined): string {
  const at = day !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null
  if (!at || Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day || day.startsWith('0000')) throw new EditError(400, 'today는 있는 날짜 YYYY-MM-DD')
  return day
}

// 그 날이 든 한 주 — 월요일부터 일요일까지 (주 식단 화면과 같은 주)
export function weekOf(day: string): { from: string; to: string } {
  const at = new Date(`${checkDay(day)}T00:00:00Z`)
  const monday = at.getTime() - ((at.getUTCDay() + 6) % 7) * 86_400_000
  const ymd = (t: number) => new Date(t).toISOString().slice(0, 10)
  return { from: ymd(monday), to: ymd(monday + 6 * 86_400_000) }
}

// 그 날(이 PC의 시간대)의 첫 순간. 서머타임으로 자정이 없는 날은 있는 첫 시각, 자정이 두 번인 날은 앞의 것
export function startOfDay(day: string, plus = 0): Date {
  const [y, m, d] = checkDay(day).split('-').map(Number)
  const at = new Date(2000, 0, 1)
  at.setFullYear(y, m - 1, d + plus)
  return at
}

// 홈 카드의 렌즈: 이 페르소나에 보이는 줄만. cue.ts의 lensShows(키워드) · linkShows(링크)를 SQL로 적은 것 — 같은 답인지 home-filter.test.ts가 두 함수와 견준다.
// 화면이 준 글을 믿지 않는다: 렌즈를 따르기로 한 페르소나(home-reads.ts HOME_LENS)와 그 두 표가 아니면 거절
export function lensWhere(table: string, lens: string | undefined): SQL[] {
  if (lens === undefined) return []
  const persona = homeLensOf(lens, table)
  if (persona === undefined) throw new EditError(400, 'lens: 홈 카드가 렌즈를 따르는 페르소나와 자료가 아니다')
  const blank = (col: PgColumn) => sql`coalesce(cardinality(${col}), 0) = 0`
  const shows = (col: PgColumn) => sql`(${blank(col)} or ${arrayContains(col, [persona])})`
  if (table === 'portal.keywords') return [shows(keywords.lens)]
  // 제 lens가 있으면 그것만. 비면: 아무 키워드에도 안 붙었거나, 붙은 키워드 가운데 휴지통이 아니고 보이는 것이 있을 때
  const on = sql`select 1 from ${keywordLinks} where ${keywordLinks.linkId} = ${links.id}`
  const seen = sql`select 1 from ${keywordLinks} join ${keywords} on ${keywords.id} = ${keywordLinks.keywordId} where ${keywordLinks.linkId} = ${links.id} and ${keywords.deletedAt} is null and ${shows(keywords.lens)}`
  return [sql`(${arrayContains(links.lens, [persona])} or (${blank(links.lens)} and (not exists (${on}) or exists (${seen}))))`]
}

// 거름 → 조건 (모두 맞는 줄만). labels = 레이블 이름 → id, 살아 있는 레이블의 id (data.ts가 미리 읽어 둔 것). 필드는 그 표의 것, 종류는 거름과 맞아야 한다 (schema:check와 같은 규칙)
export type LabelLook = { find: (name: string) => number; alive: readonly number[] }
export function filterWhere(columns: Record<string, PgColumn>, filters: HomeFilter[], today?: string, labels?: LabelLook): SQL[] {
  return filters.map(({ field, is, value }) => {
    if (!Object.hasOwn(columns, field)) throw new EditError(400, `없는 필드: ${field}`)
    const col = columns[field]
    // 붙임 가운데 사이트 내비게이션(nav)은 뺀다 — 기본 키워드 카드의 "링크 n"도 뺀다. 다만 두 수가 늘 같지는 않다: 거기는 잇는 줄을 세고(같은 링크가 두 역할로 붙으면 둘) 여기는 링크를 한 번만 센다.
    // 뗀 붙임은 잇는 줄이 없다
    if (is === 'keyword') {
      const id = keywordRefId(value)
      if (col !== links.id || id === null) throw new EditError(400, `거름 keyword는 ${KEYWORD_TABLE}의 ${KEYWORD_FIELD} 필드에서만: ${field}`)
      return sql`exists (select 1 from ${keywordLinks} where ${keywordLinks.linkId} = ${col} and ${keywordLinks.keywordId} = ${id} and ${keywordLinks.role} <> 'nav')`
    }
    if (is === 'situation') {
      if ((col !== links.situationIds && col !== keywords.situationIds) || value === undefined || !isSituationId(value)) throw new EditError(400, `거름 situation은 링크 · 키워드의 situationIds 필드에서만: ${field}`)
      return arrayContains(col, [value])
    }
    if (is === 'label') {
      if (field !== LABEL_FIELD || !labels) throw new EditError(400, `거름 label은 ${LABEL_FIELD} 필드에서만: ${field}`)
      return arrayContains(col, [labels.find(value!)])
    }
    // 레이블의 "빔" = 살아 있는 레이블이 하나도 없음 — 화면의 "레이블 없음"과 같은 뜻 (entities/label matchLabels, 휴지통 레이블은 셈에서 뺀다)
    if (is === 'empty' && field === LABEL_FIELD) {
      if (!labels) throw new EditError(400, `거름 empty에 레이블 목록이 필요하다: ${field}`)
      return labels.alive.length ? or(isNull(col), not(arrayOverlaps(col, [...labels.alive])))! : sql`true`
    }
    if (is === 'empty' && col.dataType === 'array') return or(isNull(col), sql`cardinality(${col}) = 0`)!
    if (is === 'empty') return col.columnType === 'PgText' ? or(isNull(col), eq(col, ''))! : isNull(col)
    if (is === 'yes') {
      if (col.dataType !== 'boolean') throw new EditError(400, `거름 yes는 참 · 거짓 필드에서만: ${field}`)
      return eq(col, true)
    }
    if (col.columnType !== 'PgDateString' && col.columnType !== 'PgTimestamp') throw new EditError(400, `거름 ${is}는 날짜 · 때 필드에서만: ${field}`)
    const day = checkDay(today)
    if (col.columnType === 'PgTimestamp') {
      const first = is === 'today' ? day : weekOf(day).from
      return and(gte(col, startOfDay(first)), lt(col, startOfDay(first, is === 'today' ? 1 : 7)))!
    }
    if (is === 'today') return eq(col, day)
    const { from, to } = weekOf(day)
    return and(gte(col, from), lte(col, to))!
  })
}
