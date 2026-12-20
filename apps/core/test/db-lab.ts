// DB 시험의 자리 둘 (docs/spec/spec-embedded-db.md): 같은 시험을 describe.each(LABS)로 두 DB에서 돌린다.
// - 내장 DB: 늘 돈다. 메모리에만 만들고 파일을 쓰지 않는다
// - 임시 PostgreSQL 클러스터: MADELEINE_TEST_PG_PORT(43900 ~ 43999만)를 준 때만. 띄우는 법은 received-db.test.ts 머리. 사용자의 클러스터 · DB에는 닿지 않는다.
//   DB 시험은 한 파일씩 돌린다(--no-file-parallelism) — 계정을 지우고 새로 만들기 때문이다
// 내장 DB에 없는 것 셋은 it.runIf(lab.server)로 PostgreSQL에서만 본다: 따로 들어오는 code 계정 · 함께 선 둘째 접속 · 걸린 문장을 DB가 끊는 것
import { readFileSync } from 'node:fs'
import { PGlite, types } from '../../../packages/db/node_modules/@electric-sql/pglite/dist/index.js'
import { connect } from '../../../packages/db/src/client'
import { addRoles, dbOf } from '../../../packages/db/src/embedded'
import { readEnv } from '../../../packages/db/src/env.ts'

export type Conn = ReturnType<typeof connect>
export type Lab = { name: string; server: boolean }

const PORT = Number(readEnv(process.env, 'TEST_PG_PORT') ?? '')
const HOST = readEnv(process.env, 'TEST_PG_HOST') ?? '127.0.0.1'
const LIVE = Number.isInteger(PORT) && PORT >= 43900 && PORT <= 43999
export const LABS: Lab[] = [{ name: '내장 DB', server: false }, ...(LIVE ? [{ name: '임시 PostgreSQL', server: true }] : [])]

const MIGRATIONS = new URL('../../../packages/db/migrations/', import.meta.url)
export const TAGS = (JSON.parse(readFileSync(new URL('meta/_journal.json', MIGRATIONS), 'utf8')) as { entries: { idx: number; tag: string }[] }).entries.sort((a, b) => a.idx - b.idx).map((e) => e.tag)
const statementsOf = (tag: string) =>
  readFileSync(new URL(`${tag}.sql`, MIGRATIONS), 'utf8')
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean)

// code · team은 PostgreSQL에서 따로 들어온 접속이다. 내장 DB에는 없다 (접속이 하나뿐)
export type LabDb = { owner: Conn; code: Conn | null; team: Conn | null; apply: (tags: string[]) => Promise<void>; drop: () => Promise<void> }

// connect()는 PG* 환경 변수를 읽는다. 시험 클러스터는 trust라 비밀번호는 쓰이지 않는다 — connect가 빈 값을 거절해서 자리만
function as(user: string, database: string, options?: Parameters<typeof connect>[0]): Conn {
  Object.assign(process.env, { PGHOST: HOST, PGPORT: String(PORT), PGUSER: user, PGDATABASE: database, PGPASSWORD: 'trust-unused' })
  return connect(options)
}

// postgres.js의 sql 가운데 시험이 쓰는 것만. 때는 글로 준다 (drizzle이 postgres.js의 읽는 법도 그렇게 바꿔 둔다)
function sqlOf(pg: PGlite): Conn['sql'] {
  const asText = Object.fromEntries([types.DATE, types.TIMESTAMP, types.TIMESTAMPTZ].map((t) => [t, (v: string) => v]))
  const sql = async (parts: TemplateStringsArray, ...values: unknown[]) => (await pg.query(parts.reduce((text, p, i) => `${text}$${i}${p}`), values, { parsers: asText })).rows
  return Object.assign(sql, { unsafe: (text: string) => pg.exec(text), end: () => pg.close() }) as unknown as Conn['sql']
}

export async function openLab(lab: Lab, name: string, { codeReadOnly = true } = {}): Promise<LabDb> {
  const runAll = (sql: Conn['sql']) => async (tags: string[]) => {
    for (const tag of tags) for (const s of statementsOf(tag)) await sql.unsafe(s)
  }
  if (!lab.server) {
    const pg = await PGlite.create()
    await addRoles(pg)
    const owner = { sql: sqlOf(pg), db: dbOf(pg) } as Conn
    return { owner, code: null, team: null, apply: runAll(owner.sql), drop: () => pg.close() }
  }
  // bootstrap.sql을 흉내 (비밀번호 없음). 남은 것이 있으면 지우고 새로
  const su = as('pgtest', 'postgres')
  await su.sql.unsafe(`DROP DATABASE IF EXISTS ${name}`)
  for (const role of ['code', 'neurolens']) {
    await su.sql.unsafe(`DROP ROLE IF EXISTS ${role}`)
    await su.sql.unsafe(`CREATE ROLE ${role} LOGIN`)
  }
  await su.sql.unsafe(`CREATE DATABASE ${name} OWNER neurolens ENCODING 'UTF8' TEMPLATE template0`)
  await su.sql.end()
  const inside = as('pgtest', name)
  for (const s of [
    `REVOKE ALL ON DATABASE ${name} FROM PUBLIC`,
    `GRANT CONNECT ON DATABASE ${name} TO neurolens, code`,
    'REVOKE CREATE ON SCHEMA public FROM PUBLIC',
    'CREATE SCHEMA writer AUTHORIZATION neurolens',
    'GRANT USAGE ON SCHEMA writer TO code',
    'ALTER DEFAULT PRIVILEGES FOR ROLE neurolens IN SCHEMA writer GRANT SELECT ON TABLES TO code',
    'ALTER DEFAULT PRIVILEGES FOR ROLE neurolens IN SCHEMA writer GRANT SELECT ON SEQUENCES TO code',
    ...(codeReadOnly ? ['ALTER ROLE code SET default_transaction_read_only = on'] : []),
  ])
    await inside.sql.unsafe(s)
  await inside.sql.end()
  const [owner, code, team] = [as('neurolens', name), as('code', name), as('neurolens', name, { readOnly: true })]
  // 같은 클러스터에서 다음 파일이 계정을 다시 만들 수 있게 이 DB를 지운다 (임시 클러스터에서만)
  const drop = async () => {
    for (const c of [code, team, owner]) await c.sql.end()
    const end = as('pgtest', 'postgres')
    await end.sql.unsafe(`DROP DATABASE IF EXISTS ${name}`)
    await end.sql.end()
  }
  return { owner, code, team, apply: runAll(owner.sql), drop }
}
