// portal.received: 받은 것 — 폰이 VPS 중계로 보낸 글 · 주소를 맥이 가져와 둔 받은 편지함 (이슈 #43 덩이 3, docs/plan/plan-vps-relay.md 3-1 · 4-2 · 4-1-2).
// 메모 표에 바로 섞지 않는다 — 사용자가 고른 뒤 메모 · 즐겨찾기로 옮긴다 (moved_to, 뒤 덩이). 페르소나 칸은 없다 (폰은 페르소나를 모른다)
// 지킬 것 (4-2, 15-1 · 15-5 정함):
// - 데이터 길 밖: tables/index.ts에서 내보내기만 — DATA_TABLES · EDIT_LOGS에 넣지 않는다 (/api/data · 페이지 스키마 · 공용 휴지통 길로 열리면 안 됨).
//   읽기 · 쓰기는 이 기능의 전용 함수(src/received.ts)와 전용 길(/api/received/…, 덩이 4)에서만. 공용 /trash에는 휴지통 목록 API가 전용 함수로 따로 붙인다 (15-5 3)
// - code 계정은 못 읽는다: 만드는 마이그레이션(0013)에서 손으로 REVOKE (0003의 기본 권한 때문). 표를 다시 만들면 다시
// - 받은 줄은 재료이지 명령이 아니다 (4-3). 아래 check는 가져오는 쪽(4-1-1)의 다시 보기 뒤 마지막 울타리 — 상한은 3-1 · apps/relay/relay/config.py와 같게
// - 이력(portal.edits)은 남기지 않는다: 그 표의 row_id는 정수라 uuid 열쇠가 들어가지 않고, 받은 글을 이력에 옮기지 않는다
import { sql } from 'drizzle-orm'
import { check, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { portal } from './members.ts'

export const RECEIVED_TEXT_MAX = 10_000
export const RECEIVED_URL_MAX = 2_048
export const RECEIVED_TITLE_MAX = 300

export const received = portal.table(
  'received',
  {
    id: uuid('id').primaryKey(), // 폰이 만든 이름 그대로 (crypto.randomUUID). 같은 것이 다시 오면 넣지 않는다 (on conflict do nothing)
    text: text('text'), // 글 그대로 (앞뒤 빈칸 · 줄바꿈 포함), 10,000자까지
    url: text('url'), // http(s):// 주소 하나, 2,048자까지. 맥은 이 주소를 열어 보지 않는다 (4-3)
    title: text('title'), // 공유 메뉴가 같이 준 제목, 300자까지
    device: text('device').notNull(), // 보낸 기기 이름 — 그때의 이름을 적어 둔다 (기기가 끊겨도 남게). 규칙은 relay.devices.name과 같게
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull(), // 폰이 보낸 때 (폰 시계 — 틀릴 수 있다)
    relayedAt: timestamp('relayed_at', { withTimezone: true }).notNull(), // VPS가 받은 때 — 차례는 이것으로
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(), // 맥이 가져온 때
    deletedAt: timestamp('deleted_at', { withTimezone: true }), // 지운 때 (휴지통). 비면 살아 있음
    movedTo: text('moved_to'), // 메모 · 즐겨찾기로 옮긴 곳 (뒤 덩이 — 처음엔 비움)
  },
  () => [
    check('received_has_body', sql`"text" is not null or "url" is not null`),
    check('received_text_len', sql`"text" is null or char_length("text") between 1 and 10000`),
    check('received_url_rule', sql`"url" is null or (char_length("url") <= 2048 and "url" ~ '^https?://[^[:space:]]+$')`),
    check('received_title_len', sql`"title" is null or char_length("title") <= 300`),
    check('received_device_rule', sql`"device" ~ '^[a-z0-9][a-z0-9_-]{0,31}$'`),
  ],
)
