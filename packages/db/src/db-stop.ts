import { tilde } from './tilde.ts'

// 켜지 않고 멈추는 까닭 (DB · 자료 폴더 · 설정). 글은 우리가 지은 것뿐이라 그대로 보여도 된다 — DB의 오류 글에는 쓴 값이 실리므로
// 원래 오류를 cause로 붙이지 않고 낱말(SQLSTATE · ENOSPC …)만 옮긴다 (docs/security/security-embedded-db.md E8)
// 터미널에 그대로 나가므로 홈 폴더는 ~로 (tilde.ts)
export class DbStop extends Error {
  override name = 'DbStop'
  constructor(message: string) {
    super(tilde(message))
  }
}

const WORD = /^[A-Z0-9_]{2,40}$/
function wordOf(e: unknown): string {
  for (let cur = e as { code?: unknown; cause?: unknown } | null | undefined, i = 0; cur && typeof cur === 'object' && i < 5; cur = cur.cause as typeof cur, i++)
    if (typeof cur.code === 'string' && WORD.test(cur.code)) return cur.code
  return '까닭 모름'
}
export const stopOf = (what: string, e: unknown) => (e instanceof DbStop ? e : new DbStop(`${what} (${wordOf(e)})`))
