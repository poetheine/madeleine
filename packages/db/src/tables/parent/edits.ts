// parent.edits: 부모 화면에서 고친 기록 (한 칸 = 한 줄). portal.members를 부모 화면에서 고쳐도 여기에 남는다
import { integer, json, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { parent } from './schema.ts'

export const edits = parent.table('edits', {
  id: serial('id').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  table: text('table').notNull(), // 'parent.meals' 처럼 이름 공간까지
  rowId: integer('row_id').notNull(),
  field: text('field').notNull(), // '(new)' = 새 줄
  before: json('before'),
  after: json('after'),
})
