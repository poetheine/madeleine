// portal.links: 링크 (docs/plan/plan-ceo-keyword-board.md 5-5절). 같은 주소는 한 줄 — 키워드 여럿에 붙는다 (portal.keyword_links)
// 즐겨찾기(#33) · 북마크 들이기(#24)도 이 표를 같이 쓴다 (정한 것 2)
// origin: hand = 손으로 붙여 넣음 · fetched = 가져옴(다음 판, fetched_at이 사본의 때)
import { integer, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const links = portal.table(
  'links',
  {
    id: serial('id').primaryKey(),
    url: text('url').notNull(), // http · https만 (서버가 막음, src/keywords.ts)
    label: text('label').notNull().default(''), // 링크 이름 (화면 글 "이름") — 레이블(labelIds)이 아니다
    origin: text('origin').notNull().default('hand'), // hand · fetched
    labelIds: integer('label_ids').array().notNull().default([]), // 붙은 레이블 id (portal.labels). 이름 칸 label과 다르다 (plan-labels.md 10절 · 정한 것 7)
    situationIds: text('situation_ids').array().notNull().default([]), // 담긴 상황 id. 파일이 없는 id도 남아 있을 수 있다. 화면의 칸이 아니다 (security-situations.md SI3)
    // Cue 공통 칸 셋 (#116 덩이 2, plan-cue-store.md 정한 것 4 (가)): 더하기만 — 옛 줄은 기본값, 옛 코드는 없는 칸 길(data.ts selectLive)로 돈다
    note: text('note').notNull().default(''), // 메모
    lens: text('lens').array().notNull().default([]), // 보이는 페르소나 id. 비면 지금 규칙(붙은 키워드의 렌즈, 아무 키워드에도 안 붙었으면 모두)
    fetchedAt: timestamp('fetched_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(), // 고친 때 (#116 — Cue 모음 차례). 옛 줄은 마이그레이션 때의 지금
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 휴지통 (다른 키워드에 붙어 있으면 남긴다 — 덩이 3)
  },
  (t) => [uniqueIndex('links_url_unique').on(t.url)],
)
