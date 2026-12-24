import { postJson } from '@madeleine/foundry/api'

// 상황에 담기 · 빼기 (POST /api/situations/<id>/items, docs/spec/spec-situations.md 4-1절). 하나라도 안 되면 서버가 모두 하지 않는다
export type ItemsChange = { add?: string[]; remove?: string[] } // 'link:40' · 'keyword:12'
export type ItemsDone = { added: string[]; removed: string[]; had: number } // had = 이미 담겨 있던 것
export const changeItems = (situation: string, change: ItemsChange) => postJson<ItemsDone>(`/api/situations/${encodeURIComponent(situation)}/items`, change)
