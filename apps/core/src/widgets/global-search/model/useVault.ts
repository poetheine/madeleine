import { useEffect, useState } from 'react'
import { ApiError } from '@madeleine/foundry/api'

// 보통 모드의 "볼트" 묶음 (docs/spec/spec-vault-search.md 3절 정한 것 5): 치고 멈추면 한 번 (useDocs와 같은 값). 글이 바뀌거나 닫히면 앞의 요청은 취소한다
const PAUSE_MS = 200

// 이 목록이 읽는 답의 꼴. 볼트의 것(entities/vault)을 부르지 않는다 — 그 기능이 빠진 판에서도 검색은 선다. 맞는지는 조각을 끼우는 자리(app/parts/search.tsx)에서 타입 검사가 본다
type VaultHit = { vault: string; path: string; folder: string; title: string; snippet: string }
export type VaultAnswer = { status: string; note: string; hits: VaultHit[]; total: number; approx: boolean; vaults: { name: string; status: string; obsidian: boolean }[] }

export type Vault = { state: 'loading' } | { state: 'error'; why: string } | { state: 'ready'; data: VaultAnswer }
const LOADING: Vault = { state: 'loading' }

// 묻는 길: 그 기능의 묶음이 준다 (app/parts/search.tsx). 없으면 묻지 않는다
export type VaultAsk = (q: string, signal?: AbortSignal) => Promise<VaultAnswer>

// 답의 꼴 (이슈 #258): 다르면 못 찾은 것으로 — 그대로 그리면 셸 전체가 멈춘다. 볼트를 쓰지 않을 때도 hits는 온다
const text = (v: unknown) => typeof v === 'string'
export function vaultOf(answer: unknown): Vault {
  const { status, note, hits, total, vaults } = (answer ?? {}) as Partial<VaultAnswer>
  const fine = text(status) && (note === undefined || text(note)) && typeof total === 'number' && Array.isArray(hits) && hits.every((h) => h && text(h.vault) && text(h.path)) && (vaults === undefined || (Array.isArray(vaults) && vaults.every((v) => v && text(v.name))))
  return fine ? { state: 'ready', data: { ...(answer as VaultAnswer), note: note ?? '' } } : { state: 'error', why: '답의 꼴이 다르다' }
}

// given = 찾을 말, null이면 묻지 않는다. 답은 그 말의 것일 때만 쓴다 — 늦게 온 답이 새 글을 덮지 않게
export function useVault(given: string | null, ask: VaultAsk | undefined): Vault | null {
  const q = ask ? given : null
  const [got, setGot] = useState<{ q: string; vault: Vault } | null>(null)
  useEffect(() => {
    if (q === null || !ask) return
    const request = new AbortController()
    const done = (vault: Vault) => !request.signal.aborted && setGot({ q, vault })
    const timer = setTimeout(() => {
      ask(q, request.signal).then(
        (data) => done(vaultOf(data)),
        // 오류 글에는 주소(친 말)가 들 수 있어 상태 번호만
        (e: unknown) => done({ state: 'error', why: e instanceof ApiError ? `서버 답 ${e.status}` : '닿지 않음' }),
      )
    }, PAUSE_MS)
    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [q, ask])
  return q === null ? null : got?.q === q ? got.vault : LOADING
}
