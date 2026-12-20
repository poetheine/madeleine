// parent.shopping: 장보기 (영역 "식단"). 산 날이 비면 살 것
import { date, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { parent } from './schema.ts'

export const shopping = parent.table('shopping', {
  id: serial('id').primaryKey(),
  item: text('item').notNull(),
  qty: text('qty').notNull().default(''),
  boughtOn: date('bought_on', { mode: 'string' }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // 지운 때 (휴지통). 비면 살아 있음
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
