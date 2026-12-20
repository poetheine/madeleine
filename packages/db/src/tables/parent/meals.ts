// parent.meals: 식단 (영역 "식단"). 한 줄 = 하루의 끼니 하나
import { date, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { parent } from './schema.ts'

export const meals = parent.table('meals', {
  id: serial('id').primaryKey(),
  date: date('date', { mode: 'string' }).notNull(), // YYYY-MM-DD
  slot: text('slot').notNull(), // breakfast · lunch · dinner · snack
  menu: text('menu').notNull().default(''),
  who: text('who').array().notNull().default([]), // portal.members.id (글자로)
  note: text('note').notNull().default(''),
  recipes: text('recipes').array().notNull().default([]), // parent.recipes.id (글자로). 메뉴 글자 칸과 따로 — 레시피 없이도 쓸 수 있게 (docs/spec/spec-recipes.md)
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // 지운 때 (휴지통). 비면 살아 있음
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
