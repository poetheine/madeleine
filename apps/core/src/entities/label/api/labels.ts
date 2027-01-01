import { ApiError, getJson, patchJson, postJson } from '@madeleine/foundry/api'
import { byPosition, toLabel, type Label, type LabelColor, type LabelScope, type LabelUsage } from '../model/types'

// 레이블 (docs/plan/plan-labels.md 6절): 목록 · 만들기 · 고치기 · 휴지통은 데이터 길 그대로, 붙은 수 · 차례만 끝점이 따로
const PATH = '/api/data/portal.labels'

// 살아 있는 레이블을 쓰는 곳마다, 설정의 차례로 (표가 아직 없으면 서버가 빈 목록). 쓰는 곳이 비어 온 줄은 아직 가르지 않은 것 — 두 쪽에 다 보인다
export async function getLabelSides(): Promise<Record<LabelScope, Label[]>> {
  const rows = await getJson<Record<string, unknown>[]>(`${PATH}?order=position`)
  const side = (scope: LabelScope) => byPosition(rows.filter((r) => (r.scope ?? scope) === scope).map(toLabel))
  return { words: side('words'), books: side('books') }
}
export const getLabels = (scope: LabelScope) => getLabelSides().then((sides) => sides[scope])
export const getLabelUsage = () => getJson<LabelUsage>(`${PATH}/usage`)

export type LabelInput = { name: string; color: LabelColor; description: string }
// 색이 없으면 서버가 그 쪽에서 안 쓴 색을 고른다
export const createLabel = (input: Partial<LabelInput> & { name: string; scope: LabelScope }) => postJson<Record<string, unknown>>(PATH, input).then(toLabel)
export const patchLabel = (id: number, input: Partial<LabelInput>) => patchJson<{ row: Record<string, unknown>; changed: number }>(`${PATH}/${id}`, input)
export const trashLabel = (id: number) => postJson<{ changed: number }>(`${PATH}/${id}/trash`, {})
export const restoreLabel = (id: number) => postJson<{ row: Record<string, unknown> }>(`${PATH}/${id}/restore`, {}).then((r) => toLabel(r.row))
// 만들지 못한 까닭이 휴지통의 같은 이름이면 그 레이블의 번호
export function trashedIn(e: unknown): number | null {
  const id = e instanceof ApiError ? (e.body as { trashed?: unknown } | undefined)?.trashed : null
  return typeof id === 'number' ? id : null
}
// 차례를 한 번에: 한쪽의 살아 있는 레이블 모두를 빠짐없이 한 번씩
export const orderLabels = (ids: number[]) => postJson<{ changed: number; rows: Record<string, unknown>[] }>(`${PATH}/order`, { ids }).then((r) => byPosition(r.rows.map(toLabel)))

export type { Label }
