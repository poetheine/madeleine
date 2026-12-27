import { useCallback, useMemo, useRef, useState } from 'react'
import { getKeywordLinks, getLinks, scopeTo, type FindTables, type Keyword, type Scoped } from '@/entities/keyword'
import { getRows, type Row } from '@/entities/page-data'
import { loremTitle, rngFor, useMock } from '@madeleine/foundry/lib'
import { loadCurrentPersonaId, useOwnPersona, useOwnUnread } from '@madeleine/foundry/persona'

// 찾을 자료: 읽기 셋. 열 때마다 새로 읽고(다른 화면에서 고친 것이 낡지 않게), 읽는 동안은 전의 것을 보인다. 글자마다 부르지 않는다
const TABLE = 'portal.keywords'
const str = (v: unknown) => (v == null ? '' : String(v))
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])

// 메모 칸(note)은 여기서 버린다 — 찾지도 보이지도 않는다 (plan-top-header 4-5절)
const toKeyword = (r: Row): Keyword => ({ id: r.id, term: str(r.term), expansion: str(r.expansion), searchWith: str(r.searchWith), aliases: list(r.aliases), note: '', lens: list(r.lens), updatedAt: str(r.updatedAt) })

// 목업 표시 중: 게시판(schema-views mockRow)과 같은 가짜 글 — 씨앗 · 표 · id · 칸이 같으면 같은 값
function mocked(t: FindTables, seed: number): FindTables {
  const fake = (table: string, id: number, key: string, real: string) => real && loremTitle(rngFor(seed, table, id, key), 1, 3)
  return {
    ...t,
    keywords: t.keywords.map((k) => ({ ...k, term: fake(TABLE, k.id, 'term', k.term), expansion: fake(TABLE, k.id, 'expansion', k.expansion), searchWith: fake(TABLE, k.id, 'searchWith', k.searchWith), aliases: [] })),
    links: t.links.map((l) => ({ ...l, label: fake('portal.links', l.id, 'label', l.label) })),
  }
}

export function useFind(): { scoped: Scoped | null; state: 'idle' | 'loading' | 'error'; error: string; load: () => void } {
  const own = useOwnPersona().id
  const lens = (useOwnUnread() && loadCurrentPersonaId()) || own // 빌린 페르소나의 눈으로 거르지 않는다
  const { seed } = useMock()
  const [tables, setTables] = useState<FindTables | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState('')
  const busy = useRef(false)
  const load = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setState('loading')
    try {
      const [rows, links, keywordLinks] = await Promise.all([getRows(TABLE, { order: ['-updatedAt'] }), getLinks(), getKeywordLinks()])
      setTables({ keywords: rows.map(toKeyword), links, keywordLinks })
      setState('idle')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setState('error')
    } finally {
      busy.current = false
    }
  }, [])
  const scoped = useMemo(() => tables && scopeTo(seed === null ? tables : mocked(tables, seed), lens), [tables, seed, lens])
  return { scoped, state, error, load: () => void load() }
}
