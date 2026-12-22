// DB를 시간 안에 부르고, 오류를 글이 아니라 code로만 가른다
// DB 읽기의 결과. 던지지 않는다 — 오류는 여기서 넷 가운데 하나로
export type DbFail = { kind: 'missing' } | { kind: 'down' } | { kind: 'error'; why: string }
export type DbReadOf<T> = { kind: 'rows'; rows: T } | DbFail

// 연결이 안 된 것 (연결 실패 · 끊김 · 시간 넘김 · DB가 아직 · 이미 꺼지는 중). SQLSTATE 08xxx 묶음은 아래에서 따로
const DOWN_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'ENOENT', // 유닉스 소켓 파일이 없음
  'CONNECT_TIMEOUT',
  'CONNECTION_CLOSED',
  'CONNECTION_ENDED',
  'CONNECTION_DESTROYED',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '57014', // query_canceled (statement_timeout)
  '53300', // too_many_connections
  '28P01', // 비밀번호가 틀림 — 붙지 못한 것으로 본다
  '28000',
  '3D000', // DB가 없음
])

// 오류에 달린 code들 (drizzle은 원래 오류를 cause로 싸고, Node는 주소 여럿에 붙다 실패하면 AggregateError.errors로 묶는다)
function codesOf(e: unknown): string[] {
  const out: string[] = []
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 4) return
    const o = v as { code?: unknown; cause?: unknown; errors?: unknown }
    if (typeof o.code === 'string') out.push(o.code)
    if (o.cause) walk(o.cause, depth + 1)
    if (Array.isArray(o.errors)) for (const x of o.errors.slice(0, 4)) walk(x, depth + 1)
  }
  walk(e, 0)
  return out
}

// 이 code가 오류에 달렸나 (쓰기 길: 23505 겹침 · 23514 제약 — #120 걸음 ④)
export const hasDbCode = (e: unknown, code: string) => codesOf(e).includes(code)

// 오류 → 처지. 글(message · detail)은 보지도 옮기지도 않는다 — code만 (S4)
export function dbErrorOf(e: unknown): DbFail {
  const codes = codesOf(e)
  if (codes.some((c) => c === '42P01' || c === '3F000')) return { kind: 'missing' } // 표 · 스키마 없음 (마이그레이션 전)
  if (codes.some((c) => c.startsWith('08') || DOWN_CODES.has(c))) return { kind: 'down' }
  if (codes.includes('42501')) return { kind: 'error', why: '권한 없음' }
  if (codes.includes('42703')) return { kind: 'error', why: '칸이 맞지 않음' }
  return { kind: 'error', why: '질의 실패' }
}

// 읽기를 시간 안에: 답 → rows, 던짐 → dbErrorOf, 시간 넘김 → down. 늦게 온 답 · 오류는 버린다 (처리 안 된 거절이 남지 않게)
export const DB_READ_MS = 1500
export function readWithin<T>(read: () => Promise<T>, ms = DB_READ_MS): Promise<DbReadOf<T>> {
  let started: Promise<DbReadOf<T>>
  try {
    started = read().then(
      (rows): DbReadOf<T> => ({ kind: 'rows', rows }),
      (e): DbReadOf<T> => dbErrorOf(e),
    )
  } catch (e) {
    return Promise.resolve(dbErrorOf(e))
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<DbReadOf<T>>((done) => {
    timer = setTimeout(() => done({ kind: 'down' }), ms)
    timer.unref?.()
  })
  return Promise.race([started, late]).finally(() => clearTimeout(timer))
}

// 쓰기 시간 한도 (읽기 DB_READ_MS와 같은 결). 저장소는 기한(deadline)을 받아 트랜잭션 안에서 statement_timeout · 문장 사이 기한 검사로
// 스스로 되돌린다 (packages/db deadline.ts). 여기서는 기한 + 여유가 지나도 답이 없으면 503 timeout으로 먼저 돌려준다
export const WRITE_MS = 3000
export const WRITE_GRACE_MS = 1000
export const WRITE_TIMEOUT = 'WRITE_TIMEOUT'
// 기한 + 여유가 지나도 끝나지 않은 쓰기: 먼저 503으로 답하지만, COMMIT은 DB 쪽 한도 밖이라 그 뒤에 반영될 수 있다 (N1).
// done = 실제 쓰기가 끝나는(반영 · 되돌림 어느 쪽이든) 때 — 등록 자물쇠 · 이름 자물쇠는 이때까지 쥔다
export class WriteLate {
  code = WRITE_TIMEOUT
  done: Promise<void>
  constructor(done: Promise<void>) {
    this.done = done
  }
}
export async function within<T>(fn: (deadline: number) => Promise<T>, ms = WRITE_MS, grace = WRITE_GRACE_MS): Promise<T> {
  const deadline = Date.now() + ms
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = fn(deadline)
  run.catch(() => undefined) // 늦게 온 거절이 처리 안 된 채 남지 않게
  const done = run.then(
    () => undefined,
    () => undefined,
  )
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new WriteLate(done)), ms + grace)
    timer.unref?.()
  })
  try {
    return await Promise.race([run, late])
  } finally {
    clearTimeout(timer)
  }
}
