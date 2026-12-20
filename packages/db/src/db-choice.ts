// 어느 DB를 고르나 — 판정은 여기 하나. 여는 길(open.ts)과 개발 사이트의 읽기 전용(apps/core-api/src/gate/origin.ts)이 함께 쓴다.
// 둘로 갈리면 사용자의 PostgreSQL이 개발 사이트에서 쓰기로 열린다 (docs/security/security-public-start.md ST7)
import { DEFAULT_DB, type DbKind } from './db-kind.ts'
import { DbStop } from './db-stop.ts'

// 모르는 값이면 던진다 → 서버가 뜨지 않는다. 빈 값도 잘못 적은 것으로 본다
export function dbKindOf(raw: string | undefined, fallback: DbKind = DEFAULT_DB): DbKind {
  if (raw === undefined) return fallback
  if (raw === 'postgres' || raw === 'embedded') return raw
  throw new DbStop(`MADELEINE_DB는 postgres · embedded 가운데 하나여야 한다 (지금: ${raw.slice(0, 20) || '빈 값'})`)
}

// 모르는 값은 아니라고 답한다 — 까닭은 openDb가 말하고 멈춘다
export function isEmbedded(raw: string | undefined, fallback: DbKind = DEFAULT_DB): boolean {
  try {
    return dbKindOf(raw, fallback) === 'embedded'
  } catch {
    return false
  }
}
