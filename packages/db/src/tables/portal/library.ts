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
    labelIds: integer('label_ids').array().notNull().default([]), // 붙은 책 레이블 id (portal.labels), 붙인 차례대로. 살아 있는 첫째가 꽂을 선반
    situationIds: text('situation_ids').array().notNull().default([]), // 담긴 상황 id. 아직 쓰는 곳이 없고 화면의 칸이 아니다 (security-situations.md SI3)
    translator: text('translator').notNull().default(''), // 번역가. 여럿이면 쉼표로
    publisher: text('publisher').notNull().default(''), // 출판사
    exampleUrls: text('example_urls').array().notNull().default([]), // 예제 파일의 주소, 다섯까지. 서버는 읽지 않는다
    keywordIds: integer('keyword_ids').array().notNull().default([]), // 붙인 키워드 id, 스물까지. 아직 쓰는 곳이 없다
    coverColor: text('cover_color').notNull().default(''), // 바탕색 '#rrggbb' 소문자. '' = 제목에서 저절로
    inkColor: text('ink_color').notNull().default(''), // 글자색. '' = 바탕에 맞춰 저절로. 바탕색과 함께만 적는다
    isbn: text('isbn').notNull().default(''), // 978 · 979로 시작하는 13자리. 화면의 칸이 아니다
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
    check('library_translator_len', sql`char_length("translator") <= 200`),
    check('library_publisher_len', sql`char_length("publisher") <= 200`),
    check('library_example_urls_count', sql`cardinality("example_urls") <= 5`),
    check('library_example_urls_len', sql`char_length(coalesce("example_urls"[1], '')) <= 2000 and char_length(coalesce("example_urls"[2], '')) <= 2000 and char_length(coalesce("example_urls"[3], '')) <= 2000 and char_length(coalesce("example_urls"[4], '')) <= 2000 and char_length(coalesce("example_urls"[5], '')) <= 2000`),
    check('library_keyword_ids_count', sql`cardinality("keyword_ids") <= 20`),
    check('library_cover_color_shape', sql`"cover_color" ~ '^(#[0-9a-f]{6})?$'`),
    check('library_ink_color_shape', sql`"ink_color" ~ '^(#[0-9a-f]{6})?$'`),
    check('library_isbn_shape', sql`"isbn" ~ '^(97[89][0-9]{10})?$'`),
  ],
)
