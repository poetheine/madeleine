import { DOCS_PORT } from '@/shared/config'
import { sameTerm, searchUrl } from './match'
import { SEARCH_TEMPLATES } from './search'
import type { Keyword, SearchUrl } from './types'

// 찾은 말을 보낼 곳 (docs/plan/plan-input-assist.md 15절의 6 ~ 8). 순수 함수 — 바깥에 요청하지 않는다

export const SEND_MAX = 200 // 보내는 말의 길이 (서버의 TERM_MAX · 게시판 칸과 같은 값) — 줄에 보이는 글과 같게 여기서 자른다

// 보낼 말: 앞뒤 빈칸과 짝 없는 반쪽 글자(주소로 만들 수 없다)를 빼고, 글자 단위로 자른다
export const sendText = (q: string) => [...q.replace(/\p{Cs}/gu, '').trim()].slice(0, SEND_MAX).join('').trim()

const GOOGLE = SEARCH_TEMPLATES.find((t) => t.id === 'google')!

// 구글에 보낼 말과 주소: 똑같은 키워드(이름 · 변형)가 있으면 그 키워드의 검색어, 아니면 친 글 (15절의 8 (나)). 게시판의 만들어 붙인 검색 주소와 같은 함수
export const googleFor = (q: string, keywords: Keyword[]): SearchUrl => searchUrl(GOOGLE, sameTerm(q, keywords) ?? { term: q })

// 우리 문서의 결과를 열 주소. 서버가 준 주소를 그대로 믿지 않는다 — 이 맥의 문서 사이트(pnpm docs:dev)가 아니면 null
const DOCS_HOSTS = ['localhost', '127.0.0.1', '[::1]']
export function docHref(raw: string): string | null {
  try {
    const u = new URL(raw)
    const web = u.protocol === 'http:' || u.protocol === 'https:'
    return web && DOCS_HOSTS.includes(u.hostname) && u.port === String(DOCS_PORT) && !u.username && !u.password ? u.href : null
  } catch {
    return null
  }
}

// 게시판 칸으로 말을 넘긴다. 주소 · 이력(history.state) · 저장소에 글이 남지 않게 글은 메모리에만 두고, 이력에는 뜻 없는 표(token)만.
// 받는 쪽이 한 번 가져가면 사라진다 — 새로 고치거나 뒤로 가도 다시 들어가지 않는다
let held: { token: string; text: string } | null = null

export type BoardFind = { boardFind: string }
export function holdForBoard(text: string): BoardFind {
  held = { token: crypto.randomUUID(), text }
  return { boardFind: held.token }
}
export function takeForBoard(state: unknown): string | null {
  if (!held || (state as Partial<BoardFind> | null)?.boardFind !== held.token) return null
  const { text } = held
  held = null
  return text
}
