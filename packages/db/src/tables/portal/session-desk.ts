// 세션 폴더의 표 셋 (이슈 #138, docs/plan/plan-persona-sessions.md 4-5절 · docs/security/security-session-folders.md SF3 · SF6).
//   portal.session_folders  사용자가 만든 폴더
//   portal.session_repos    저장소마다 새 세션이 들어갈 폴더
//   portal.session_marks    세션마다 사용자가 바꾼 것 (따로 옮긴 폴더 · Archived)
// 지킬 것:
// - 데이터 길 밖: tables/index.ts에서 내보내기만 — DATA_TABLES · EDIT_LOGS · 페이지 스키마 · 휴지통에 넣지 않는다. 읽기 · 쓰기는 전용 함수(src/session-desk.ts)에서만
// - portal.edits에 이 기능의 줄을 남기지 않는다 — code 계정이 폴더 이름을 거기서 읽게 된다
// - code 계정은 셋 다 못 읽는다: 만드는 마이그레이션에서 손으로 REVOKE (0003의 기본 권한 때문). 표를 다시 만들면 다시. 시퀀스는 만들지 않는다
// - 세션 글 · 세션 이름은 담지 않는다. 처음에는 비어 있다 — 폴더는 사용자가 화면에서 만든다
// - 꼴은 src/session-desk-rules.ts와 같게 — 아래 check는 마지막 울타리
import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const sessionFolders = portal.table(
  'session_folders',
  {
    id: text('id').primaryKey(), // 사용자가 적은 것이나 뽑은 16진수. 바꾸지 않고, 지운 뒤에도 줄이 남아 다시 쓰이지 않는다
    name: text('name').notNull(),
    persona: text('persona'), // 비면 페르소나 없음
    position: integer('position').notNull(), // 만든 순서
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 지운 때. 비면 살아 있음
  },
  (t) => [
    uniqueIndex('session_folders_name_unique').on(t.name).where(sql`"deleted_at" is null`), // 살아 있는 폴더 사이에서만
    check('session_folders_id_rule', sql`("id" ~ '^[a-z][a-z0-9-]{0,23}$' or "id" ~ '^[0-9a-f]{2,3}$') and "id" not in ('manage', 'settings', 'new', 'archived')`),
    // 글자 범위는 app-links.ts의 BAD_RANGES와 같음 (NUL은 PostgreSQL이 받지 않는다)
    check(
      'session_folders_name_rule',
      sql`char_length("name") between 1 and 40 and "name" is nfc normalized and "name" !~ '[\\u0001-\\u001f\\u007f-\\u00a0\\u1680\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u206f\\u3000\\ufeff]' and "name" !~ '^ | $'`,
    ),
    check('session_folders_persona_rule', sql`"persona" is null or "persona" ~ '^[a-z0-9-]{1,40}$'`),
  ],
)

export const sessionRepos = portal.table(
  'session_repos',
  {
    name: text('name').primaryKey(), // 세션 자리의 이름 (이 판은 common/roots.ts TERMINAL_ROOTS의 열쇠, 받은 사람의 판은 config.json의 이름). 줄이 없으면 폴더 없음 + 목록에 있음
    folder: text('folder').references(() => sessionFolders.id),
    listed: boolean('listed').notNull().default(true), // false = 목록에서 뺌 (다음 조각)
    // 기록 폴더 이름 — 화면에서 더한 저장소만 (다음 조각, SF15 ~ SF21). 맥의 사용자 이름이 들어 있을 수 있다.
    // 지금 코드는 이 칸을 쓰지도 읽지도 않는다. 어느 응답 · 오류 · 기록에도 싣지 않는다
    recordDir: text('record_dir'),
  },
  () => [
    check('session_repos_name_rule', sql`"name" ~ '^[A-Za-z0-9-]{1,80}$'`), // 세션 자리의 이름 꼴과 같다 (session-places.ts SESSION_ROOT_NAME — config.json의 이름 · "all"이 지은 이름)
    check('session_repos_record_dir_rule', sql`"record_dir" is null or "record_dir" ~ '^[A-Za-z0-9-]{1,255}$'`),
  ],
)

export const sessionMarks = portal.table(
  'session_marks',
  {
    root: text('root').notNull(), // 저장소의 등록 이름. session_repos에 줄이 없어도 된다
    sessionId: text('session_id').notNull(),
    folder: text('folder').references(() => sessionFolders.id), // 따로 옮긴 폴더. 비면 저장소를 따름
    state: text('state').$type<'live' | 'archived'>().notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }), // 보관한 때 (서버 시계)
  },
  (t) => [
    primaryKey({ columns: [t.root, t.sessionId] }),
    index('session_marks_folder').on(t.folder),
    check('session_marks_root_rule', sql`"root" ~ '^[A-Za-z0-9-]{1,80}$'`), // session_repos.name과 같은 꼴
    check('session_marks_session_id_rule', sql`"session_id" ~ '^[A-Za-z0-9-]{1,80}$'`),
    check('session_marks_state_known', sql`"state" in ('live', 'archived')`),
    check('session_marks_archived_at', sql`("state" = 'archived') = ("archived_at" is not null)`),
    check('session_marks_not_default', sql`"state" = 'archived' or "folder" is not null`), // 기본값과 같아진 표시는 지운다
  ],
)
