// 상황 정의의 꼴과 검사 (docs/plan/plan-route-rule.md 5-7절 · 정할 것 4 · 5, 이슈 #96 걸음 5). 의존 없는 순수 TS
// 상황 = 사용자가 만드는 Lens. 페르소나와 Lens 이름 공간 하나를 나눠 쓴다. 무엇이 담겼는지는 DB에 있고 이 파일은 모른다 (docs/spec/spec-situations.md 1절)
// draws = 이 상황의 홈 카드가 읽어도 되는 페르소나의 목록 (같은 문서 3절)
// 파일 하나 = 상황 하나: 사용자 폴더의 situations/<id>.json (읽는 일은 packages/db/src/situation-file.ts).
// GET /api/situations와 pnpm schema:check가 읽는다. 화면은 그 답으로 안다 (apps/core/src/entities/situation)
// 사람 · 에이전트가 읽는 설명은 schemas/situation.schema.json
import { LENS_ID, PERSONA_IDS } from './persona-schema.ts'
import { hint, quote, tooMany, unknownKeys } from './unknown-keys.ts'

export const SITUATION_KIND = 'situation'
// 상황이 서는 앱의 기본 (plan-route-rule.md 10절) — 여러 앱의 페르소나를 끌어오는 허브
export const SITUATION_APP = 'cns'

// 상황 id: s- + 무작위 6자로 짓는다 (s-7f3k2a). 만들 때 한 번 정하고 이름을 바꿔도 그대로.
// 읽히는 앞부분을 손으로 지은 것(launch-7f3k2a)도 받지만 권하지 않는다 — 앞부분이 DB와 주소에 남는다 (docs/security/security-situations.md SI5)
// 앞부분은 소문자 · 숫자 · 붙임표로 시작과 끝이 붙임표가 아니다. 전체는 Lens id의 글자(LENS_ID, 40자까지) 안이어야 한다
export const SITUATION_TAIL = 6
export const SITUATION_ID = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?-[a-z0-9]{6}$/
export const isSituationId = (id: string) => LENS_ID.test(id) && SITUATION_ID.test(id)
// 페르소나의 id 가운데 같은 꼴이 있다 (student-middle) — 글만 보고 상황인지 가를 때는 이것으로
export const looksLikeSituation = (id: string) => isSituationId(id) && !(PERSONA_IDS as readonly string[]).includes(id)

export const SITUATION_KEYS = ['$schema', 'id', 'kind', 'label', 'badge', 'app', 'draws', 'away', 'deleted', 'note'] as const
// 글의 한도 (글자 = 코드 포인트, badge만 보이는 글자 하나하나)
export const SITUATION_TEXT_MAX = { label: 40, badge: 2, note: 200 } as const
// draws = 끌어올 페르소나의 수 · files = 한 폴더에서 읽는 파일 · bytes = 파일 하나 · items = 한 번에 담고 빼는 것 · perRow = 링크 · 키워드 하나가 담기는 상황
export const SITUATION_LIMITS = { draws: 20, files: 100, bytes: 16 * 1024, items: 200, perRow: 20 } as const

export type SituationDef = {
  id: string
  kind: typeof SITUATION_KIND
  label: string
  badge?: string
  app: string // 적지 않으면 SITUATION_APP
  draws: string[] // 홈 카드가 읽어도 되는 페르소나 id — 하나 이상, 상황은 가리키지 않는다
  away?: string // 치워 둔 날 YYYY-MM-DD. 없으면 쓰는 중
  deleted?: string // 지운 때 (ISO, UTC). 치워 둔 것만 지울 수 있다
  note?: string
}

// Lens 이름 공간에서 이미 쓰인 것 — 부르는 쪽이 준다 (화면의 조립은 실린 선언에서, 파일 읽기는 부르는 쪽이 넘긴 목록에서)
//   apps = 앱 id · personas = 페르소나 id · taken = 앱의 Lens 없는 자리 이름(memo · overlay · dev …)
//   made = 사용자가 만든 페르소나의 꼴인가 — 있는지는 보지 않는다. 지웠거나 못 읽은 페르소나를 적은 상황도 그대로 열린다 (docs/security/security-persona-create.md PC17)
export type LensSpace = { apps: readonly string[]; personas: readonly string[]; taken?: readonly string[]; made?: (id: string) => boolean }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const HIDDEN = /[\p{C}\u115f\u1160\u3164\uffa0]/u // 보이지 않는 글자 · 제어 글자 · 방향 바꿈
const graphemesOf = (s: string) => [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment)
const graphemes = (s: string) => graphemesOf(s).length

// 있는 날짜 · 있는 때인가 (2026-02-30은 아니다)
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).getTime() > 0 && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v)
export const isMoment = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{3})?Z$/.test(v) && isDay(v.slice(0, 10))

// 이름 · 배지 · 설명 하나. 까닭에 그 글을 싣지 않는다
export function situationTextProblem(v: unknown, key: keyof typeof SITUATION_TEXT_MAX): string | null {
  if (typeof v !== 'string') return `${key}는 글자여야 한다`
  if (!v.trim()) return `${key}가 비었다`
  if (HIDDEN.test(v)) return `${key}에 받지 않는 글자(보이지 않는 글자 · 제어 글자)가 있다`
  const n = key === 'badge' ? graphemes(v) : [...v].length
  const max = SITUATION_TEXT_MAX[key]
  return n > max ? `${key}는 ${max}자까지 (${n}자)` : null
}

// id만: 글자 · 꼴 · 이름 공간. 까닭 글은 "id: …" 꼴
export function situationIdProblems(id: unknown, space: LensSpace): string[] {
  if (typeof id !== 'string') return ['id가 글자가 아니다']
  if (!LENS_ID.test(id)) return [`id ${quote(id)}가 Lens id의 글자 밖이다 (소문자 · 숫자 · 붙임표, 첫 글자는 소문자나 숫자, 40자까지)`]
  if (!SITUATION_ID.test(id)) return [`id ${quote(id)}가 상황 id의 꼴 밖이다 — 읽히는 앞부분 + 붙임표 + 꼬리 ${SITUATION_TAIL}자 (예: s-7f3k2a)`]
  if (space.personas.includes(id)) return [`id ${quote(id)}가 페르소나 id와 같다 — 페르소나와 상황은 Lens 이름 공간 하나`]
  if (space.apps.includes(id) || space.taken?.includes(id)) return [`id ${quote(id)}는 주소에서 이미 쓰는 이름이다`]
  return []
}

// 정의 하나. where = 까닭 글의 앞 (파일 이름 등). situations = 같은 자리의 상황 id (draws가 상황을 가리키는지 보려고)
export function checkSituation(raw: unknown, where: string, space: LensSpace, situations: readonly string[] = []): string[] {
  if (!isObj(raw)) return [`${where}: { }로 감싼 글이어야 한다`]
  const bad: string[] = [...unknownKeys(where, raw, SITUATION_KEYS)]
  const at = (m: string) => bad.push(`${where}: ${m}`)
  situationIdProblems(raw.id, space).forEach(at)
  if (raw.kind !== SITUATION_KIND) at(`kind: ${quote(raw.kind)} — "${SITUATION_KIND}"여야 한다`)
  for (const key of ['label', 'badge', 'note'] as const) {
    if (key !== 'label' && raw[key] === undefined) continue
    const why = situationTextProblem(raw[key], key)
    if (why) at(why)
  }
  if (raw.app !== undefined && (typeof raw.app !== 'string' || !space.apps.includes(raw.app))) at(`app: ${quote(raw.app)}는 앱 목록에 없다 — ${hint(raw.app, space.apps)}`)
  if (raw.away !== undefined && !isDay(raw.away)) at('away: 있는 날짜 YYYY-MM-DD여야 한다')
  if (raw.deleted !== undefined && !isMoment(raw.deleted)) at('deleted: UTC의 때여야 한다 (예: 2026-12-23T09:00:00Z)')
  if (raw.deleted !== undefined && raw.away === undefined) at('deleted가 있는데 away가 없다 — 치워 둔 것만 지울 수 있다')
  const draws = raw.draws
  if (!Array.isArray(draws)) at('draws: 페르소나 id의 목록이어야 한다 (하나 이상)')
  else if (draws.length === 0) at('draws가 비었다 — 페르소나를 하나 이상 적는다')
  else {
    const many = tooMany(draws.length, SITUATION_LIMITS.draws)
    if (many) at(`draws: ${many}`)
    const seen = new Set<unknown>()
    draws.slice(0, SITUATION_LIMITS.draws).forEach((d, i) => {
      if (seen.has(d)) return void at(`draws[${i}]: ${quote(d)}가 두 번`)
      seen.add(d)
      if (typeof d !== 'string') at(`draws[${i}]: 페르소나 id(글자)여야 한다`)
      else if (d === raw.id || situations.includes(d) || (!space.personas.includes(d) && isSituationId(d))) at(`draws[${i}]: ${quote(d)}는 상황이다 — 상황은 페르소나만 끌어온다`)
      else if (!space.personas.includes(d) && !space.made?.(d)) at(`draws[${i}]: ${quote(d)}는 없는 페르소나 — ${hint(d, space.personas)}`)
    })
  }
  return bad
}

// 여럿: 하나씩 본 뒤 상황끼리 id가 겹치는지
export function checkSituations(items: readonly { where: string; raw: unknown }[], space: LensSpace): string[] {
  const ids = items.map((x) => (isObj(x.raw) && typeof x.raw.id === 'string' ? x.raw.id : undefined))
  const own = ids.filter((id): id is string => id !== undefined)
  const problems = items.flatMap((x) => checkSituation(x.raw, x.where, space, own))
  for (const id of new Set(own.filter((x, i) => own.indexOf(x) !== i))) problems.push(`상황 id ${quote(id)}가 둘이다 — Lens는 이름 공간 하나`)
  return problems
}

// 검사를 지난 글 → 정의. 적지 않은 app을 채우고 글은 NFC로 (풀어 쓴 한글도 같은 글)
export function toSituation(raw: Record<string, unknown>): SituationDef {
  const nfc = (v: unknown) => (typeof v === 'string' ? v.normalize('NFC') : undefined)
  const def: SituationDef = { id: raw.id as string, kind: SITUATION_KIND, label: nfc(raw.label)!, app: typeof raw.app === 'string' ? raw.app : SITUATION_APP, draws: [...(raw.draws as string[])] }
  if (raw.badge !== undefined) def.badge = nfc(raw.badge)
  if (raw.away !== undefined) def.away = raw.away as string
  if (raw.deleted !== undefined) def.deleted = raw.deleted as string
  if (raw.note !== undefined) def.note = nfc(raw.note)
  return def
}

// 보일 배지: 적지 않았으면 이름의 첫 글자. 파일에는 채워 넣지 않는다
export const situationBadge = ({ badge, label }: Pick<SituationDef, 'badge' | 'label'>): string => badge ?? graphemesOf(label.trim())[0]
