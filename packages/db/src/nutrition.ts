// 영양 계산 (docs/spec/spec-recipes.md 3절). 숫자를 저장하지 않고 늘 재료에서 계산한다
// 레시피 1인분 = Σ(재료 그램 ÷ 식품 기준량 × 식품 성분) ÷ 몇 인분
// 그램이나 식품이 빈 재료는 빠지고, 몇 개가 계산됐는지를 같이 돌려준다 (화면이 "재료 5개 중 3개"로 보인다)
import { and, inArray, isNull } from 'drizzle-orm'
import type { Exec } from './client.ts'
import { foods } from './tables/portal/foods.ts'
import { recipeIngredients } from './tables/parent/recipe-ingredients.ts'
import { recipes } from './tables/parent/recipes.ts'

export const NUTRIENTS = ['kcal', 'carbG', 'proteinG', 'fatG'] as const // 열량 + 3대 영양소 (정한 것 3)
export type Nutrient = (typeof NUTRIENTS)[number]
export type Amounts = Record<Nutrient, number>

export type RecipeNutrition = {
  recipeId: number
  name: string
  servings: number
  perServing: Amounts
  counted: number // 계산에 들어간 재료 수
  total: number // 재료 수
  sources: string[] // 쓰인 식품의 원천 (mfds · manual)
}

const zero = (): Amounts => ({ kcal: 0, carbG: 0, proteinG: 0, fatG: 0 })
const round = (a: Amounts): Amounts => Object.fromEntries(NUTRIENTS.map((k) => [k, Math.round(a[k] * 10) / 10])) as Amounts

export async function recipeNutrition(db: Exec, ids: number[]): Promise<RecipeNutrition[]> {
  if (!ids.length) return []
  const rs = await db.select().from(recipes).where(and(inArray(recipes.id, ids), isNull(recipes.deletedAt)))
  const ings = await db
    .select()
    .from(recipeIngredients)
    .where(and(inArray(recipeIngredients.recipeId, ids), isNull(recipeIngredients.deletedAt)))
  const foodIds = [...new Set(ings.map((i) => i.foodId).filter((v): v is number => v != null))]
  const fs = foodIds.length ? await db.select().from(foods).where(inArray(foods.id, foodIds)) : []
  const foodOf = new Map(fs.map((f) => [f.id, f]))

  return rs.map((r) => {
    const mine = ings.filter((i) => i.recipeId === r.id)
    const sum = zero()
    const sources = new Set<string>()
    let counted = 0
    for (const i of mine) {
      const f = i.foodId != null ? foodOf.get(i.foodId) : undefined
      // 지운 식품도 계산에는 쓴다 (사본이 남아 있는 한 내 레시피는 망가지지 않는다 — 의존성 정책)
      if (!f || i.grams == null || !f.basisGrams) continue
      const ratio = i.grams / f.basisGrams
      for (const k of NUTRIENTS) sum[k] += (f[k] ?? 0) * ratio
      sources.add(f.source)
      counted++
    }
    const servings = Math.max(1, r.servings)
    const per = Object.fromEntries(NUTRIENTS.map((k) => [k, sum[k] / servings])) as Amounts
    return { recipeId: r.id, name: r.name, servings, perServing: round(per), counted, total: mine.length, sources: [...sources] }
  })
}

// 여러 레시피 1인분의 합 (끼니 · 하루)
export function sumOf(list: RecipeNutrition[]): Amounts {
  const s = zero()
  for (const r of list) for (const k of NUTRIENTS) s[k] += r.perServing[k]
  return round(s)
}
