import { getJson } from '@madeleine/foundry/api'
import type { DocSearch } from '../model/types'

// 우리 문서 검색 (GET /api/docs/search?q=…&q=…). 찾을 말만 보낸다 — 경로는 보내지 않는다
export const searchDocs = (terms: string[], signal?: AbortSignal) => {
  const params = new URLSearchParams()
  for (const t of terms) params.append('q', t)
  return getJson<DocSearch>(`/api/docs/search?${params}`, signal)
}

// 결과를 누르면 열 문서의 주소: 같은 사이트의 /docs/ (.md를 뗀다 · 맨 위 README.md는 첫 쪽)
export const docUrl = (path: string) => `/docs/${path === 'README.md' ? '' : path.replace(/\.md$/, '').split('/').map(encodeURIComponent).join('/')}`
