// 사용자가 만든 페르소나의 파일의 꼴과 검사 (이슈 #21, docs/plan/plan-persona-create.md 4절, docs/security/security-persona-create.md PC3 · PC4 · PC7). 의존 없는 순수 TS
// 파일 하나 = 페르소나 하나: 사용자 폴더의 personas/<id>.json (읽는 일은 packages/db/src/persona-file.ts). 앱 · 활동 · 화면은 파일에서 받지 않고 코드가 채운다
// 까닭 글에는 파일에 적힌 글을 싣지 않는다 — 칸의 자리와 쓸 수 있는 것까지만 (PC5)
// 사람 · 에이전트가 읽는 설명은 schemas/my-persona.schema.json
import { PERSONA_IDS } from './persona-schema.ts'
import { isMoment, situationTextProblem } from './situation-schema.ts'

// ── 물음 셋 (PC7) ── 셋째 "지금 있는 페르소나인가"는 파일을 읽어야 해서 packages/db/src/persona-file.ts isLivePersona
// 1. 앱에 든 페르소나인가
export const isAppPersona = (id: unknown): boolean => (PERSONA_IDS as readonly unknown[]).includes(id)
// 만든 페르소나의 id: p- + 무작위 8자. 상황(꼬리 6자)과 겹치지 않는다. 이름을 넣지 않는다 — id는 주소와 DB에 남는다
export const MY_PERSONA_ID = /^p-[a-z0-9]{8}$/
export const isMyPersonaId = (id: unknown): id is string => typeof id === 'string' && MY_PERSONA_ID.test(id)
// 2. 페르소나 id의 꼴인가. 저장된 값을 받아들일지는 이것으로 본다 — 파일을 못 읽는 때에도 답이 같다
export const isPersonaId = (id: unknown): id is string => isAppPersona(id) || isMyPersonaId(id)

// 자유 페이지의 id (이슈 #240): b- + 무작위 8자. **페르소나가 아니다** — 판의 이름일 뿐이라 메모의 주인 · 보이는 페르소나(lens) · 카드의 주인 자리에 넣지 않는다 (docs/security/security-free-pages.md FP6 · FP9)
export const FREE_PAGE_ID = /^b-[a-z0-9]{8}$/
export const isFreePageId = (id: unknown): id is string => typeof id === 'string' && FREE_PAGE_ID.test(id)

export const MY_PERSONA_KEYS = ['$schema', 'id', 'label', 'badge', 'color', 'deleted'] as const
// 색의 이름. CSS가 아는 색 이름은 넣지 않는다 — 이름이 그대로 style에 들어가도 아무 색이 되지 않게. 색 값은 화면의 코드가 정한다
export const MY_PERSONA_COLORS = ['slate', 'amber', 'emerald', 'iris', 'grape', 'lagoon', 'leaf', 'umber', 'rose'] as const
export type MyPersonaColor = (typeof MY_PERSONA_COLORS)[number]
export const MY_PERSONA_LIMITS = { files: 100, bytes: 16 * 1024 } as const

export type MyPersonaDef = {
  id: string
  label: string
  badge?: string
  color?: MyPersonaColor
  deleted?: string // 지운 때 (ISO, UTC). 없으면 지우지 않은 것
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// 글 하나의 까닭. id = 파일 이름의 것 (꼴을 이미 지난 것)
export function checkMyPersona(raw: unknown, id: string): string[] {
  if (!isObj(raw)) return ['{ }로 감싼 글이어야 한다']
  const bad: string[] = []
  const unknown = Object.keys(raw).filter((k) => !(MY_PERSONA_KEYS as readonly string[]).includes(k)).length
  if (unknown) bad.push(`모르는 칸 ${unknown}개 — 쓸 수 있는 것: ${MY_PERSONA_KEYS.join(' · ')}`)
  if (raw.$schema !== undefined && typeof raw.$schema !== 'string') bad.push('$schema는 글자여야 한다')
  if (!isMyPersonaId(raw.id)) bad.push('id: p- + 소문자나 숫자 여덟 자여야 한다')
  else if (raw.id !== id) bad.push('id가 파일 이름과 다르다')
  for (const key of ['label', 'badge'] as const) {
    if (key === 'badge' && raw.badge === undefined) continue
    const why = situationTextProblem(raw[key], key)
    if (why) bad.push(why)
  }
  if (raw.color !== undefined && !(MY_PERSONA_COLORS as readonly unknown[]).includes(raw.color)) bad.push(`color: 정해진 이름이 아니다 — 쓸 수 있는 것: ${MY_PERSONA_COLORS.join(' · ')}`)
  if (raw.deleted !== undefined && !isMoment(raw.deleted)) bad.push('deleted: UTC의 때여야 한다 (예: 2026-12-23T09:00:00Z)')
  return bad
}

// 검사를 지난 글 → 정의. 글은 NFC로 (풀어 쓴 한글도 같은 글)
export function toMyPersona(raw: Record<string, unknown>): MyPersonaDef {
  const def: MyPersonaDef = { id: raw.id as string, label: (raw.label as string).normalize('NFC') }
  if (raw.badge !== undefined) def.badge = (raw.badge as string).normalize('NFC')
  if (raw.color !== undefined) def.color = raw.color as MyPersonaColor
  if (raw.deleted !== undefined) def.deleted = raw.deleted as string
  return def
}
