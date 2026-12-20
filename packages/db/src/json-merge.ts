// JSON 글에서 달라진 값만 바꿔 끼운다 (이슈 #162, docs/security/security-first-book.md FB8와 같은 뜻). 풀어서 다시 쓰면 큰 수 · 들여쓰기 · 줄 끝 · 두 번 적은 칸이 바뀐다 — 사용자가 손으로 쓰는 파일이라 나머지는 바이트까지 그대로 둔다.
// 글은 이미 JSON.parse를 지난 것이어야 한다. 순수 함수다
import type { Json, JsonObject } from './writing.ts'

// lead = 첫 칸 앞의 빈칸 (새 칸의 들여쓰기가 된다) · last = 마지막 칸이 끝난 자리
type Node = { start: number; end: number; keys?: Map<string, Node>; items?: Node[]; lead: string; last: number }

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v)
const space = (text: string, i: number) => {
  while (/[\s\uFEFF]/.test(text[i] ?? '')) i++
  return i
}
function stringEnd(text: string, i: number) {
  for (i++; text[i] !== '"'; i++) if (text[i] === '\\') i++
  return i + 1
}

function nodeAt(text: string, from: number): Node {
  const start = space(text, from)
  const open = text[start]
  if (open === '"') return { start, end: stringEnd(text, start), lead: '', last: start }
  if (open !== '{' && open !== '[') {
    let end = start
    while (end < text.length && !/[\s,\]}]/.test(text[end])) end++
    return { start, end, lead: '', last: start }
  }
  const node: Node = { start, end: 0, lead: '', last: start + 1, ...(open === '{' ? { keys: new Map<string, Node>() } : { items: [] as Node[] }) }
  let i = space(text, start + 1)
  node.lead = text.slice(start + 1, i)
  while (text[i] !== '}' && text[i] !== ']') {
    let key = ''
    if (node.keys) {
      const end = stringEnd(text, i)
      key = JSON.parse(text.slice(i, end)) as string
      i = space(text, end) + 1 // 쌍점 뒤
    }
    const kid = nodeAt(text, i)
    if (node.keys) node.keys.set(key, kid) // 두 번 적은 칸은 뒤의 것이 값이다 (JSON.parse와 같게)
    else node.items!.push(kid)
    node.last = kid.end
    i = space(text, kid.end)
    if (text[i] === ',') i = space(text, i + 1)
  }
  node.end = i + 1
  return node
}

// next와 다른 값만 바꾼 글. 없던 칸은 그 객체의 맨 뒤에 더한다. next에 없는 칸은 지우지 않는다
export function mergeJson(text: string, next: Json): string {
  const edits: [start: number, end: number, text: string][] = []
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const root = nodeAt(text, 0)
  const indentOf = (lead: string) => lead.slice(lead.lastIndexOf('\n') + 1)
  const unit = (root.lead.includes('\n') && indentOf(root.lead)) || '  ' // 맨 위 칸의 들여쓰기가 그 파일의 한 단이다
  // 새 값의 글. 여러 줄로 쓴 객체의 칸이면 그 들여쓰기에 맞춰 여러 줄로
  const fresh = (v: Json, lead: string) => (lead.includes('\n') ? JSON.stringify(v, null, unit).replaceAll('\n', eol + indentOf(lead)) : JSON.stringify(v))
  const walk = (node: Node, was: Json, now: Json, lead: string) => {
    if (JSON.stringify(was) === JSON.stringify(now)) return
    if (isObject(was) && isObject(now) && node.keys) {
      const added: string[] = []
      for (const [k, v] of Object.entries(now)) {
        const kid = node.keys.get(k)
        if (kid) walk(kid, was[k], v, node.lead)
        else added.push(`${JSON.stringify(k)}: ${fresh(v, node.lead)}`)
      }
      if (added.length) edits.push([node.last, node.last, `${node.keys.size ? `,${node.lead || ' '}` : ''}${added.join(`,${node.lead || ' '}`)}`])
      return
    }
    if (Array.isArray(was) && Array.isArray(now) && was.length === now.length && node.items) return node.items.forEach((kid, i) => walk(kid, was[i], now[i], node.lead))
    edits.push([node.start, node.end, fresh(now, lead)])
  }
  walk(root, JSON.parse(text.replace(/^\uFEFF/, '')) as Json, next, '')
  return edits.sort((a, b) => b[0] - a[0]).reduce((t, [a, b, s]) => t.slice(0, a) + s + t.slice(b), text)
}
