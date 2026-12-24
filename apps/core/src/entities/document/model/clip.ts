// 카드에 넘길 만큼만 자른다 — 글을 나누기 전에 (docs/security/security-documents.md DC13). 줄 단위로 앞이나 끝에서
export const CARD_CHARS = 4_000

const FENCE = /^ {0,3}```/

export const clipText = (text: string, from?: 'end', max?: number) => clipDoc(text, from, max).shown

// skipped = 보이는 글의 줄 번호에 더하면 문서의 줄 번호가 되는 수
export function clipDoc(text: string, from?: 'end', max = CARD_CHARS): { shown: string; skipped: number } {
  if (text.length <= max) return { shown: text, skipped: 0 }
  if (from !== 'end') {
    const at = text.lastIndexOf('\n', max)
    return { shown: whole(text.slice(0, at > 0 ? at : max)), skipped: 0 }
  }
  const cut = text.length - max
  const at = text.indexOf('\n', cut - 1)
  const start = at >= 0 && at + 1 < text.length ? at + 1 : cut
  // 잘린 앞쪽에서 코드 덩이가 열려 있었으면 다시 연다 — 안 그러면 코드와 글이 뒤바뀐다
  let open = false
  const before = text.slice(0, start).split('\n')
  for (const line of before) if (FENCE.test(line)) open = !open
  return { shown: (open ? '```\n' : '') + whole(text.slice(start)), skipped: before.length - 1 - (open ? 1 : 0) }
}
// 반으로 잘린 그림 글자를 뺀다
const whole = (s: string) => s.replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '')
