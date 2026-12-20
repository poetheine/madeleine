// neurolens DB · 작가 이름 공간(writer) 스키마 (명세 5절)
// 매니페스트 모양을 칸으로 옮긴다. 순서에 뜻이 있어서(작품 탭 순서 · 글 순서) position을 둔다.
// 꺼낼 때 원래 파일과 같게: keys = 원래 JSON의 칸 순서(없던 칸은 없는 채로), extra = 칸으로 두지 않은 값
// 안쪽 객체는 jsonb가 아니라 json: jsonb는 칸 순서를 다시 정렬해서 꺼낸 파일이 원래와 달라진다 (0001 마이그레이션)
import { sql } from 'drizzle-orm'
import { boolean, integer, json, pgSchema, primaryKey, serial, text, timestamp } from 'drizzle-orm/pg-core'

export const writer = pgSchema('writer')

const shape = {
  keys: text('keys').array().notNull(),
  extra: json('extra').$type<Record<string, unknown>>(),
}

export const books = writer.table('books', {
  id: text('id').primaryKey(),
  position: integer('position').notNull(), // books.json 순서
  title: text('title'),
  status: text('status'),
  version: text('version'),
  path: text('path'),
  manifest: text('manifest'),
  ...shape,
})

export const manifests = writer.table('manifests', {
  bookId: text('book_id')
    .primaryKey()
    .references(() => books.id, { onDelete: 'cascade' }),
  title: text('title'),
  credit: text('credit'),
  description: text('description'),
  source: json('source'),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
  sourceHash: text('source_hash').notNull(), // 들여온 파일의 sha256 (API가 파일과 견줌)
  ...shape,
})

export const groups = writer.table('groups', {
  id: serial('id').primaryKey(),
  bookId: text('book_id')
    .notNull()
    .references(() => books.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  title: text('title'),
  kind: text('kind'),
  slug: text('slug'),
  url: text('url'),
  include: boolean('include'),
  description: text('description'),
  ...shape,
})

export const posts = writer.table(
  'posts',
  {
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    groupId: integer('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    title: text('title'),
    episode: integer('episode'),
    brunch: json('brunch'), // { no, url, published, fileName, fixed } 그대로
    brunchNo: integer('brunch_no'), // 찾기 · 정렬용 (brunch에서 뽑음, 꺼낼 때는 쓰지 않음)
    published: timestamp('published', { withTimezone: true }), // 찾기 · 정렬용 (같음)
    file: text('file'),
    authorship: text('authorship'),
    authorshipHint: text('authorship_hint'),
    authorParts: text('author_parts').array(),
    aiMarked: boolean('ai_marked'),
    correction: json('correction'),
    checks: json('checks'),
    description: text('description'),
    ...shape,
  },
  (t) => [primaryKey({ columns: [t.bookId, t.key] })],
)

// 화면에서 고친 기록 (2단계, docs/spec/spec-gliam-forms.md 7절)
// target: 'post:<key>' | 'group:<slug>' · field: 'description' | 'checks.facts' | 'checks.metaphor' | 'include'
// settled: 파일(manifest.json)에 그 값이 들어간 것을 db:import가 확인했거나(filed), --force로 버렸을 때(dropped)
export const edits = writer.table('edits', {
  id: serial('id').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  bookId: text('book_id')
    .notNull()
    .references(() => books.id, { onDelete: 'cascade' }),
  target: text('target').notNull(),
  field: text('field').notNull(),
  before: json('before'),
  after: json('after'),
  settledAt: timestamp('settled_at', { withTimezone: true }),
  outcome: text('outcome'), // 'filed' | 'dropped'
})

// 잠김 여부는 칸으로 두지 않고 계산한다 (작가가 쓴 글을 지킨다: ai-draft가 아니고 교정 승인이 비면 잠김)
export const postLocks = writer.view('post_locks').as((qb) =>
  qb
    .select({
      bookId: posts.bookId,
      key: posts.key,
      locked: sql<boolean>`(coalesce(${posts.authorship}, '') <> 'ai-draft' and coalesce(${posts.correction}->>'approved', '') = '')`.as('locked'),
    })
    .from(posts),
)
