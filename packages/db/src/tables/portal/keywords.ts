// portal.keywords: 키워드 게시판의 줄 하나 = 키워드 하나 (docs/plan/plan-ceo-keyword-board.md 5-5절)
// 포털 공통 저장 + 줄마다 렌즈(lens, 비면 모든 페르소나). 화면은 CEO에 먼저 (정한 것 3)
// term_key = 같게 보는 규칙(NFKC · 빈칸 · 소문자)을 거친 term. 서버가 쓴다 — 화면이 보낸 값을 믿지 않는다 (src/keywords.ts)
import { integer, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const keywords = portal.table(
  'keywords',
  {
    id: serial('id').primaryKey(),
    term: text('term').notNull(), // 낱말 하나든 문장 하나든 (200자까지 — 서버가 막음)
    termKey: text('term_key').notNull(), // 같은 키워드를 막는 유일 색인 (지운 줄도 자리를 지킨다 — 휴지통에서 되살리면 그대로)
    expansion: text('expansion').notNull().default(''), // 풀어 쓴 말 (DMN → Default Mode Network). 손으로만
    searchWith: text('search_with').notNull().default(''), // 검색에 덧붙일 말 (Orca → stablyai)
    aliases: text('aliases').array().notNull().default([]), // 변형 (디엠엔). 대소문자 · 빈칸 차이는 넣지 않는다
    note: text('note').notNull().default(''), // 한 줄 메모
    lens: text('lens').array().notNull().default([]), // 보이는 페르소나 id. 비면 모두
    labelIds: integer('label_ids').array().notNull().default([]), // 붙은 레이블 id (portal.labels, 겹침 없이 작은 수부터 — 서버가 정리). 렌즈와 따로 (plan-labels.md 10절)
    situationIds: text('situation_ids').array().notNull().default([]), // 담긴 상황 id. 파일이 없는 id도 남아 있을 수 있다. 화면의 칸이 아니다 (security-situations.md SI3)
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 휴지통
  },
  (t) => [uniqueIndex('keywords_term_key_unique').on(t.termKey)],
)
