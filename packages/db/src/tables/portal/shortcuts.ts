// portal.shortcuts: 단축키 Cue (이슈 #116 덩이 2, docs/plan/plan-cue-store.md 4-3절 · 11-1 정한 것 6 · 7 · 8)
// 한 줄 = 앱 하나 · 운영체제 하나의 단축키 하나. Cue로 읽는 꼴은 src/cue.ts의 toCue
// - keys: 누름마다 한 칸, 서버 규칙(src/shortcuts.ts)이 normalizeKeys로 다듬은 값만 저장 (security-cue-store.md C11)
// - app_key: normalizeTerm(app) — 서버가 쓴다, 화면이 보낸 값은 믿지 않는다. 같은 앱 · 같은 운영체제 · 같은 키면 한 줄 (휴지통 줄도 자리를 지킴 — 키워드와 같음)
// - code 계정(Claude Code의 psql)은 이 표를 읽는다 (0003의 기본 권한)
// - 아래 check는 서버 규칙 뒤의 마지막 울타리 (길이는 코드 포인트 — char_length, C13)
import { sql } from 'drizzle-orm'
import { check, integer, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const shortcuts = portal.table(
  'shortcuts',
  {
    id: serial('id').primaryKey(),
    app: text('app').notNull(), // 어느 앱 — "Mock Editor" 처럼 글, 50자까지
    appKey: text('app_key').notNull(), // 같게 보는 규칙을 거친 app (서버가 씀)
    keys: text('keys').array().notNull(), // ["Shift+Cmd+P"] · 이어 누름은 칸 여럿 (1 ~ 4)
    os: text('os').notNull().default('mac'), // mac · windows · any
    action: text('action').notNull(), // 무엇을 하나 — Cue의 이름, 200자까지
    note: text('note').notNull().default(''), // 덧붙임, 500자까지
    lens: text('lens').array().notNull().default([]), // 보이는 페르소나 id. 비면 모두
    labelIds: integer('label_ids').array().notNull().default([]), // 붙은 레이블 id (portal.labels)
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 휴지통
  },
  (t) => [
    uniqueIndex('shortcuts_app_os_keys_unique').on(t.appKey, t.os, t.keys),
    check('shortcuts_app_len', sql`char_length("app") between 1 and 50`),
    check('shortcuts_app_key_len', sql`char_length("app_key") >= 1`), // NFKC가 글을 늘릴 수 있어(합자 등) 상한은 app 칸에만
    check('shortcuts_keys_count', sql`cardinality("keys") between 1 and 4`),
    check('shortcuts_os_rule', sql`"os" in ('mac', 'windows', 'any')`),
    check('shortcuts_action_len', sql`char_length("action") between 1 and 200`),
    check('shortcuts_note_len', sql`char_length("note") <= 500`),
  ],
)
