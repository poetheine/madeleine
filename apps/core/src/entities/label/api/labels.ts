import { getJson, patchJson, postJson } from '@madeleine/foundry/api'
import { byPosition, toLabel, type Label, type LabelColor, type LabelUsage } from '../model/types'

// 레이블 (docs/plan/plan-labels.md 6절): 목록 · 만들기 · 고치기 · 휴지통은 데이터 길 그대로, 붙은 수 · 차례만 끝점이 따로
const PATH = '/api/data/portal.labels'

// 살아 있는 레이블, 설정의 차례로 (표가 아직 없으면 서버가 빈 목록)
export const getLabels = () => getJson<Record<string, unknown>[]>(`${PATH}?order=position`).then((rows) => byPosition(rows.map(toLabel)))
export const getLabelUsage = () => getJson<LabelUsage>(`${PATH}/usage`)

export type LabelInput = { name: string; color: LabelColor; description: string }
export const createLabel = (input: LabelInput) => postJson<Record<string, unknown>>(PATH, input).then(toLabel)
export const patchLabel = (id: number, input: Partial<LabelInput>) => patchJson<{ row: Record<string, unknown>; changed: number }>(`${PATH}/${id}`, input)
export const trashLabel = (id: number) => postJson<{ changed: number }>(`${PATH}/${id}/trash`, {})
export const restoreLabel = (id: number) => postJson<{ changed: number }>(`${PATH}/${id}/restore`, {})
// 차례를 한 번에: 살아 있는 레이블 모두를 빠짐없이 한 번씩
export const orderLabels = (ids: number[]) => postJson<{ changed: number; rows: Record<string, unknown>[] }>(`${PATH}/order`, { ids }).then((r) => byPosition(r.rows.map(toLabel)))

export type { Label }
