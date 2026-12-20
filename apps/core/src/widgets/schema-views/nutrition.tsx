import { useEffect, useState } from 'react'
import { getNutrition, type Amounts, type RecipeNutrition } from '@/entities/page-data'

// 영양 줄 (docs/spec/spec-recipes.md 3 · 4절). 계산은 서버 한 곳, 여기는 보이기만.
// 늘 "추정"과 계산된 재료 수를 같이 보인다 — 얼마나 믿을 수 있는지가 숫자와 함께 가야 한다

export function useNutrition(ids: number[]) {
  const [map, setMap] = useState<Map<number, RecipeNutrition>>(new Map())
  const key = [...new Set(ids)].sort((a, b) => a - b).join(',')
  useEffect(() => {
    if (!key) return setMap(new Map())
    let alive = true
    getNutrition(key.split(',').map(Number)).then(
      (r) => alive && setMap(new Map(r.recipes.map((x) => [x.recipeId, x]))),
      () => alive && setMap(new Map()),
    )
    return () => {
      alive = false
    }
  }, [key])
  return map
}

export function sumAmounts(list: (RecipeNutrition | undefined)[]): Amounts & { counted: number; total: number } {
  const s = { kcal: 0, carbG: 0, proteinG: 0, fatG: 0, counted: 0, total: 0 }
  for (const r of list) {
    if (!r) continue
    s.kcal += r.perServing.kcal
    s.carbG += r.perServing.carbG
    s.proteinG += r.perServing.proteinG
    s.fatG += r.perServing.fatG
    s.counted += r.counted
    s.total += r.total
  }
  return s
}

const n = (v: number) => (Math.round(v * 10) / 10).toLocaleString('ko-KR')

// 한 줄: "1인분 512 kcal · 탄 60 · 단 20 · 지 15 g · 재료 5개 중 3개 · 추정"
export function NutritionLine({ a, counted, total, label = '1인분', compact = false }: { a: Amounts; counted: number; total: number; label?: string; compact?: boolean }) {
  if (total === 0) return <span className="nutrition nutrition--empty">{compact ? '' : '재료 없음 — 영양 계산 안 됨'}</span>
  // 계산된 재료가 하나도 없으면 0 kcal이 아니다 — 모르는 것
  if (counted === 0)
    return (
      <span className="nutrition nutrition--empty" title={`재료 ${total}개 모두 그램이나 식품이 비어 계산하지 못함`}>
        {compact ? '영양 계산 안 됨' : `영양 계산 안 됨 — 재료 ${total}개에 그램 · 식품이 없음`}
      </span>
    )
  const title = `${label} 추정: 열량 ${n(a.kcal)} kcal · 탄수화물 ${n(a.carbG)} g · 단백질 ${n(a.proteinG)} g · 지방 ${n(a.fatG)} g (재료 ${total}개 중 ${counted}개 계산)`
  if (compact) return <span className="nutrition nutrition--compact" title={title}>{n(a.kcal)} kcal{counted < total ? ' *' : ''}</span>
  return (
    <span className="nutrition" title={title}>
      {label} <strong>{n(a.kcal)} kcal</strong> · 탄 {n(a.carbG)} · 단 {n(a.proteinG)} · 지 {n(a.fatG)} g
      <span className={counted < total ? 'nutrition__count nutrition__count--partial' : 'nutrition__count'}>
        재료 {total}개 중 {counted}개 계산 · 추정
      </span>
    </span>
  )
}
