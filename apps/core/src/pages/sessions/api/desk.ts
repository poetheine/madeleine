import type { DeskAction, DeskAnswer, DeskBodies, SessionDesk } from '@madeleine/db/session-desk'
import { getJson, postJson } from '@madeleine/foundry/api'

// 세션 폴더 읽기 · 고치기 (이슈 #138 — apps/core-api/src/session-desk.ts). 세션 목록과 따로 읽는다: 이것이 안 돼도 목록은 뜬다 (security-session-folders SF9)
const PATH = '/api/agents/session-desk'
const READ_MS = 2000 // 이 안에 안 오면 폴더 없이 모두 보인다

export const getDesk = () => getJson<SessionDesk>(PATH, AbortSignal.timeout(READ_MS))

// 쓰는 사이트에서만 받는다 (그 밖은 403)
export const postDesk = <K extends DeskAction>(action: K, body: DeskBodies[K]) => postJson<DeskAnswer>(`${PATH}/${action}`, body)
