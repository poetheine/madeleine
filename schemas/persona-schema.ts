// 껍데기 스키마(schemas/personas/*.json)의 모양과 검사 (docs/design/design-persona-switch.md 9절).
// 화면(apps/core)과 schema:check가 같이 쓴다. 의존 없는 순수 TS
//
// 파일 두 가지:
//  - <id>.json           — 데이터로만 된 페르소나 정의 (지금 부모). 메시지도 그 안의 messages
//  - <id>.messages.json  — 정의는 코드에 있는 페르소나(작가 · 트레이더)의 메시지 줄만

// 메시지 줄이 그릴 수 있는 아이콘 이름 (widgets/message-roll이 이 목록을 다 그린다 — 타입으로 묶여 있음)
export const MESSAGE_ICONS = ['info-circle', 'book', 'check', 'flag', 'heart', 'hourglass', 'lightbulb', 'lock', 'refresh', 'shield', 'sparkles', 'trash'] as const
export type MessageIcon = (typeof MESSAGE_ICONS)[number]

// needs = 이것이 있는 판에서만 보인다 (areas = 설정의 맡는 영역 — app/personas/only-working.ts)
export type PersonaMessage = { text: string; source?: string; icon?: MessageIcon; needs?: 'areas' }
export type MessagesFile = { persona: string; note?: string; messages: PersonaMessage[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function checkMessages(raw: unknown, where: string): string[] {
  const errors: string[] = []
  if (!Array.isArray(raw)) return [`${where}: messages가 목록이 아니다`]
  const seen = new Set<string>()
  raw.forEach((m, i) => {
    const at = `${where}: messages[${i}]`
    if (!isObj(m) || typeof m.text !== 'string' || !m.text.trim()) return void errors.push(`${at}: text가 필요`)
    if (seen.has(m.text)) errors.push(`${at}: 같은 문구가 두 번 ("${m.text}")`)
    seen.add(m.text)
    if (m.icon !== undefined && !(MESSAGE_ICONS as readonly unknown[]).includes(m.icon)) errors.push(`${at}: icon "${String(m.icon)}"는 메시지 줄에 없는 아이콘 (${MESSAGE_ICONS.join(' · ')})`)
    if (m.needs !== undefined && m.needs !== 'areas') errors.push(`${at}: needs "${String(m.needs)}"는 없는 값 (areas)`)
    if (m.source !== undefined && typeof m.source !== 'string') errors.push(`${at}: source는 글자`)
  })
  return errors
}

// <id>.messages.json
export function checkMessagesFile(raw: unknown, where: string): string[] {
  if (!isObj(raw)) return [`${where}: 객체가 아니다`]
  const errors: string[] = []
  if (typeof raw.persona !== 'string') errors.push(`${where}: persona가 필요`)
  return [...errors, ...checkMessages(raw.messages, where)]
}

// Lens id의 글자 (docs/plan/plan-route-rule.md 정할 것 3): 주소 한 칸 — 소문자 · 숫자 · 붙임표, 첫 글자는 소문자나 숫자, 40자까지.
// 라우트의 자리 글자(: · *)나 / 가 들어가면 주소의 뜻이 바뀌므로 화면의 조립(assembly.ts)과 schema:check가 같이 막는다
// 선언된 페르소나의 id 모두. 정의는 화면 쪽(코드 · schemas/personas)에 있어 API가 볼 수 없으므로 여기에 적고, situation.test.ts가 화면의 조립과 견준다
export const PERSONA_IDS = ['writer', 'trader', 'ceo', 'director', 'worker', 'teacher', 'student-elementary', 'student-middle', 'student-high', 'student-university', 'parent'] as const
export const LENS_ID = /^[a-z0-9][a-z0-9-]{0,39}$/

// <id>.json (데이터로만 된 페르소나 정의): 꼭 있어야 하는 칸 + messages. 활동 아이콘 이름은 화면(spec/icons.ts)이 불러올 때 다시 본다.
// app = 주소의 앱 (앞머리는 적지 않는다 — 화면이 app과 id로 계산한다). 앱 목록에 있는지는 화면의 조립이 본다
export function checkPersonaFile(raw: unknown, where: string): string[] {
  if (!isObj(raw)) return [`${where}: 객체가 아니다`]
  const errors: string[] = []
  for (const k of ['id', 'app', 'label', 'badge', 'note'] as const) if (typeof raw[k] !== 'string') errors.push(`${where}: ${k}가 글자가 아니다`)
  if (typeof raw.id === 'string' && !LENS_ID.test(raw.id)) errors.push(`${where}: id "${raw.id}"가 Lens id의 글자 밖이다 (소문자 · 숫자 · 붙임표, 40자까지)`)
  if (raw.base !== undefined) errors.push(`${where}: base는 적지 않는다 — 앞머리는 app과 id로 계산한다`)
  if (!isObj(raw.scope) || !Array.isArray(raw.scope.items) || raw.scope.items.length === 0) errors.push(`${where}: scope.items가 비었다`)
  if (!Array.isArray(raw.activities) || raw.activities.length === 0) errors.push(`${where}: activities가 비었다`)
  if (raw.messages !== undefined) errors.push(...checkMessages(raw.messages, where))
  return errors
}
