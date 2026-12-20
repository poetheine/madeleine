// parent.recipes: 레시피 (docs/spec/spec-recipes.md 2절). 내가 쓴 것 — 가져온 것도 나중에 같은 표에 사본으로
import { integer, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { parent } from './schema.ts'

export const recipes = parent.table('recipes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  servings: integer('servings').notNull().default(1), // 몇 인분 (영양 1인분 = 합 ÷ 이 값)
  steps: text('steps').notNull().default(''), // 만드는 법
  source: text('source').notNull().default(''), // 출처 (책 · 사이트 · 사람). 가져오기가 생기면 판까지
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
