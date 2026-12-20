// DB 접속. 접속 정보는 PG* 환경 변수 (gliam 루트의 .env.local, git 밖): PGHOST · PGPORT · PGDATABASE · PGUSER · PGPASSWORD
// 쓰기 · 들여오기는 neurolens 계정. code 계정(Claude Code의 psql)은 여기를 쓰지 않는다
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema.ts'

// readOnly: 접속마다 읽기 전용 트랜잭션이 기본 → 쓰기를 DB가 거절한다(SQLSTATE 25006). 개발 사이트의 API가 쓴다 (spec-two-sites.md 7절).
// 안 적으면 접속 값이 전과 같다 — 쓰는 사이트의 API · 마이그레이션 · 가져오기 명령
export function connect({ readOnly = false }: { readOnly?: boolean } = {}) {
  if (!process.env.PGPASSWORD) throw new Error('PGPASSWORD가 없음 → 저장소 맨 위의 .env.local에 neurolens 접속 정보를 넣는다 (.env.local.example 참고)')
  const sql = postgres({ max: 4, onnotice: () => undefined, ...(readOnly && { connection: { default_transaction_read_only: true } }) })
  return { sql, db: drizzle(sql, { schema }) }
}

// 읽기 전용이라 DB가 거절한 것인가 (drizzle이 원래 오류를 cause로 싼다)
export function isReadOnlyError(e: unknown): boolean {
  for (let cur = e as { code?: string; cause?: unknown } | undefined, i = 0; cur && i < 3; cur = cur.cause as typeof cur, i++) if (cur.code === '25006') return true
  return false
}

export type Db = ReturnType<typeof connect>['db']
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
export type Exec = Db | Tx // DB 또는 트랜잭션 안
