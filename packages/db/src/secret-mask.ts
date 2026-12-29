// 비밀처럼 보이는 자리 가리기 — 세션 기록의 도구 결과 · 도구 입력 · 글. 규칙만 쓴다 (모델 없음).
// API가 보내기 전에 한 번(apps/core-api/src/sessions.ts), 화면이 받자마자 한 번 더(widgets/session-record/model/flow.ts) 같은 규칙으로 가린다.
// Node와 브라우저가 함께 부르므로 값과 순수 함수만 둔다. 가린 글만 넘기고 원래 글은 들고 있지 않는다 — 가림을 푸는 단추가 없다

const VALUE = String.raw`[^\s"'\`&,;<>)\]}]+`
// 열쇠=값 꼴에서 값으로 보지 않을 낱말 (코드의 형 이름 · 변수 읽기 등 — 가림이 너무 시끄럽지 않게)
// ($로 시작하면 변수를 가리키는 것이라 값이 아니다)
const NOT_VALUE = String.raw`(?!(?:string|number|boolean|undefined|null|true|false|any|unknown|none|object)(?:[\s"'\`,;)\]}|]|$))(?!process\.env|os\.environ|import\.meta|\$)`

// 걸리는 때가 글의 길이에 비례해야 한다 — 이 가림은 API를 멎게 할 수 있는 자리다. \s* · [글자]*처럼 끝없는 반복이 글자마다 다시 시작하면 길이의 제곱이 든다.
// lead가 있는 규칙: 앞말을 앞에서부터 찾아(첫 묶음이 앞말) 그 바로 뒤에서 값을 본다. 뒤돌아보기((?<=…\s*))로 적으면 빈칸마다 앞을 다시 훑는다
type Rule = RegExp | { lead: RegExp; value: RegExp }

const RULES: Rule[] = [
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
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}/g, // Stripe
  /\bglpat-[A-Za-z0-9_.-]{16,}(?<!\.)/g, // GitLab (마침표가 든 새 꼴까지, 문장 끝의 마침표는 빼고)
  /\bhf_[A-Za-z0-9]{20,}/g, // Hugging Face
  { lead: /\b(?=(hooks\.slack\.com\/(?:services|workflows|triggers)\/))/gi, value: /[A-Za-z0-9_\/-]{8,}/y }, // Slack 웹훅: 주소의 뒤쪽이 비밀이다
  { lead: /(?=(#k=))/g, value: /[A-Za-z0-9_-]{16,}/y }, // 우리 한 번 주소
  // JWT. 이어진 글자 덩어리마다 첫 eyJ 하나에서만 맞춰 본다 — 그것이 안 되면 같은 덩어리의 뒤쪽 eyJ도 안 된다
  { lead: /(?<![A-Za-z0-9_-])(?=([A-Za-z0-9_-]*?)\beyJ)/g, value: /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/y },
  // 주소 속 암호 칸: scheme://user:pass@ 꼴의 pass
  /(?<=[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/gi,
  // Bearer 토큰
  { lead: /\b(?=(Bearer\s+))/g, value: /[A-Za-z0-9._~+/=-]{8,}/y },
  // Authorization: Basic …
  { lead: /\b(?=(Authorization["'`]?\s*[=:]\s*["'`]?Basic\s+))/gi, value: /[A-Za-z0-9+\/=_-]{4,}/y },
  // Cookie: 이름=값; 이름=값 — 이름까지 통째로. 이름=값 꼴이 아니면(코드의 형 · 함수) 두고 본다
  { lead: /\b(?=((?:Set-)?Cookie["'`]?\s*[=:]\s*["'`]?))/gi, value: /[\w.-]{1,100}=(?![=>])[^\s;"'`]*(?:;[ \t]*[\w.-]{1,100}=[^\s;"'`]*)*/y },
  // 비밀번호: 값 · 암호: 값 (자모가 풀린 글도). 빈칸이 든 암호는 첫 낱말만 가린다
  { lead: new RegExp(String.raw`(?=((?:${['비밀번호', '암호'].flatMap((w) => [w, w.normalize('NFD')]).join('|')})["'\`*]*\s*[=:：]\s*["'\`*]*))`, 'g'), value: new RegExp(NOT_VALUE + VALUE, 'y') },
  // 큰 글자 환경 변수: GH_TOKEN=… · API_KEY="…"
  {
    lead: /\b(?=([A-Z][A-Z0-9_]*(?:TOKEN|SECRET|KEY|PASSWORD|PASSWD|PWD|CREDENTIALS?)["']?\s*[=:]\s*["']?))/g,
    value: new RegExp(NOT_VALUE + VALUE, 'y'),
  },
  // 열쇠=값 · "열쇠": "값" — password · token · secret · api_key …
  {
    lead: /\b(?=((?:password|passwd|pwd|pass|token|access[_-]?token|refresh[_-]?token|auth[_-]?token|secret|client[_-]?secret|api[_-]?key|apikey|access[_-]?key|private[_-]?key)["']?\s*[=:]\s*["']?))/gi,
    value: new RegExp(NOT_VALUE + VALUE, 'iy'),
  },
]

export const MASK = '••••'

export type Span = { from: number; to: number }

// 규칙 하나가 찾은 자리들, 앞에서부터 겹치지 않게
function* matchesOf(rule: Rule, text: string): Generator<Span> {
  if (rule instanceof RegExp) {
    for (const m of text.matchAll(rule)) yield { from: m.index, to: m.index + m[0].length }
    return
  }
  const { lead, value } = rule
  let end = 0
  for (const m of text.matchAll(lead)) {
    const from = m.index + m[1].length
    if (from < end) continue // 앞 값의 안. 값이 앞말로 끝나면(password=token: …) 그 앞말은 산다
    value.lastIndex = from
    if (!value.test(text)) continue
    end = value.lastIndex
    yield { from, to: end }
  }
}

// 이미 가린 자리(MASK 그대로)는 다시 세지 않는다 — 두 겹으로 가려도 가린 곳 수가 한 번만 늘게.
// 두 규칙이 찾은 자리가 겹치면 합친다 — password=abc-<토큰>에서 토큰만 가리면 앞의 abc-가 남는다
export function findSecrets(text: string): Span[] {
  const all: Span[] = []
  for (const rule of RULES)
    for (const s of matchesOf(rule, text)) if (s.to > s.from && !(s.to - s.from === MASK.length && text.startsWith(MASK, s.from))) all.push(s)
  all.sort((a, b) => a.from - b.from)
  const out: Span[] = []
  for (const s of all) {
    const last = out.at(-1)
    if (last && s.from < last.to) last.to = Math.max(last.to, s.to)
    else out.push(s)
  }
  return out
}

function masked(text: string, spans: readonly Span[], end: number): { text: string; hidden: number } {
  if (spans.length === 0) return { text: end < text.length ? text.slice(0, end) : text, hidden: 0 }
  let out = ''
  let at = 0
  for (const s of spans) {
    out += text.slice(at, s.from) + MASK
    at = s.to
  }
  return { text: out + text.slice(at, Math.max(at, end)), hidden: spans.length }
}

// 가린 글과 가린 곳 수
export const maskSecrets = (text: string): { text: string; hidden: number } => masked(text, findSecrets(text), text.length)

const HEAD_ROOM = 200 // 자른 자리 앞에서 시작한 것이 비밀인지 알려면 더 볼 글자 수: Cookie의 이름(100자까지)이 가장 길다
const OPEN_ROOM = 1_000_000 // 끝까지 보아야 갈리는 것(openAt)도 여기까지만. 이보다 긴 JWT · 암호는 없다고 본다

// 비밀인지가 아주 뒤에서야 갈리는 것 둘이 end에 걸쳐 있나: JWT(셋째 토막까지) · 주소 속 암호(@까지)
function openAt(text: string, end: number): boolean {
  let at = text.lastIndexOf('eyJ', end)
  if (at !== -1 && /^[A-Za-z0-9_.-]*$/.test(text.slice(at, end))) {
    while (at > 0 && /[A-Za-z0-9_.-]/.test(text[at - 1])) at--
    if (/\beyJ/.test(text.slice(at, end + 3))) return true
  }
  at = Math.max(text.lastIndexOf('/', end - 1), text.lastIndexOf('@', end - 1)) + 1
  return text.endsWith('://', at) && /^[^\s:]+:\S*$/.test(text.slice(at, end))
}

// 원래 글의 앞 max자를 가린 것. 자르고 나서 가리면 자른 자리에 걸친 토큰이 꼴을 잃고 앞부분이 남으므로, 조금 더 보고 가린 다음 자른다.
// 긴 글을 끝까지 보지는 않는다 — 끝까지 보아야 갈리는 것이 걸쳐 있을 때만 다음 빈칸까지(OPEN_ROOM 안에서) 본다. 새 규칙을 더하면 여기도 맞는지 본다.
// 걸친 자리는 가림표 하나가 통째로 남는다
export function maskHead(text: string, max: number): { text: string; hidden: number } {
  if (text.length <= max) return maskSecrets(text)
  let seen = text.slice(0, max + HEAD_ROOM)
  if (openAt(text, max)) seen += /^\S*/.exec(text.slice(seen.length, max + OPEN_ROOM))![0]
  return masked(seen, findSecrets(seen).filter((s) => s.from < max), max)
}

// 가린 글을 max자(코드 포인트)로 더 자를 때의 자리: 가림표의 가운데면 그 앞
export function cutBeforeMask(chars: readonly string[], max: number): number {
  if (chars.length <= max || chars[max] !== MASK[0]) return Math.min(chars.length, max)
  let run = 0
  while (run < max && chars[max - 1 - run] === MASK[0]) run++
  return max - (run % MASK.length)
}
