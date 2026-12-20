import { sql } from 'drizzle-orm'
import type { Exec } from './client.ts'

// ── 쓰기 시간 한도 (API common/db-deadline.ts within이 기한을 넘긴다) ──
// 트랜잭션은 통째로 반영되거나 통째로 되돌려진다. 기한을 넘기면: 첫 문장 전(접속을 늦게 얻은 때 포함) · 문장 사이 · 커밋 직전에
// 던져서 되돌리고(ROLLBACK), 한 문장이 걸리면 SET LOCAL statement_timeout · lock_timeout이 그 문장을 끊어(57014 · 55P03) 되돌린다.
// 커밋(COMMIT) 자체는 한도 밖 — 그 사이에 API가 먼저 503을 돌려줄 수 있다 (그때는 다음 처지 판정이 사본과 DB의 다름을 보인다)
export class WriteTimeout extends Error {
  code = 'WRITE_TIMEOUT'
  constructor() {
    super('write deadline passed')
  }
}
export function checkDeadline(deadline: number, now = Date.now()): void {
  if (!Number.isFinite(deadline) || now > deadline) throw new WriteTimeout()
}
// 트랜잭션 첫머리: 남은 시간을 이 트랜잭션의 문장 한도로 (SET은 묶은 값을 받지 않아 정수로만 만든 글을 넣는다)
export async function beginWithin(tx: Pick<Exec, 'execute'>, deadline: number, now = Date.now()): Promise<number> {
  checkDeadline(deadline, now)
  const ms = Math.max(1, Math.min(60_000, Math.floor(deadline - now)))
  await tx.execute(sql.raw(`set local statement_timeout = ${ms}`))
  await tx.execute(sql.raw(`set local lock_timeout = ${ms}`))
  return ms
}
