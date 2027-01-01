// 잡지 않은 오류의 답과 터미널 줄 (docs/security/security-home-cards.md F5): 오류 글에는 파일 경로 · DB 질의와 값이 실린다 → 오류 낱말(ENOENT · 42P01 …)만
import { EditError, isReadOnlyError, tilde } from '@madeleine/db'
import type { Context } from 'hono'
import { READ_ONLY_REASON } from './gate/origin.ts'

function codeOf(e: unknown): string | null {
  for (let cur = e as { code?: unknown; cause?: unknown } | null | undefined, i = 0; cur && i < 4; cur = cur.cause as typeof cur, i++)
    if (typeof cur.code === 'string' && /^[A-Z0-9_]{2,40}$/.test(cur.code)) return cur.code
  return null
}

export function errorDetail(e: unknown): string {
  const code = codeOf(e)
  return `서버에서 오류가 났다${code ? ` (${code})` : ''}`
}

// 터미널: 낱말 + 코드의 어디서 났나 (스택의 자리 줄만 — 첫 줄의 오류 글은 뺀다). 홈 폴더는 ~로
export function errorLog(e: unknown): string {
  const frames = e instanceof Error ? (e.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)) : []
  return tilde([errorDetail(e), ...frames.slice(0, 8)].join('\n'))
}

// server.ts의 onError
export function answerError(e: unknown, c: Context) {
  if (e instanceof EditError) return c.json({ ...e.more, detail: e.message }, e.status as 400 | 404)
  // 읽기 길에서 쓰려 한 것 (설정 줄이 아직 없어 만들려 할 때)
  if (isReadOnlyError(e)) return c.json({ detail: READ_ONLY_REASON }, 403)
  console.error(errorLog(e))
  return c.json({ detail: errorDetail(e) }, 500)
}
