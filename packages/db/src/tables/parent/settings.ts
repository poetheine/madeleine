// parent.settings: 부모 설정 한 줄 (id = 1). 페르소나 스키마의 settings 칸(role · areas)과 같은 이름
import { integer, text, timestamp } from 'drizzle-orm/pg-core'
import { parent } from './schema.ts'

export const settings = parent.table('settings', {
  id: integer('id').primaryKey().default(1),
  role: text('role'), // mom · dad · null(정하지 않음 → "부모")
  areas: text('areas').array().notNull().default(['meals', 'kids', 'health', 'budget', 'house']),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
