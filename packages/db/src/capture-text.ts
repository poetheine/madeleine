// 친 글에서 주소 찾기와, 미리 보기의 꼴 (이슈 #127 · #145, docs/security/security-link-capture.md LC3 · LC4).
// 순수 파일이다 — 화면도 @madeleine/db/capture로 가져온다 (drizzle을 끌어오지 않게)

export const CAPTURE_BODY_MAX = 16 * 1024 // 요청 본문의 한도 (바이트)

// 낱말 = 빈칸 아닌 글자의 이어짐. BOM(U+FEFF)은 빈칸으로 치지 않는다 — 주소 속에 숨은 것이 주소를 말없이 자르지 않고 거절되게
const WORD = /(?:\S|\uFEFF)+/g
const HEAD = /^[([{<"'“‘「『]*(?=https?:\/\/)/i
const TAIL = /[.,;:!?"'”’」』…>]$/
const CLOSERS: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' }
const countOf = (s: string, ch: string) => s.split(ch).length - 1

// 낱말 하나 → 주소. 앞의 여는 부호와 뒤의 문장 부호를 뗀다. 닫는 괄호는 주소 안에 짝이 없을 때만 (위키백과의 …_(낱말)은 주소의 일부)
export function addressOf(word: string): string | null {
  const head = HEAD.exec(word)
  if (!head) return null
  let url = word.slice(head[0].length)
  for (;;) {
    const last = url.slice(-1)
    const open = CLOSERS[last]
    if (!TAIL.test(url) && !(open && countOf(url, last) > countOf(url, open))) return url
    url = url.slice(0, -1)
  }
}

// 글 속의 서로 다른 주소들
export const addressesIn = (text: string): string[] => [...new Set([...text.matchAll(WORD)].flatMap(([w]) => addressOf(w) ?? []))]

// 주소를 뺀 나머지 글. 주소만 있던 줄은 줄째 빠지고, 다른 줄은 그대로다
export function withoutAddresses(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .flatMap((line) => {
      const left = line.replace(/([ \t]*)((?:\S|\uFEFF)+)/g, (all, _gap: string, w: string) => (addressOf(w) === null ? all : ''))
      if (left === line) return [line]
      return left.trim() === '' ? [] : [left.replace(/^[ \t]*/, /^[ \t]*/.exec(line)![0])]
    })
    .join('\n')
    .trim()
}

// 저장할 때의 본문(글 + 봉인)이 한도 안인가
export const fitsCapture = (text: string, situationIds: readonly string[] = []) => new TextEncoder().encode(JSON.stringify({ text, seal: '0'.repeat(64), ...(situationIds.length && { situationIds }) })).length <= CAPTURE_BODY_MAX

// "이렇게 저장된다" — 서버가 짜고 화면은 그대로 그린다 (capture-plan.ts planCapture)
export type CapturePlan = {
  how: 'new' | 'restored' | 'had' | null // 새 링크 · 휴지통에서 되살림 · 있는 링크에 더함. null = 저장하지 않는다
  why: string | null // 저장하지 않는 까닭
  url: string | null // 저장될 주소 그대로
  place: string // 갈 곳의 호스트
  id: number | null // 이미 있는 링크의 번호
  name: string // 새로 적을 이름 (빈 글 = 적지 않음)
  note: string // 새로 적을 메모 (빈 글 = 적지 않음)
  labels: { id: number; name: string }[] // 붙일 레이블 (있는 것)
  fresh: string[] // 만들어 붙일 레이블
  situationIds: string[] // 새로 담을 상황 (이미 담긴 것 · 쓰는 중이 아닌 것은 빠진다)
  was: { name: string; note: string; received: boolean; labels: { id: number; name: string; trashed: boolean }[]; situationIds: string[] } | null // 이미 있는 링크의 지금 (되살림이면 함께 살아난다)
  left: string[] // 옮기지 못하는 것과 까닭
  risky: boolean // 주소의 이름에 token · key 같은 것이 있다
}
// 누르면 무엇이든 바뀌나. 더할 것이 없으면 단추를 내지 않는다
export const canCapture = (p: CapturePlan): boolean => p.how !== null && (p.how !== 'had' || p.labels.length + p.fresh.length + p.situationIds.length > 0)
export type CaptureLook = { plan: CapturePlan; seal: string }
// 저장의 답. first = 이 사람의 첫 링크인가 (저장 앞에 살아 있는 링크도 휴지통의 링크도 없었다)
export type CaptureSaved = { result: 'saved'; receipt: string; first: boolean } | ({ result: 'changed' } & CaptureLook)
// 되돌리기의 답: undone 됨 · edited 그 링크를 뒤에 고쳤다 · linked 키워드에 붙었다 · gone 되돌릴 때가 지났거나 이미 썼다. kept = 남은 새 레이블의 수
export type CaptureUndone = { result: 'undone'; how: 'new' | 'restored' | 'had'; kept: number } | { result: 'edited' | 'linked' | 'gone' }
