// 저장할 때 담기 (docs/spec/spec-situations.md 4-2절, docs/security/security-situations.md SI14): 새 링크 · 키워드 폼(data.ts createRow)과 친 주소(capture.ts)가 함께 쓴다.
// DB는 상황 파일을 모른다 — 지금 있는 상황은 부르는 쪽이 SituationStates로 준다. 주지 않으면 담지 못한다
import { isSituationId, SITUATION_LIMITS } from '../../../schemas/situation-schema.ts'
import { EditError } from './edit-error.ts'

// 지우지 않은 상황의 id → 쓰는 중 · 치워 둠. 부를 때마다 다시 읽는다
export type SituationStates = () => ReadonlyMap<string, 'open' | 'away'>
// 상황의 홈 카드가 읽어도 되는 페르소나 (상황 정의의 draws). read = 지금 파일의 것과 그 지문, 없거나 틀린 파일이면 null.
// add = 파일이 seen 그대로일 때만 more를 더한다. 돌려주는 것 = 못 쓴 까닭, 됐으면 null (docs/security/security-situations.md SI19). io는 시험이 사이에 끼어드는 자리
export type SituationDraws = {
  read: (id: string) => { draws: readonly string[]; seen: string } | null
  bad?: (id: string) => boolean // 파일이 있는데 읽지 못하거나 틀렸다 (없는 것 · 지운 것은 아니다)
  add: (id: string, seen: string, more: readonly string[], io?: unknown) => string | null
}
export const NO_DRAWS: SituationDraws = { read: () => null, add: () => '이 판에는 상황이 없다' }
export const NO_SITUATIONS: SituationStates = () => new Map()

export const HOLDING_TABLES: ReadonlySet<string> = new Set(['portal.links', 'portal.keywords'])

export function parseSituationIds(v: unknown): string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && isSituationId(x))) throw new EditError(400, 'situationIds는 상황 id의 목록이어야 한다')
  const ids = [...new Set(v as string[])].sort()
  if (ids.length > SITUATION_LIMITS.perRow) throw new EditError(400, `하나는 상황 ${SITUATION_LIMITS.perRow}개까지 담긴다`)
  return ids
}

// 모두 쓰는 중이어야 한다. 까닭에 어느 상황인지 적지 않는다 (SI5)
export function mustBeOpen(ids: readonly string[], states: SituationStates) {
  if (!ids.length) return
  const now = states()
  if (ids.some((id) => !now.has(id))) throw new EditError(404, '없는 상황이다. 저장하지 않았다')
  if (ids.some((id) => now.get(id) !== 'open')) throw new EditError(409, '그사이 치워 둔 상황이다. 저장하지 않았다')
}
