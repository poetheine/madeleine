// portal.foods: 식품 영양 성분 (포털 공통, docs/spec/spec-recipes.md 2절)
// 식약처 식품영양성분 DB에서 쓰는 식품만 사본으로 둔다 — 원천과 판을 적는다 (보류 큐 5번 의존성 정책: 원천이 바뀌거나 사라져도 내 계산은 그대로)
// 키가 오기 전에는 손으로 적은 식품 (source = 'manual')
import { doublePrecision, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const foods = portal.table('foods', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().default(''), // 식약처 식품 코드 (손으로 적으면 빈칸)
  name: text('name').notNull(),
  basisGrams: doublePrecision('basis_grams').notNull().default(100), // 기준량 (보통 100g)
  kcal: doublePrecision('kcal'),
  carbG: doublePrecision('carb_g'),
  proteinG: doublePrecision('protein_g'),
  fatG: doublePrecision('fat_g'),
  source: text('source').notNull().default('manual'), // mfds · manual
  sourceVersion: text('source_version').notNull().default(''), // 가져온 날 · DB 기준일
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
