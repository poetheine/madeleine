// portal.memos: 메모 (이슈 #170, docs/plan/plan-memo-cue.md 4-1절, docs/security/security-memos.md). 화면이 브라우저에 먼저 남긴 글을 뒤에서 옮겨 둔다.
// 지킬 것:
// - 데이터 길 밖: tables/index.ts에서 내보내기만 한다. 읽기 · 쓰기는 전용 함수(src/memos.ts)와 전용 길(/api/memos)에서만, portal.edits에 남기지 않는다 (M2)
// - code 계정은 못 읽는다: 만드는 마이그레이션(0019) 끝에서 손으로 거둔다. 표를 다시 만들거나 이 표를 읽는 보기를 만들면 다시 (M1)
// - 아래 check는 마지막 울타리다. 걸리면 DB가 그 줄을 제 기록에 적으므로 src/memo-rules.ts가 앞에서 모두 거른다 (M5)
import { sql } from 'drizzle-orm'
import { check, integer, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const memos = portal.table(
  'memos',
  {
    id: serial('id').primaryKey(), // memo:12의 12
    uid: uuid('uid').notNull().unique(), // 브라우저가 만든 이름. 두 번 보내도 한 줄인 까닭
    persona: text('persona'), // 누구의 메모인가. 비면 공통 메모
    text: text('text').notNull(), // 친 그대로 (앞뒤 빈칸 · 줄바꿈 포함)
    rev: integer('rev').notNull().default(1), // 고치거나 되살릴 때마다 하나씩. 먼저 고친 것이 있는지 가린다
    origin: text('origin').notNull().default('hand'), // 내가 친 글 · 받은 글. 화면이 정하지 않는다
    labelIds: integer('label_ids').array().notNull().default([]), // 붙은 레이블 id (portal.labels)
    situationIds: text('situation_ids').array().notNull().default([]), // 담긴 상황 id. 파일이 없는 id도 남아 있을 수 있다. 화면의 칸이 아니다 (security-situations.md SI3)
    made: text('made').array().notNull().default([]), // 여기서 만든 것 (link:40)
    homeAt: timestamp('home_at', { withTimezone: true }), // 홈에 둔 때
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(), // 브라우저가 적은 때
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 휴지통
  },
  () => [
    check('memos_persona_rule', sql`"persona" ~ '^[a-z][a-z0-9-]{0,31}$'`),
    check('memos_text_len', sql`char_length("text") between 1 and 100000`),
    check('memos_rev_min', sql`"rev" >= 1`),
    check('memos_origin_known', sql`"origin" in ('hand', 'received')`),
    check('memos_made_max', sql`cardinality("made") <= 20`),
  ],
)
