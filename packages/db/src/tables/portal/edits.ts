// portal.edits: 포털 공통 표 가운데 키워드 게시판 표(keywords · links · keyword_links)를 고친 기록 (한 칸 = 한 줄)
// parent.edits와 같은 모양. 어느 표가 어느 기록 표에 남나는 tables/index.ts의 editLogOf가 정한다
// (portal.members · portal.foods는 지금까지처럼 부모 화면의 기록 parent.edits에 — 옮기지 않았다)
import { integer, json, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const portalEdits = portal.table('edits', {
  id: serial('id').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  table: text('table').notNull(), // 'portal.keywords' 처럼 이름 공간까지
  rowId: integer('row_id').notNull(),
  field: text('field').notNull(), // '(new)' = 새 줄 · '(trash)' · '(restore)'
  before: json('before'),
  after: json('after'),
})
