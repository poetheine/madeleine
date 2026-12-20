// portal.proposals: 제안 — 받은 것 한 건을 n8n 흐름에 물어 얻은 결과 (이슈 #125 덩이 2, docs/plan/plan-n8n-proposals.md 3절 · docs/security/security-n8n-proposals.md P4 ~ P6 · P25).
// 사용자가 받아들이면 링크 + 레이블이 된다. 받은 글은 여기에 다시 옮기지 않는다 — 화면은 received_id로 원본을 함께 읽는다
// 지킬 것 (받은 것과 같은 높이로 닫는다):
// - 데이터 길 밖: tables/index.ts에서 내보내기만 — DATA_TABLES · EDIT_LOGS에 넣지 않는다. 읽기 · 쓰기는 src/proposals.ts와 /api/received/proposals 아래 길에서만
// - code 계정은 표도 시퀀스도 못 읽는다: 만드는 마이그레이션(0016)에서 손으로 REVOKE 둘. 표를 다시 만들면 다시
// - 이 표의 고침은 portal.edits에 남기지 않는다 (때는 decided_at). applied에는 번호와 칸 이름만 — 주소 · 이름 · 메모 · 태그 글을 적지 않는다 (P6)
import { sql } from 'drizzle-orm'
import { check, integer, jsonb, serial, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'
import { received } from './received.ts'

export type ProposalState = 'open' | 'accepted' | 'dismissed'
export type TagFrom = 'text' | 'flow' // 글에 있던 태그 · 흐름의 규칙이 더한 태그
export type TagsBody = { tags: { name: string; from: TagFrom }[] }
// 받아들이며 실제로 바꾼 것 — 되돌리기에 쓴다. before · edit = 그 링크의 portal.edits 번호 (받아들이기 앞의 마지막 · 받아들인 뒤의 마지막, 없으면 0).
// cleared = 되살리며 옛 메모를 비운 기록의 번호 (옛 글은 그 기록의 before에 있다 — 여기에 옮기지 않는다)
export type Applied = { link: number; how: 'new' | 'restored' | 'had'; labels: number[]; fields: ('label' | 'note')[]; before: number; edit: number; cleared?: number }

export const proposals = portal.table(
  'proposals',
  {
    id: serial('id').primaryKey(),
    receivedId: uuid('received_id')
      .notNull()
      .references(() => received.id, { onDelete: 'cascade' }),
    flow: text('flow').notNull(), // 흐름 이름 = 파일 슬러그
    flowRev: integer('flow_rev').notNull(),
    run: text('run').notNull(), // n8n 실행 번호
    kind: text('kind').notNull(), // tags · link-card(덩이 7)
    body: jsonb('body').$type<TagsBody>().notNull(), // 종류마다 정한 꼴만 맥이 새로 지어 넣는다
    state: text('state').$type<ProposalState>().notNull().default('open'),
    applied: jsonb('applied').$type<Applied>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('proposals_received_flow_unique').on(t.receivedId, t.flow),
    check('proposals_state_known', sql`"state" in ('open', 'accepted', 'dismissed')`),
    check('proposals_kind_known', sql`"kind" in ('tags', 'link-card')`),
    check('proposals_run_rule', sql`"run" ~ '^[0-9]{1,20}$'`),
    check('proposals_body_size', sql`octet_length("body"::text) <= 8192`),
    check('proposals_applied_size', sql`"applied" is null or octet_length("applied"::text) <= 2048`),
  ],
)
