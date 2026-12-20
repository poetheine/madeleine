// portal.keyword_links: 키워드 ↔ 링크 (여럿 대 여럿, docs/plan/plan-ceo-keyword-board.md 5-5절)
// 데이터 길(GET/POST/PATCH /api/data/:table)이 정수 id를 가정해 이 표에도 id를 둔다
// role: home(대표 홈페이지) · repo(GitHub 저장소) · nav(사이트 내비게이션 — under = 어느 home 줄 아래) · saved(저장한 링크)
import { integer, serial, text } from 'drizzle-orm/pg-core'
import { keywords } from './keywords.ts'
import { links } from './links.ts'
import { portal } from './members.ts'

export const keywordLinks = portal.table('keyword_links', {
  id: serial('id').primaryKey(),
  keywordId: integer('keyword_id')
    .notNull()
    .references(() => keywords.id),
  linkId: integer('link_id')
    .notNull()
    .references(() => links.id),
  role: text('role').notNull().default('saved'), // home · repo · nav · saved
  under: integer('under'), // nav일 때: 어느 home 줄(이 표의 id) 아래
  position: integer('position').notNull().default(0), // 같은 키워드 · 같은 역할 안의 차례
})
