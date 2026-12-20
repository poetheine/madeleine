// portal.local_services: 내 로컬 서비스 등록 (이슈 #120, docs/spec/spec-services-db.md 2-1 · 4-1 · 4-3절). DB가 원본, ~/.gliam/services.json은 저장할 때마다 내보내는 사본
// portal.local_mine: 등록 파일의 mine — "내 것으로 보이는" 프로세스 이름 목록 (정할 것 13 (가)). 서비스 줄이 아니라 따로 작은 목록
// 꼴은 apps/core-api/src/services/types.ts의 ServiceEntry와 맞춘다 (칸을 고치면 둘 다). 박힌 줄은 여기 없다 — 코드 상수 (4-1절)
// 보안 (docs/security/security-services-db.md 6절):
// - S2: 데이터 길(DATA_TABLES · EDIT_LOGS · 페이지 스키마 · 휴지통) 밖. 읽기 · 쓰기는 이 기능의 전용 함수에서만
// - S3: 만드는 마이그레이션에서 code 계정의 SELECT를 거둔다 (0003의 기본 권한 때문에 손으로 REVOKE). 표를 다시 만들면 다시
// - S5: DB 줄도 믿지 않는다 — 읽은 줄은 API가 entryOf로 다시 검사. 아래 check는 그 앞의 마지막 울타리 (가능한 만큼만)
// - S13: id는 portal.edits의 row_id. 이력에 cmd · cwd · env 값은 남기지 않는다 (지문 · 열쇠 이름만 — 쓰기 길, 걸음 ④)
import { sql } from 'drizzle-orm'
import { check, integer, jsonb, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { SERVICE_KINDS, type ServiceKind } from '../../../../../schemas/service-kinds.ts'
import { portal } from './members.ts'

type Os = 'darwin' | 'win32'

export const localServices = portal.table(
  'local_services',
  {
    id: serial('id').primaryKey(), // 이력(portal.edits)의 row_id
    name: text('name').notNull(), // 열쇠 — SERVICE_NAME_RE, Windows 예약 이름 안 됨. 바꾸지 않는다 (바꾸기 = 새 줄 + 옛 줄 지우기)
    label: text('label'), // 화면에만 보일 이름 1 ~ 60자 (없으면 name). 제어 · 방향 글자 검사는 서버 (labelOf)
    port: integer('port').notNull(), // 1 ~ 65535, 겹치지 않음. 박힌 줄 포트 거절은 서버 (S6)
    cwd: text('cwd').notNull(), // ~ 허용, 1 ~ 1024자. 응답에는 싣지 않는다
    cmd: jsonb('cmd').$type<Partial<Record<Os, string[]>>>().notNull().default({}), // OS마다 실행 파일 + 인자 (인자마다 칸)
    health: text('health'), // 등록 포트 위의 경로 (/ 로 시작, HEALTH_RE는 서버)
    env: jsonb('env').$type<Record<string, string>>(), // 열쇠 규칙(envKeyProblem) · 값 4 KB는 서버
    autostart: jsonb('autostart').$type<Partial<Record<Os, string>>>(),
    note: text('note').notNull().default(''), // 무엇에 쓰는 서비스인지 한 줄, 200자까지 (S17 — 글자 규칙은 서버)
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    kind: text('kind').$type<ServiceKind>().notNull().default('etc'), // 구분 (#151, 낱말은 schemas/service-kinds.ts). 고르지 않은 줄은 etc
    version: integer('version').notNull().default(1), // 409용 — 고치기 · 지우기는 where id = ? and version = ? (S9)
  },
  (t) => [
    uniqueIndex('local_services_name_unique').on(t.name),
    uniqueIndex('local_services_port_unique').on(t.port),
    check('local_services_name_rule', sql`"name" ~ '^[a-z0-9][a-z0-9-]{0,40}$' and "name" !~ '^(con|prn|aux|nul|com[1-9]|lpt[1-9])$'`),
    check('local_services_label_len', sql`"label" is null or char_length("label") between 1 and 60`),
    check('local_services_port_range', sql`"port" between 1 and 65535`),
    check('local_services_cwd_len', sql`char_length("cwd") between 1 and 1024`),
    check('local_services_cmd_object', sql`jsonb_typeof("cmd") = 'object'`),
    check('local_services_health_path', sql`"health" is null or ("health" like '/%' and char_length("health") <= 256)`),
    check('local_services_env_object', sql`"env" is null or jsonb_typeof("env") = 'object'`),
    check('local_services_autostart_object', sql`"autostart" is null or jsonb_typeof("autostart") = 'object'`),
    check('local_services_note_len', sql`char_length("note") <= 200`),
    check('local_services_kind_word', sql.raw(`"kind" in (${SERVICE_KINDS.map((k) => `'${k}'`).join(', ')})`)),
    check('local_services_version_min', sql`"version" >= 1`),
  ],
)

// mine: 프로세스 이름 하나에 한 줄 (MINE_RE). 서버는 소문자로 맞춰 쓴다
export const localMine = portal.table(
  'local_mine',
  {
    id: serial('id').primaryKey(), // 이력의 row_id
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('local_mine_name_unique').on(t.name),
    check('local_mine_name_rule', sql`"name" ~ '^[A-Za-z0-9._+-]{1,40}$'`),
  ],
)

// portal.local_builtin_overrides: 박힌 줄 덮어쓰기 (#120 걸음 ④-나, 명세 4-4 · 4-5절 정할 것 20 · 21 · 24 · 28, security-services-db.md 12절 S20 · S21).
// 코드의 박힌 줄(두 사이트의 화면 · API, 문서 사이트)이 기본값이고, 여기 줄이 있으면 바꾼 칸만 그것을 쓴다. 줄 없음 = 기본값 (`기본값으로` = 줄 지우기).
// - key: 고정 열쇠 다섯 가운데 하나 (apps/core-api/src/services/builtins.ts BUILTIN_KEYS와 같게). PostgreSQL · 모르는 열쇠는 check가 거절 (S20 세 곳 가운데 DB)
// - 이름 · 포트 · health · autostart 칸은 없다 — 코드 고정 (정할 것 20)
// - local_services와 따로 둔 까닭: 그 표의 port not null · 포트 유일 · 이름 규칙이 덮어쓰기 줄을 담지 못한다 (정할 것 28)
// - S2 · S3과 같게: 데이터 길(DATA_TABLES) 밖, 만드는 마이그레이션에서 code 계정의 권한을 거둔다 (손으로 REVOKE)
// - 칸 검사(인자 · env 열쇠 · 글자 규칙)는 서버가 늘 다시 한다 (S5) — 아래 check는 마지막 울타리
export const BUILTIN_OVERRIDE_KEYS = ['builtin.author-web', 'builtin.author-api', 'builtin.team-web', 'builtin.team-api', 'builtin.docs'] as const

export const localBuiltinOverrides = portal.table(
  'local_builtin_overrides',
  {
    id: serial('id').primaryKey(), // 이력(portal.edits)의 row_id
    key: text('key').notNull(),
    label: text('label'), // 보이는 이름 (없으면 기본값)
    cwd: text('cwd'),
    cmd: jsonb('cmd').$type<Partial<Record<Os, string[]>>>(), // 덮는 OS만
    env: jsonb('env').$type<Record<string, string>>(), // 통째로 (기본값 env는 없음)
    note: text('note'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1), // 409용 (S9와 같은 꼴)
  },
  (t) => [
    uniqueIndex('local_builtin_overrides_key_unique').on(t.key),
    check('local_builtin_overrides_key_rule', sql`"key" in ('builtin.author-web', 'builtin.author-api', 'builtin.team-web', 'builtin.team-api', 'builtin.docs')`),
    check('local_builtin_overrides_label_len', sql`"label" is null or char_length("label") between 1 and 60`),
    check('local_builtin_overrides_cwd_len', sql`"cwd" is null or char_length("cwd") between 1 and 1024`),
    check('local_builtin_overrides_cmd_object', sql`"cmd" is null or jsonb_typeof("cmd") = 'object'`),
    check('local_builtin_overrides_env_object', sql`"env" is null or jsonb_typeof("env") = 'object'`),
    check('local_builtin_overrides_note_len', sql`"note" is null or char_length("note") between 1 and 200`),
    check('local_builtin_overrides_not_empty', sql`num_nonnulls("label", "cwd", "cmd", "env", "note") > 0`),
    check('local_builtin_overrides_version_min', sql`"version" >= 1`),
  ],
)
