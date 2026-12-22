import { getJson } from '@madeleine/foundry/api'
import type { SessionListAnswer, SessionPage } from '../model/types'
import { PAGE_LINES } from '../model/window'

// 세션 기록 읽기 (GET만). 화면은 경로가 아니라 등록된 이름(root)과 세션 id만 보낸다

export function listSessions(): Promise<SessionListAnswer> {
  return getJson('/api/agents/sessions')
}

export function readSessionPage(root: string, id: string, from: number, limit = PAGE_LINES, signal?: AbortSignal): Promise<SessionPage> {
  const path = `/api/agents/sessions/${encodeURIComponent(root)}/${encodeURIComponent(id)}?from=${from}&limit=${limit}`
  return fetch(path, { headers: { Accept: 'application/json' }, signal }).then(async (r) => {
    if (!r.ok) {
      const detail = await r.json().then((d: { detail?: string }) => d.detail, () => undefined)
      throw new Error(detail ?? `${r.status}`)
    }
    return (await r.json()) as SessionPage
  })
}

// 파일의 다 쓰인 줄 수만 묻기: 끝 너머의 줄 번호를 주면 API는 줄을 모으지 않고(JSON도 풀지 않고) 줄바꿈만 센 뒤 end를 돌려준다.
// "끝에서부터 보기"가 어디서 읽기 시작할지 고르는 데 쓴다 (31MB에서 0.03초쯤, 응답은 100바이트 남짓)
const BEYOND = 1_000_000_000

export async function countLines(root: string, id: string, signal?: AbortSignal): Promise<number> {
  const page = await readSessionPage(root, id, BEYOND, 1, signal)
  return page.end ?? 0
}
