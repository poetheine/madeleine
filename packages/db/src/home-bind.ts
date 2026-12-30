// 홈 섹션(카드)이 잇는 것 검사: 자료 · 칸 · 누르면 갈 화면 · 맡는 영역 (docs/plan/plan-persona-home.md 13-3절 · plan-persona-home-next.md 새 4 ~ 새 6).
// 저장소의 home.json(schema:check)과 내 카드 파일(home-file.ts)이 같은 함수를 지난다. 모양은 schemas/page-schema.ts checkHomeSection이 먼저 본다.
// 여기는 까닭을 말할 뿐이고, 읽지 못하게 막는 것은 읽는 길이다 — DATA_TABLES에 없는 표는 /api/data가 주지 않는다. DB에 붙지 않는다 (Drizzle 표 정의만 본다)
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getTableColumns } from 'drizzle-orm'
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core'
import { FILE_CARDS_PERSONA, isFileCard } from '../../../schemas/home-cards.ts'
import { CODE_SCREENS, HOME_READS, homePages, homeReadOf, LENS_TABLES, SITUATION_GOES, situationGoes } from '../../../schemas/home-reads.ts'
import { CARD_TEXT_MAX, type HomeSection, type PageSchema } from '../../../schemas/page-schema.ts'
import { MY_PERSONA_SHELL } from '../../../schemas/my-persona-home.ts'
import { isMyPersonaId } from '../../../schemas/my-persona-schema.ts'
import { looksLikeSituation } from '../../../schemas/situation-schema.ts'
import { PERSONA_IDS } from '../../../schemas/persona-schema.ts'
import { hint, quote } from '../../../schemas/unknown-keys.ts'
import { SCHEMAS_ROOT } from './data.ts'
import { linkIdOf, pageIdOf, textProblem } from './home-pure.ts'
import { KEYWORD_FIELD, KEYWORD_TABLE, LABEL_FIELD, SITUATION_FIELD } from './row-filter.ts'
import { DATA_TABLES, type DataTableName } from './tables/index.ts'

// 닫힌 자료 (새 6): "없는 표"라고 하면 에이전트가 표를 만들려고 헤맨다. 까닭 글에만 쓴다
export const CLOSED_TABLES = ['portal.received', 'portal.proposals', 'portal.local_services', 'portal.local_builtin_overrides'] as const

const tableNamed = (name: string) => (Object.hasOwn(DATA_TABLES, name) ? (DATA_TABLES[name as DataTableName] as unknown as PgTable) : null)
const columnsNamed = (name: string) => {
  const t = tableNamed(name)
  return t && (getTableColumns(t) as Record<string, PgColumn>)
}

type PersonaSpec = { activities?: readonly { path: string; area?: string }[]; side?: { items?: readonly { path: string }[] } }
export type BindContext = {
  persona: string
  pages: PageSchema[] // 이 페르소나의 표에 묶인 화면 + 빌린 공통 화면 (home-reads.ts HOME_BORROWS)
  spec: PersonaSpec | null // 데이터로 된 페르소나 정의 (schemas/personas/<id>.json)
  code: boolean // 정의가 코드에 있는 페르소나 (<id>.messages.json만)
  situation: boolean // 상황의 홈 — persona가 상황 id다
  home: boolean // 그 페르소나의 홈인가. 자유 페이지는 persona가 주인이어도 거짓 (docs/security/security-free-pages.md FP7)
  all: PageSchema[] // 모든 페르소나의 화면 — 상황의 카드가 of로 끌어올 때만 본다
  draws: readonly string[] | null // 상황이 끌어오는 페르소나. null = 모른다 (상황 파일을 읽지 않은 schema:check — 견주지 않는다)
}

// board = 카드가 놓인 판의 id. 안 주면 홈이 아닌 것으로 본다 — 문맥 없는 부름에 홈에서만 되는 카드가 열리지 않게
export function bindContext(persona: string, pages: PageSchema[], draws: readonly string[] | null = [], board?: string): BindContext {
  const home = board === `${persona}.home`
  if (looksLikeSituation(persona)) return { home, persona, spec: null, pages: homePages(persona, pages), code: false, situation: true, all: pages, draws }
  // 사용자가 만든 페르소나: 파일을 찾지 않는다 — 껍데기는 어느 것이나 같다. 그 페르소나가 있는지는 여기서 모른다
  if (isMyPersonaId(persona)) return { home, persona, spec: MY_PERSONA_SHELL, pages: homePages(persona, pages), code: false, situation: false, all: pages, draws: [] }
  let spec: PersonaSpec | null = null
  try {
    spec = JSON.parse(readFileSync(join(SCHEMAS_ROOT, 'personas', `${persona}.json`), 'utf8'))
  } catch {
    // 없거나 틀림 — 껍데기 스키마 검사가 따로 말한다
  }
  return { home, persona, spec, pages: homePages(persona, pages), code: !spec && existsSync(join(SCHEMAS_ROOT, 'personas', `${persona}.messages.json`)), situation: false, all: pages, draws: [] }
}

// 상황의 카드가 of로 가리킨 페르소나의 문맥 — 그 페르소나의 홈과 같은 검사를 지나게. 없는 페르소나면 null
export const isPersona = (v: unknown): v is string => typeof v === 'string' && (PERSONA_IDS as readonly string[]).includes(v)
export const drawnContext = (ctx: BindContext, of: unknown): BindContext | null => (ctx.situation && isPersona(of) ? bindContext(of, ctx.all) : null)

// 이 페르소나가 이을 수 있는 자료 = 그 자료를 그리는 화면이 있는 것 (새 4)
export const tablesOf = (ctx: BindContext): string[] => [
  ...new Set([...Object.entries(HOME_READS).flatMap(([t, r]) => (r.persona === ctx.persona ? [t] : [])), ...ctx.pages.map((p) => p.source.table)]),
]

// 카드에 쓸 수 있는 칸 = 그 화면의 칸 + 글이 아닌 칸(때 · 수). 화면에 없는 글 칸은 뺀다 — 갈무리 보기가 무엇을 가릴지 화면의 칸에서 안다
export function fieldsOf(ctx: BindContext, table: string): string[] {
  const own = homeReadOf(table)
  if (own) return [...own.fields]
  const onScreen = new Set(ctx.pages.filter((p) => p.source.table === table).flatMap((p) => p.cells.map((c) => c.key)))
  return Object.entries(columnsNamed(table) ?? {})
    .filter(([k, c]) => onScreen.has(k) || (k !== 'deletedAt' && c.dataType !== 'string' && c.dataType !== 'array'))
    .map(([k]) => k)
}

// 이 페르소나의 화면 이름. 바로가기는 여기에 글자 그대로 있는 것만 연다 (HC26 — 앞부분만 맞춰 보지 않는다)
const pathsOf = ({ spec, pages }: BindContext) => [...new Set([...(spec?.activities ?? []).map((a) => a.path), ...(spec?.side?.items ?? []).map((i) => i.path), ...pages.map((p) => p.route)])]
export const shortcutScreens = (ctx: BindContext): string[] => (ctx.situation ? [...SITUATION_GOES] : ctx.code ? [...(CODE_SCREENS[ctx.persona] ?? [])] : pathsOf(ctx).filter(Boolean))

// 누르면 갈 화면을 안 적었을 때: 그 자료를 그리는 첫 화면
export const screenOf = (ctx: BindContext, table: string): string | undefined => homeReadOf(table)?.pages[0] ?? ctx.pages.find((p) => p.source.table === table)?.route

export { linkIdOf, textProblem }

// s는 모양 검사를 지난 것. 돌려주는 것 = 까닭 글의 목록 (자리: 무엇이 틀렸나 — 쓸 수 있는 것)
export function bindProblems(s: HomeSection, ctx: BindContext): string[] {
  const { of } = s.source
  if (of === undefined) return ownProblems(s, ctx)
  // 그 페르소나의 검사에 넘기기 전에 거른다 (docs/security/security-situations.md SI17). 순서를 바꾸면 이슈 · 서비스 · 링크가 of로 열린다
  if (!ctx.situation) return ['source.of: 상황의 홈에서만 쓴다 — 페르소나의 홈은 제 자료를 읽는다']
  if (s.source.kind !== 'table') return ['source.of: 표를 읽는 카드(kind "table")에만 쓴다']
  if (LENS_TABLES.includes(s.source.table ?? '')) return ['source.of: 링크와 키워드에는 쓰지 않는다 — of 없이 적으면 이 상황의 것이 보인다']
  const drawn = drawnContext(ctx, of)
  if (!drawn) return [`source.of: ${quote(of)}은 없는 페르소나 — ${hint(of, PERSONA_IDS)}`]
  if (ctx.draws && !ctx.draws.includes(of)) return ['source.of: 이 상황이 끌어오지 않는 페르소나의 자료다']
  return ownProblems(s, drawn)
}

function ownProblems(s: HomeSection, ctx: BindContext): string[] {
  const errors: string[] = []
  const bad = (at: string, why: string) => errors.push(`${at}: ${why}`)
  const { spec, code, persona, pages, situation } = ctx
  const whose = situation ? '상황' : `${persona} 페르소나`
  const text = (at: string, v: string | undefined, max: number, multiline = false) => {
    const why = v === undefined ? null : textProblem(v, max, multiline)
    if (why) bad(at, why)
  }
  text('title', s.title, CARD_TEXT_MAX.title)
  text('empty', s.empty, CARD_TEXT_MAX.empty)
  text('note', s.note, CARD_TEXT_MAX.note, true)
  text('source.ref', s.source.ref, CARD_TEXT_MAX.ref)
  if (s.icon && 'text' in s.icon) text('icon.text', s.icon.text, CARD_TEXT_MAX.icon)
  s.source.row?.counts?.forEach((c, i) => text(`source.row.counts[${i}].label`, c.label, CARD_TEXT_MAX.countLabel))
  const paths = pathsOf(ctx)
  const areas = [...new Set((spec?.activities ?? []).flatMap((a) => (a.area ? [a.area] : [])))]
  if (spec && s.activity !== undefined && !paths.includes(s.activity)) bad('activity', `${quote(s.activity)}은 ${persona} 페르소나의 화면이 아니다 — ${hint(s.activity, paths.filter(Boolean))}`)
  if (spec && s.area !== undefined && !areas.includes(s.area)) bad('area', `${quote(s.area)}은 ${persona} 페르소나 활동의 영역이 아니다 — ${hint(s.area, areas)}`)
  // 정의를 찾지 못했으면 화면도 영역도 모른다 → 가리키는 카드를 받지 않는다 (docs/security/security-persona-create.md PC11)
  if (!spec && !code && !situation) for (const k of ['activity', 'area'] as const) if (s[k] !== undefined) bad(k, `${persona} 페르소나의 정의가 없어 확인할 수 없다`)
  const screensOfCode = CODE_SCREENS[persona] ?? []
  if (code && s.activity !== undefined && !screensOfCode.some((p) => s.activity === p || s.activity!.startsWith(`${p}/`))) bad('activity', `${quote(s.activity)}은 ${persona} 페르소나의 화면이 아니다 — ${hint(s.activity, screensOfCode)}`)

  if (situation && s.activity !== undefined && !situationGoes(s.activity)) bad('activity', `${quote(s.activity)}은 상황의 화면이 아니다 — ${hint(s.activity, SITUATION_GOES)}`)

  const { kind, table = '', order = [], filter = [], row, show } = s.source
  const closed = (at: string, name: string) => {
    if (!(CLOSED_TABLES as readonly string[]).includes(name)) return false
    bad(at, `${quote(name)}은 닫힌 자료라 카드로 잇지 않는다`)
    return true
  }
  if (closed('source.table', table)) return errors
  if (kind !== 'table') {
    const reads = isFileCard(s.source)
    if (reads && !(ctx.home && persona === FILE_CARDS_PERSONA)) bad('source.table', `${quote(table)}은 ${FILE_CARDS_PERSONA} 페르소나의 홈에서만 쓴다`)
    // 안내 카드는 줄을 읽지 않는다. 다만 spec은 명세에 적힌, 아직 없는 표의 이름 · 차례 · 거름을 적어 둘 수 있다 (부모 홈의 아이 일정)
    const planned = kind === 'spec' && table !== '' && !tableNamed(table) && !homeReadOf(table)
    const extra = (['table', 'order', 'filter', 'row', 'show'] as const).filter((k) => s.source[k] !== undefined && (k === 'row' || k === 'show' || !planned) && !(reads && k === 'table'))
    // 자유 페이지는 페르소나마다 있다. 상황에는 없다 (FP20)
    if (kind === 'shortcut' && linkIdOf(s.source.to) === null && (situation || pageIdOf(s.source.to) === null)) {
      const screens = shortcutScreens(ctx)
      if (!screens.includes(s.source.to ?? '')) bad('source.to', `${quote(s.source.to)}은 갈 수 있는 곳이 아니다 — 저장된 링크의 번호("link:40")나 화면 이름. ${hint(s.source.to, screens)}`)
    }
    if (extra.length) bad('source', `kind가 "${kind}"이면 쓰지 않는 칸: ${extra.join(' · ')} — kind를 \`table\`로 쓰려 했나?`)
    return errors
  }
  const tables = tablesOf(ctx)
  if (!tables.includes(table)) {
    bad('source.table', `${quote(table)}은 ${whose}${situation ? '이' : '가'} 이을 수 있는 자료가 아니다 (그리는 화면이 없다) — ${hint(table, tables)}`)
    return errors
  }
  const own = homeReadOf(table)
  const cols = columnsNamed(table)
  const fields = fieldsOf(ctx, table)
  const field = (at: string, k: string) => {
    if (fields.includes(k)) return cols?.[k]
    bad(at, `${quote(k)}은 ${cols && Object.hasOwn(cols, k) ? `${table}에 있지만 카드에 쓰지 않는 칸` : `${table}에 없는 칸`} — ${hint(k, fields)}`)
  }

  if (!row && show !== 'count') bad('source', '무엇을 보일지가 없다 — 줄이면 "row": { "text": …, "meta": […] }, 수 하나면 "show": "count"')
  if (row) {
    field('source.row.text', row.text)
    if (row.label !== undefined) field('source.row.label', row.label)
    row.meta?.forEach((k, i) => field(`source.row.meta[${i}]`, k))
  }
  const screens = own ? own.pages : pages.filter((p) => p.source.table === table).map((p) => p.route)
  if (s.activity === undefined || !screens.includes(s.activity)) bad('activity', `${quote(s.activity)}은 ${table}을 그리는 화면이 아니다 — ${hint(s.activity, screens)}`)
  if (own) {
    for (const [k, v] of [['order', s.source.order], ['filter', s.source.filter], ['row.counts', row?.counts]] as const)
      if (v) bad(`source.${k}`, `${table}에는 쓸 수 없다 — 차례 · 거름이 읽는 길에 정해져 있다`)
    return errors
  }

  order.forEach((k, i) => field(`source.order[${i}]`, k.replace(/^-/, '')))
  filter.forEach((f, i) => {
    const at = `source.filter[${i}]`
    if (f.is === 'situation' && situation) return f.field === SITUATION_FIELD ? undefined : bad(at, `"situation"은 ${SITUATION_FIELD} 칸에서만 — { "field": "${SITUATION_FIELD}", "is": "situation" }`)
    if (f.is === 'situation') return bad(at, '"situation"은 상황의 홈에서만 쓴다 — 페르소나의 홈에는 어느 상황인지가 없다')
    if (f.is === 'keyword' && (table !== KEYWORD_TABLE || f.field !== KEYWORD_FIELD || !tables.includes('portal.keywords'))) return bad(at, `"keyword"는 ${KEYWORD_TABLE}의 ${KEYWORD_FIELD} 칸에서만 — { "field": "${KEYWORD_FIELD}", "is": "keyword", "value": "keyword:12" }`)
    const col = field(`${at}.field`, f.field)
    if (!col) return
    const those = (test: (c: PgColumn) => boolean) => fields.filter((k) => test(cols![k])).join(' · ') || '이 자료에는 없다'
    const day = (c: PgColumn) => c.columnType === 'PgDateString' || c.columnType === 'PgTimestamp'
    const yesNo = (c: PgColumn) => c.dataType === 'boolean'
    if ((f.is === 'today' || f.is === 'week') && !day(col)) bad(at, `${quote(f.is)}은 날짜 · 때 칸에서만 — 쓸 수 있는 칸: ${those(day)}`)
    if (f.is === 'yes' && !yesNo(col)) bad(at, `"yes"는 참 · 거짓 칸에서만 — 쓸 수 있는 칸: ${those(yesNo)}`)
    if (f.is === 'label' && f.field !== LABEL_FIELD) bad(at, `"label"은 ${LABEL_FIELD} 칸에서만${fields.includes(LABEL_FIELD) ? '' : ' — 이 자료에는 레이블이 없다'}`)
  })
  row?.counts?.forEach((c, i) => {
    const at = `source.row.counts[${i}]`
    if (closed(`${at}.table`, c.table)) return
    // 세는 자료도 화면이 있는 것만. 화면이 없으면 이 자료의 줄을 가리키는 잇는 표(portal.keyword_links)만 — 다른 페르소나의 자료를 세지 못하게
    const counted = tableNamed(c.table)
    const joins = counted && getTableConfig(counted).foreignKeys.some((k) => k.reference().foreignTable === tableNamed(table))
    if (!counted || (!tables.includes(c.table) && !joins)) return bad(`${at}.table`, `${quote(c.table)}은 ${whose}${situation ? '이' : '가'} 셀 수 있는 자료가 아니다 — ${hint(c.table, tables)}`)
    const keys = Object.keys(columnsNamed(c.table)!)
    const has = (where: string, k: string) => keys.includes(k) || bad(`${at}.${where}`, `${quote(k)}은 ${c.table}에 없는 칸 — ${hint(k, keys)}`)
    has('by', c.by)
    if (c.except) has('except.field', c.except.field)
    if (c.alive) {
      has('alive.field', c.alive.field)
      if (!closed(`${at}.alive.table`, c.alive.table) && !tables.includes(c.alive.table)) bad(`${at}.alive.table`, `${quote(c.alive.table)}은 이을 수 있는 자료가 아니다 — ${hint(c.alive.table, tables)}`)
    }
  })
  return errors
}
