// portal.library: 읽은 책과 읽는 중인 책 (이슈 #211, docs/spec/spec-bookshelf.md 3절). 한 줄이 책 한 권. 작가가 쓰는 책(writer.books)과는 다른 것이다.
// 노트의 글은 담지 않는다 — 주소(noteUrl)만. 규칙은 src/library.ts가 앞에서 보고, 아래 check는 둘째 벽이다. 달과 날이 있는 날인지, page가 pages를 넘는지는 그쪽만 본다
import { sql } from 'drizzle-orm'
import { check, integer, serial, text, timestamp } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const library = portal.table(
  'library',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    author: text('author').notNull().default(''),
    status: text('status').notNull().default('read'), // reading · read
    place: text('place').notNull().default(''), // 꽂힌 곳
    pages: integer('pages'),
    page: integer('page'), // 어디까지 읽었나. 다 읽어도 지우지 않는다
    finished: text('finished').notNull().default(''), // 2026 · 2026-05 · 2026-05-16 가운데 아는 만큼
    note: text('note').notNull().default(''), // 메모
    noteUrl: text('note_url').notNull().default(''), // 노트의 주소
    labelIds: integer('label_ids').array().notNull().default([]), // 붙은 레이블 id (portal.labels)
    situationIds: text('situation_ids').array().notNull().default([]), // 담긴 상황 id. 아직 쓰는 곳이 없고 화면의 칸이 아니다 (security-situations.md SI3)
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 휴지통
  },
  () => [
    check('library_title_len', sql`char_length("title") between 1 and 200`),
    check('library_author_len', sql`char_length("author") <= 200`),
    check('library_status_known', sql`"status" in ('reading', 'read')`),
    check('library_place_len', sql`char_length("place") <= 200`),
    check('library_pages_range', sql`"pages" between 1 and 99999`),
    check('library_page_range', sql`"page" between 0 and 99999`),
    check('library_finished_shape', sql`"finished" ~ '^([0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?)?$'`),
    check('library_note_len', sql`char_length("note") <= 500`),
    check('library_note_url_len', sql`char_length("note_url") <= 2000`),
  ],
)
