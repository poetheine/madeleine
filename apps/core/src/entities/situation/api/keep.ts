import { getJson, postJson } from '@madeleine/foundry/api'
import type { Situation } from '../model/situations'

// 만들고 치우기 (docs/spec/spec-situations.md 4절). 답에는 이름이 없다 — 보낸 이름으로 목록을 고친다. seen = 읽을 때의 지문: 그사이 파일이 바뀌었으면 409
export type Kept = { id: string; seen: string; away?: string; deleted?: string }
export type Gone = Situation & { deleted: string }

export const createSituation = (body: { label: string; from: string }) => postJson<Kept>('/api/situations', body)

type Act = { rename: { label: string; badge?: string | null }; away: { day: string }; open: object; delete: object; restore: object }
export const changeSituation = <A extends keyof Act>(of: Pick<Situation, 'id' | 'seen'>, action: A, body: Act[A]) =>
  postJson<Kept>(`/api/situations/${encodeURIComponent(of.id)}/${action}`, { seen: of.seen, ...body })

// 지운 것만. `모든 상황…`을 열 때만 부른다 — 앱이 켜질 때 읽는 목록에는 지운 것이 없다
export const getGone = () => getJson<{ situations: Gone[] }>('/api/situations?deleted=1').then((r) => r.situations)

// 이 PC의 오늘
export const today = (at = new Date()) => [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
