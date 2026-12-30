import { useEffect, useState } from 'react'
import type { DocSearch } from '@/entities/keyword'
import { ApiError } from '@madeleine/foundry/api'

// `%` 우리 문서 (plan-top-header.md 4-6절): 치고 멈추면 한 번. 글이 바뀌거나 닫히면 앞의 요청은 취소한다
const PAUSE_MS = 200

export type Docs = { state: 'loading' } | { state: 'error'; why: string } | { state: 'ready'; data: DocSearch }
const LOADING: Docs = { state: 'loading' }

// 묻는 길: 그 기능의 묶음이 준다 (app/parts/search.tsx). 없으면 묻지 않는다
export type DocsAsk = (terms: string[], signal?: AbortSignal) => Promise<DocSearch>

// 답의 꼴 (이슈 #258): 다르면 못 찾은 것으로 — 그대로 그리면 셸 전체가 멈춘다
const text = (v: unknown) => typeof v === 'string'
export function docsOf(answer: unknown): Docs {
  const { hits, total } = (answer ?? {}) as Partial<DocSearch>
  if (!Array.isArray(hits) || typeof total?.lines !== 'number' || typeof total.files !== 'number' || !hits.every((h) => h && text(h.path) && text(h.heading) && text(h.snippet))) return { state: 'error', why: '답의 꼴이 다르다' }
  return { state: 'ready', data: answer as DocSearch }
}

// given = 찾을 말, null이면 묻지 않는다. 답은 그 말의 것일 때만 쓴다 — 늦게 온 답이 새 글을 덮지 않게
export function useDocs(given: string | null, ask: DocsAsk | undefined): Docs | null {
  const q = ask ? given : null
  const [got, setGot] = useState<{ q: string; docs: Docs } | null>(null)
  useEffect(() => {
    if (q === null || !ask) return
    const request = new AbortController()
    const done = (docs: Docs) => !request.signal.aborted && setGot({ q, docs })
    const timer = setTimeout(() => {
      ask([q], request.signal).then(
        (data) => done(docsOf(data)),
        // 오류 글에는 주소(친 말)가 들 수 있어 상태 번호만
        (e: unknown) => done({ state: 'error', why: e instanceof ApiError ? `서버 답 ${e.status}` : '닿지 않음' }),
      )
    }, PAUSE_MS)
    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [q, ask])
  return q === null ? null : got?.q === q ? got.docs : LOADING
}
