// portal.place_notes: 자리 메모 Cue — 무엇이 어디에 있나 (이슈 #116 덩이 2, docs/plan/plan-cue-store.md 4-3 · 4-5절, docs/security/security-cue-store.md)
// 키워드 · 링크와 같은 보통 Cue다 (plan-cue-store.md 11-6의 26 (나)): code 계정(Claude Code의 psql)이 읽고(0014가 거둔 것을 0015가 돌려줌),
// 고친 기록에 값이 남고, 두 사이트의 API가 모두 낸다. 그래서 귀중품 · 열쇠 · 서류의 자리는 적지 않는다 (민감 정보 정책은 따로). 지킬 것:
// - C14: 규칙 · 오류 글에 값을 넣지 않는다 (src/place-notes.ts)
// - where는 글이다 — 고리로 만들지 않는다 (C15, 화면). 유일 색인 없음 (같은 것이 두 곳에 있을 수 있다)
import { sql } from 'drizzle-orm'
import { check, integer, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const placeNotes = portal.table(
  'place_notes',
  {
    id: serial('id').primaryKey(),
    what: text('what').notNull(), // 무엇 — Cue의 이름, 200자까지 (한 줄)
    where: text('where').notNull(), // 어디 — 500자까지 (여러 줄). 주소가 아니라 글
    note: text('note').notNull().default(''), // 메모, 500자까지 (여러 줄)
    lens: text('lens').array().notNull().default([]), // 보이는 페르소나 id. 비면 모두
    labelIds: integer('label_ids').array().notNull().default([]), // 붙은 레이블 id (portal.labels)
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 휴지통
  },
  () => [
    check('place_notes_what_len', sql`char_length("what") between 1 and 200`),
    check('place_notes_where_len', sql`char_length("where") between 1 and 500`),
    check('place_notes_note_len', sql`char_length("note") <= 500`),
  ],
)
