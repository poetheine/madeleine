// parent.recipe_ingredients: 레시피의 재료. 그램 · 식품이 있어야 영양에 들어간다 (docs/spec/spec-recipes.md 3절)
import { integer, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { parent } from './schema.ts'

export const recipeIngredients = parent.table('recipe_ingredients', {
  id: serial('id').primaryKey(),
  recipeId: integer('recipe_id').notNull(), // parent.recipes.id
  name: text('name').notNull(),
  qty: text('qty').notNull().default(''), // 보이는 양 ("1모", "한 줌")
  grams: integer('grams'), // 계산용 그램 (비면 영양에서 빠짐)
  foodId: integer('food_id'), // portal.foods.id (비면 영양에서 빠짐)
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
