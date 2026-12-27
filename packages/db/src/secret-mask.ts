// 비밀처럼 보이는 자리 가리기 — 세션 기록의 도구 결과 · 도구 입력 · 글. 규칙만 쓴다 (모델 없음).
// API가 보내기 전에 한 번(apps/core-api/src/sessions.ts), 화면이 받자마자 한 번 더(widgets/session-record/model/flow.ts) 같은 규칙으로 가린다.
// Node와 브라우저가 함께 부르므로 값과 순수 함수만 둔다. 가린 글만 넘기고 원래 글은 들고 있지 않는다 — 가림을 푸는 단추가 없다

const VALUE = String.raw`[^\s"'\`&,;<>)\]}]+`
// 열쇠=값 꼴에서 값으로 보지 않을 낱말 (코드의 형 이름 · 변수 읽기 등 — 가림이 너무 시끄럽지 않게)
// ($로 시작하면 변수를 가리키는 것이라 값이 아니다)
const NOT_VALUE = String.raw`(?!(?:string|number|boolean|undefined|null|true|false|any|unknown|none|object)(?:[\s"'\`,;)\]}|]|$))(?!process\.env|os\.environ|import\.meta|\$)`

const SECRET_PATTERNS: RegExp[] = [
  // 열쇠 묶음 (PEM): 머리부터 꼬리까지 통째로. 꼬리가 잘려 없으면 글 끝까지
  /-----BEGIN [A-Z0-9 ]*(?:PRIVATE KEY|KEY|CERTIFICATE)-----[\s\S]*?(?:-----END [A-Z0-9 ]*-----|$)/g,
  // 알려진 토큰 꼴
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{10,}/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bnpm_[A-Za-z0-9]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
  // 주소 속 암호 칸: scheme://user:pass@ 꼴의 pass
  /(?<=[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/gi,
  // Bearer 토큰
  /(?<=\bBearer\s+)[A-Za-z0-9._~+/=-]{8,}/g,
  // 큰 글자 환경 변수: GH_TOKEN=… · API_KEY="…"
  new RegExp(String.raw`(?<=\b[A-Z][A-Z0-9_]*(?:TOKEN|SECRET|KEY|PASSWORD|PASSWD|PWD|CREDENTIALS?)["']?\s*[=:]\s*["']?)${NOT_VALUE}${VALUE}`, 'g'),
  // 열쇠=값 · "열쇠": "값" — password · token · secret · api_key …
  new RegExp(
    String.raw`(?<=\b(?:password|passwd|pwd|pass|token|access[_-]?token|refresh[_-]?token|auth[_-]?token|secret|client[_-]?secret|api[_-]?key|apikey|access[_-]?key|private[_-]?key)["']?\s*[=:]\s*["']?)${NOT_VALUE}${VALUE}`,
    'gi',
  ),
]

export const MASK = '••••'

export type Span = { from: number; to: number }

// 이미 가린 자리(MASK 그대로)는 다시 세지 않는다 — 두 겹으로 가려도 가린 곳 수가 한 번만 늘게
export function findSecrets(text: string): Span[] {
  const found: Span[] = []
  for (const re of SECRET_PATTERNS) {
    re.lastIndex = 0
    for (const m of text.matchAll(re)) {
      if (m.index === undefined || m[0].length === 0 || m[0] === MASK) continue
      const from = m.index
      const to = from + m[0].length
      if (!found.some((f) => f.from < to && from < f.to)) found.push({ from, to })
    }
  }
  return found.sort((a, b) => a.from - b.from)
}

// 가린 글과 가린 곳 수
export function maskSecrets(text: string): { text: string; hidden: number } {
  if (!text) return { text, hidden: 0 }
  const spans = findSecrets(text)
  if (spans.length === 0) return { text, hidden: 0 }
  let out = ''
  let at = 0
  for (const s of spans) {
    out += text.slice(at, s.from) + MASK
    at = s.to
  }
  return { text: out + text.slice(at), hidden: spans.length }
}
