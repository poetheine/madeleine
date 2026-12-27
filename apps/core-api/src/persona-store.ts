// 만든 페르소나의 파일 쓰기 (이슈 #21 걸음 4, docs/security/security-persona-create.md PC20 · PC22): 만들기 · 고치기(이름 · 배지 · 색) · 지우기 · 되돌리기. 쓰는 법과 지키는 것은 json-store.ts — 상황과 함께 쓴다
// id는 여기서 짓고 요청에서 받지 않는다. 까닭은 낱말로만 — 이름도 경로도 싣지 않는다 (PC5)
import { MY_PERSONA_LIMITS, openPersona, personaProblems, type MyPersonaColor, type PersonaOne } from '@madeleine/db'
import { REAL_IO, type Io } from './home/store.ts'
import { FILE_STATUS, jsonStoreOf, randomId, StoreError, type StoreStatus } from './json-store.ts'

export const PERSONA_REASONS = {
  closed: '이 사이트는 페르소나 파일을 저장하지 않는다 (쓰는 사이트는 정해진 폴더에만, 개발 사이트는 시험용 폴더 MADELEINE_PERSONAS_DIR을 따로 줄 때만)',
  full: `페르소나는 ${MY_PERSONA_LIMITS.files}개까지다. 지운 것과 읽지 못한 파일까지 센다. 만들지 않았다`,
  gone: '없는 페르소나다. 하나도 바꾸지 않았다',
  bad: '페르소나 파일이 틀렸다. 덮어쓰지 않았다. 파일을 고친 뒤 다시 한다',
  changed: '그사이 다른 곳에서 이 페르소나를 고쳤다. 저장하지 않고 다시 읽었다',
  on: '켜 둔 페르소나는 지울 수 없다. 끄고 저장한 뒤에 지운다',
  kept: '지운 페르소나가 아니다',
  dir: '페르소나 폴더가 링크이거나 다른 사용자가 고칠 수 있어 저장하지 않았다',
  write: '페르소나 파일을 쓰지 못했다. 저장하지 않았다',
} as const
type Why = keyof typeof PERSONA_REASONS
const STATUS: Record<Why, StoreStatus> = { ...FILE_STATUS, on: 409, kept: 409 }
const fail = (why: Why) => new StoreError(PERSONA_REASONS[why], STATUS[why])

// 답에 싣는 것. 이름은 싣지 않는다 — 화면이 제가 보낸 이름을 안다
export type KeptPersona = { id: string; seen: string; deleted?: string }
export const PERSONA_ACTIONS = ['edit', 'delete', 'restore'] as const
export type PersonaAction = (typeof PERSONA_ACTIONS)[number]
// badge · color: 적지 않음 = 있던 그대로 · badge null = 뺀다 (이름의 첫 글자를 보인다)
// off = 꺼 둔 것인가. 켬은 DB에 있어 부르는 쪽이 읽어 준다 — 지우는 때에 서버가 본 것이어야 한다
export type PersonaChange = { action: 'edit'; label: string; badge?: string | null; color?: MyPersonaColor } | { action: 'delete'; off: boolean } | { action: 'restore' }

export const newPersonaId = () => randomId('p', 8)

// 맡은 칸만 바꾼 날것
function changed({ raw, def }: PersonaOne, c: PersonaChange): Record<string, unknown> {
  if (c.action === 'restore') {
    if (def.deleted === undefined) throw fail('kept')
    const { deleted: _, ...rest } = raw
    return rest
  }
  if (def.deleted !== undefined) throw fail('gone')
  if (c.action === 'delete') {
    if (!c.off) throw fail('on')
    return { ...raw, deleted: new Date().toISOString() }
  }
  const { badge: _, ...plain } = raw
  return { ...(c.badge === null ? plain : raw), label: c.label, ...(c.badge && { badge: c.badge }), ...(c.color !== undefined && { color: c.color }) }
}

const keptOf = ({ def, seen }: PersonaOne): KeptPersona => ({ id: def.id, seen, ...(def.deleted !== undefined && { deleted: def.deleted }) })

export function personaStoreOf(dirOf: () => string | null, writable: () => boolean, own: boolean) {
  const files = jsonStoreOf<PersonaOne>({ dirOf, writable, own, limits: MY_PERSONA_LIMITS, open: openPersona, problems: personaProblems, fail })
  return {
    create: ({ label, color }: { label: string; color?: MyPersonaColor }, io: Io = REAL_IO, newId = newPersonaId): KeptPersona => keptOf(files.create(newId, (id) => ({ id, label, ...(color !== undefined && { color }) }), io)),
    change: (id: string, seen: string, c: PersonaChange, io: Io = REAL_IO): KeptPersona => keptOf(files.change(id, seen, (one) => changed(one, c), io)),
  }
}
export type PersonaStore = ReturnType<typeof personaStoreOf>
