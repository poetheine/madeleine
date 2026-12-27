import { useState } from 'react'
import { useLocation } from 'react-router'
import type { Row } from '@/entities/page-data'
import { usePlaceKey } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { Button } from '@madeleine/foundry/ui'

// 상황 안의 링크 · 키워드 화면: 이 상황에 담긴 것 · 전부 (docs/spec/spec-situations.md 5-5절). 거르는 곳은 화면 — 모든 줄을 이미 받아 온다.
// 상황이 아닌 곳에서는 늘 전부이고 단추도 없다. 고른 것은 주소에만 남긴다(?scope=all) — 레이블 거르기와 같이 라우터를 거치지 않는다 (labelFilter.ts)
const isAll = (search: string) => new URLSearchParams(search).get('scope') === 'all'
function writeScope(all: boolean) {
  const url = new URL(window.location.href)
  if (all) url.searchParams.set('scope', 'all')
  else url.searchParams.delete('scope')
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search.replace(/%2C/gi, ',')}${url.hash}`)
}

export function useHeldScope(rows: readonly Row[]) {
  const persona = usePersona()
  const { search } = useLocation()
  const key = usePlaceKey()
  const [got, setGot] = useState({ key, all: isAll(search) })
  if (got.key !== key) setGot({ key, all: isAll(search) }) // 주소가 바뀌었다 (고리 · 뒤로 가기)
  const id = persona.situation ? persona.id : null
  const holds = (row: Row | undefined) => id !== null && Array.isArray(row?.situationIds) && row.situationIds.includes(id)
  const held = id === null ? null : new Set(rows.filter(holds).map((r) => r.id))
  const only = held !== null && !got.all
  const setAll = (all: boolean) => {
    if (id === null || all === got.all) return
    setGot({ key, all })
    writeScope(all)
  }
  return {
    only, // 담긴 것만 보는 중
    keeps: (rowId: number) => !only || held.has(rowId),
    setAll,
    // 이 줄을 보여야 하는데 담긴 것이 아니면 전부로 (막 더한 줄 · 주소가 가리킨 줄). 거르기를 바꿨으면 참
    show: (row: Row | undefined) => {
      if (!only || !row || holds(row)) return false
      setAll(true)
      return true
    },
    count: held?.size ?? null, // null = 상황이 아니다
  }
}
export type HeldScope = ReturnType<typeof useHeldScope>

export function HeldScopeButtons({ scope, total, onPick }: { scope: HeldScope; total: number; onPick: (all: boolean) => void }) {
  if (scope.count === null) return null
  return (
    <div className="kb-scope" role="group" aria-label="보일 것">
      <Button label={`이 상황에 담긴 것 ${scope.count.toLocaleString()}`} size="sm" pressed={scope.only} data-scope="held" onClick={() => onPick(false)} />
      <Button label={`전부 ${total.toLocaleString()}`} size="sm" pressed={!scope.only} data-scope="all" onClick={() => onPick(true)} />
    </div>
  )
}
