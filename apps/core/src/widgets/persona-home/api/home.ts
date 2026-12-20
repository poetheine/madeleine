import type { HomeRead, Op } from '../model/edit'

// 홈 카드를 저장하는 길 — POST /api/home/<페르소나>/<동작> (docs/security/security-home-cards.md). 실패도 까닭을 그대로 돌려준다.
// seen = 화면이 본 파일의 지문. 그사이 파일이 바뀌었으면 409
export type Saved = { seen: string; confirmed: boolean; undo: boolean } // undo = 이 저장 하나를 통째로 되돌릴 수 있다
export type Reply<T> = { ok: true; body: T } | { ok: false; status: number; reasons: string[] }

async function post<T>(persona: string, action: string, body: object): Promise<Reply<T>> {
  let response: Response
  try {
    response = await fetch(`/api/home/${persona}/${action}`, { method: 'POST', cache: 'no-store', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    return { ok: false, status: 0, reasons: ['API에 닿지 못했다'] }
  }
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (response.ok) return { ok: true, body: json as T }
  const reasons = Array.isArray(json.reasons) ? json.reasons.map(String) : [typeof json.detail === 'string' ? json.detail : `${response.status}`]
  return { ok: false, status: response.status, reasons }
}

export const readHome = (persona: string) => post<HomeRead>(persona, 'read', {})
export const saveHome = (persona: string, seen: string, ops: readonly Op[]) => post<Saved>(persona, 'save', { seen, ops })
export const undoHome = (persona: string, seen: string) => post<Saved>(persona, 'undo', { seen })
// 카드 하나의 확인: accept = 기다리는 새 모습을 받아들임 · revert = 앞 모습으로 · seen = 봤다
export type Answer = 'accept' | 'revert' | 'seen'
export const answerHome = (persona: string, answer: Answer, seen: string, id: string) => post<Saved>(persona, answer, { seen, id })
