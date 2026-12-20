// portal.members: 포털 공통 구성원 (docs/spec/spec-parent-data.md 3 · 11절)
// 기록 속의 사람 (아이 · 배우자 · 나). 계정이 없어도 된다. 나중에 회원 계정과 이어진다 (로드맵 5-1)
import { integer, pgSchema, serial, text, timestamp } from 'drizzle-orm/pg-core'

export const portal = pgSchema('portal')

export const members = portal.table('members', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(), // 이름 · 별칭
  relation: text('relation').notNull().default('child'), // me · spouse · child · other
  birthYear: integer('birth_year'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // 지운 때 (휴지통). 비면 살아 있음
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
