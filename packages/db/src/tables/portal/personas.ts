// portal.personas: 내 페르소나 고름 (docs/spec/spec-persona-admin.md 3절). 정의는 코드 · schemas/personas에, 여기는 켬 · 순서만
// 줄이 없는 페르소나 = 켬, 정의 순서 뒤. 회원 · 집이 생기면 회원마다 (로드맵 5-1)
import { boolean, integer, text, timestamp } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const personaPrefs = portal.table('personas', {
  id: text('id').primaryKey(), // 페르소나 id (writer · trader · parent …)
  enabled: boolean('enabled').notNull().default(true), // 배지 메뉴에 보임
  position: integer('position').notNull().default(0), // 메뉴 순서
  isDefault: boolean('is_default').notNull().default(false), // 처음 들어올 때 열리는 페르소나 (하나뿐, 켜져 있어야 함)
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
