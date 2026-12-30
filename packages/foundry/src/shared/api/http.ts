import { keyBlocked } from './key'

// /api 데이터 요청 (화면 서버가 같은 사이트의 API로 넘긴다). 원고 파일은 화면이 직접 고치지 않는다

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown, // 거절한 답 통째 (까닭 말고 더 실린 것이 있을 때)
  ) {
    super(message)
  }
}

export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return send<T>(path, { headers: { Accept: 'application/json' }, signal })
}

// 쓰기는 PATCH 하나뿐 (고칠 수 있는 칸은 서버가 정한다, spec-gliam-forms 5 · 9절)
export async function patchJson<T>(path: string, body: unknown): Promise<T> {
  return send<T>(path, { method: 'PATCH', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

// 새 줄 (페이지 스키마로 묶인 표 /api/data/... 에서만, 서버가 거른다)
export async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return send<T>(path, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
}

// 앱 서버에 닿지 못했다는 표시 (docs/plan/plan-notice-pages.md 정할 것 6): 요청이 나가지 못함(status 0) · 화면 서버가 넘기지 못함(5xx에 빈 답 — 화면 서버의 /api 넘기기가 API를 못 찾을 때)
const UNREACHABLE = 'API에 닿지 못했다'
// 열쇠 판이 덮은 동안의 401도 닿지 못한 것이다: 로그인해 막힘이 풀리면 reachAgain이 다시 읽는다 (docs/security/security-login.md LG24)
export const isUnreachable = (error: unknown): boolean => error instanceof ApiError && (error.status === 401 ? keyBlocked() : error.message === UNREACHABLE)

async function send<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch (e) {
    if (e instanceof TypeError) throw new ApiError(0, UNREACHABLE) // 거둠(AbortError)은 그대로 던진다
    throw e
  }
  if (!response.ok) {
    // 서버가 왜 거절했는지(detail)를 그대로 보여 준다
    const text = await response.text().catch(() => '')
    let body: { detail?: string } | undefined
    try {
      body = JSON.parse(text) as { detail?: string }
    } catch {
      body = undefined
    }
    if (body === undefined && text.trim() === '' && response.status >= 500) throw new ApiError(response.status, UNREACHABLE)
    throw new ApiError(response.status, body?.detail ?? `${response.status} ${path}`, body)
  }
  return (await response.json()) as T
}

// 전체를 한 번에 바꾸기 (내 페르소나 고름, /api/portal/personas에서만 — 서버가 거른다)
export async function putJson<T>(path: string, body: unknown): Promise<T> {
  return send<T>(path, { method: 'PUT', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
