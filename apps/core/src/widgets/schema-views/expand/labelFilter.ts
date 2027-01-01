import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { filterOn, getLabels, labelParam, matchLabels, NO_FILTER, parseLabelParam, type Label, type LabelFilter, type LabelScope } from '@/entities/label'
import { loremTitle, rngFor } from '@madeleine/foundry/lib'

// 레이블 거르기의 상태 (docs/plan/plan-labels.md 8-3절) — 키워드 게시판 · 링크 화면이 함께 쓴다 (걸음 4에서 KeywordBoard에서 뽑음).
// 살아 있는 레이블(설정의 차례) · 거르기 · 주소 ?labels= 읽고 쓰기 · 목업 표시의 가짜 이름. 쪽 · 맨 위 줄을 되돌리는 것은 게시판 몫
// 기억하지 않는다 (주소에만) — 들어올 때 주소에 없으면 늘 전체

// 주소의 ?labels= 를 바꾼다 (라우터를 거치지 않음 — 고치던 것을 묻는 막이 · ?open= 따라 열기가 거르기마다 돌지 않게). 다른 값 · 주소 상태는 그대로
function writeLabelParam(f: LabelFilter) {
  const url = new URL(window.location.href)
  const v = labelParam(f)
  if (v === null) url.searchParams.delete('labels')
  else url.searchParams.set('labels', v)
  const next = `${url.pathname}${url.search.replace(/%2C/gi, ',')}${url.hash}`
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, '', next)
}

// on = 페이지 스키마에 labelIds 칸이 있다. seed = 목업 표시 (칩 · 단추의 이름만 가짜로 — 색 · 차례는 그대로)
// scope = 이 화면의 줄에 붙는 레이블의 쪽 (책장은 책 레이블)
export function useLabelFilter(on: boolean, seed: number | null, scope: LabelScope = 'words') {
  const [labels, setLabels] = useState<Label[]>([]) // 살아 있는 레이블, 설정의 차례
  const [filter, setFilter] = useState<LabelFilter>(NO_FILTER)
  const read = useRef(false)
  const wanted = useRef<string | null>(new URLSearchParams(window.location.search).get('labels')) // 레이블을 받기 전에 온 주소 값

  // 게시판이 읽는 길에 끼운다 (줄과 함께 한 번에)
  const fetchLabels = useCallback(() => (on ? getLabels(scope).catch(() => [] as Label[]) : Promise.resolve([] as Label[])), [on, scope])
  // 받은 레이블: 처음 받으면 주소 값으로 거르고, 그 뒤에는 휴지통으로 간 레이블만 조용히 뺀다
  const receive = useCallback((lbs: Label[]) => {
    setLabels(lbs)
    const alive = new Set(lbs.map((l) => l.id))
    if (!read.current) {
      read.current = true
      const f = parseLabelParam(wanted.current, alive)
      setFilter(f)
      if (on && wanted.current !== null) writeLabelParam(f) // 휴지통 · 없는 id만 있던 주소도 고쳐 둔다 (거르기가 그대로 비어 있어 아래 효과가 돌지 않는 때)
    } else setFilter((f) => (f.ids.every((id) => alive.has(id)) ? f : { ...f, ids: f.ids.filter((id) => alive.has(id)) }))
  }, [on])

  const alive = useMemo(() => new Set(labels.map((l) => l.id)), [labels])
  // 주소가 바뀌었다 (고리로 받은 거르기). 레이블을 아직 안 받았으면 받을 때 쓴다
  const fromAddress = (search: string) => {
    wanted.current = new URLSearchParams(search).get('labels')
    if (!read.current) return
    const f = parseLabelParam(wanted.current, alive)
    setFilter(f)
    if (on && wanted.current !== null) writeLabelParam(f)
  }

  const filtering = on && filterOn(filter)
  const filterKey = `${filter.none ? 'none' : ''}${filter.ids.join(',')}`
  useEffect(() => {
    if (read.current) writeLabelParam(filter)
  }, [filterKey]) // eslint-disable-line react-hooks/exhaustive-deps -- 거르기가 바뀐 때만

  // 칩 · 거르기 단추에 보일 레이블 (목업 표시 중이면 이름만 가짜로 — 색 · 차례는 그대로)
  const shownLabels = useMemo(
    () => (seed === null ? labels : labels.map((l) => ({ ...l, name: loremTitle(rngFor(seed, 'portal.labels', l.id), 1, 1), description: '' }))),
    [labels, seed],
  )
  // 줄이 거르기에 맞나 (거르지 않으면 늘 참)
  const keeps = (ids: readonly number[]) => !filtering || matchLabels(ids, filter, alive)

  return { labels, shownLabels, filter, setFilter, filtering, filterKey, fetchLabels, receive, fromAddress, keeps }
}
