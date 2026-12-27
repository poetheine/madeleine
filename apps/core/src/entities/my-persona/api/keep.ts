import type { MyPersonaColor } from '@schemas/my-persona-schema'
import { getJson, postJson } from '@madeleine/foundry/api'
import { listOf, type MyPersona } from '../model/my-personas'

// 만들고 고치고 지우고 되돌리기 (이슈 #21 걸음 4, apps/core-api/src/personas.ts). 답에는 이름이 없다 — 보낸 이름으로 목록을 고친다. seen = 읽을 때의 지문: 그사이 파일이 바뀌었으면 409
type Kept = { id: string; seen: string; deleted?: string }
export type GonePersona = MyPersona & { deleted: string }

export const createPersona = (body: { label: string; color: MyPersonaColor }) => postJson<Kept>('/api/personas', body)

type Act = { edit: { label: string; badge?: string | null; color?: MyPersonaColor }; delete: object; restore: object }
export const changePersona = <A extends keyof Act>(of: Pick<MyPersona, 'id' | 'seen'>, action: A, body: Act[A]) =>
  postJson<Kept>(`/api/personas/${encodeURIComponent(of.id)}/${action}`, { seen: of.seen, ...body })

// 지운 것만. `페르소나 관리`를 열 때만 부른다 — 앱이 켜질 때 읽는 목록에는 지운 것이 없다
export const getGonePersonas = () => getJson<unknown>('/api/personas?deleted=1').then((r) => listOf(r).filter((p): p is GonePersona => p.deleted !== undefined))
