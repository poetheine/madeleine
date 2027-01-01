// portal.labels: 레이블 (docs/plan/plan-labels.md 5-1절, 이슈 #89). 사용자가 이름 · 색 · 설명을 정해 키워드 · 링크에 여러 개 붙이는 분류표
// 붙은 자리는 대상 표의 label_ids(integer[]) 칸 — 잇는 표 · 외래 키가 없다 (휴지통만 있고 진짜 지우기가 없어 id가 사라지지 않는다, 5-2절)
// name_key = 같게 보는 규칙(normalizeTerm)을 거친 name. 서버가 쓴다 (src/labels.ts). 휴지통 줄도 자리를 지킨다
// 쓰는 곳(scope)이 다른 둘은 서로 보이지 않는 두 목록이다: words = 키워드 · 링크, books = 책 (docs/plan/plan-bookshelf.md 15절, 이슈 #211). 이름은 같은 쪽에서만 하나다. 쓰는 곳은 만든 뒤 바꾸지 않는다
// 렌즈(lens, 어느 페르소나에서 보이나)와 다르다 — 레이블은 모든 페르소나에서 같은 목록
import { sql } from 'drizzle-orm'
import { check, integer, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const labels = portal.table(
  'labels',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(), // 보이는 이름 (50자까지 — 서버가 막음)
    nameKey: text('name_key').notNull(),
    color: text('color').notNull().default('gray'), // 정해 둔 열 개 이름 가운데 하나 (src/labels.ts LABEL_COLORS). hex를 받지 않는다
    description: text('description').notNull().default(''), // 200자까지
    scope: text('scope').notNull().default('words'), // words · books
    position: integer('position').notNull().default(0), // 설정 · 거르기 줄 · 칩의 차례 (order 끝점만 고침)
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 휴지통
  },
  (t) => [uniqueIndex('labels_scope_name_key_unique').on(t.scope, t.nameKey), check('labels_scope_known', sql`"scope" in ('words', 'books')`)],
)
