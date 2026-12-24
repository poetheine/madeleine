// 문서의 바이트 ↔ 화면의 글 (docs/security/security-documents.md DC8). 순수 함수다.
// 브라우저의 글 칸은 CRLF를 LF로 바꾼다 → 화면에는 \n으로 맞춘 글을 주고, 저장할 때 원래 바이트를 보고 줄 끝과 BOM을 되살린다. 유니코드 꼴(NFC 등)은 맞추지 않는다
import { Buffer } from 'node:buffer'
import { CHECKS_UNKEPT, checksBetween } from '@madeleine/db/documents'

const BOM = '\uFEFF'
export const toLf = (s: string) => s.replace(/\r\n?/g, '\n')

// 파일의 바이트 → 화면의 글. UTF-8이 아니거나 U+0000이 들었으면 null
export function textOf(bytes: Uint8Array): string | null {
  const raw = rawOf(bytes)
  return raw === null ? null : toLf(raw.body)
}
function rawOf(bytes: Uint8Array): { bom: boolean; body: string } | null {
  let s: string
  try {
    s = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) // ignoreBOM = BOM을 버리지 않는다
  } catch {
    return null
  }
  if (s.includes('\0')) return null
  const bom = s.startsWith(BOM)
  return { bom, body: bom ? s.slice(1) : s }
}

// 줄들과 줄 끝들. 줄 끝은 줄보다 하나 적다
function linesOf(s: string): { lines: string[]; ends: string[] } {
  const lines: string[] = []
  const ends: string[] = []
  let from = 0
  for (const m of s.matchAll(/\r\n?|\n/g)) {
    lines.push(s.slice(from, m.index))
    ends.push(m[0])
    from = m.index + m[0].length
  }
  lines.push(s.slice(from))
  return { lines, ends }
}

// 화면의 글 → 쓸 바이트. 그대로 남은 줄은 원래 줄 끝 그대로, 바뀐 줄은 같은 자리에 있던 줄의 것, 새 줄은 그 파일에 더 많은 것.
// 다시 풀어 보낸 글과 같지 않으면 null (쓰지 않는다)
export function bytesFor(text: string, was: Uint8Array | null): Buffer | null {
  const raw = was === null ? { bom: false, body: '' } : rawOf(was)
  if (raw === null) return null
  const old = linesOf(raw.body)
  const now = text.split('\n')
  const usual = usualEnd(old.ends)
  // 할 일 상자만 다르면 줄은 모두 제자리다 — 같은 글의 줄끼리 짝지어 줄 끝을 옮기지 않는다 (DC30)
  const still = checksBetween(old.lines.join('\n'), text) !== null
  const from = new Set(old.ends).size < 2 ? [] : still ? [...now.keys()] : sourceOf(old.lines, now)
  const ends = now.slice(1).map((_, i) => old.ends[from[i] ?? -1] ?? usual)
  // 새로 이웃한 \r과 \n이 빈 줄을 사이에 두고 한 줄 끝으로 붙지 않게
  for (let i = ends.length - 2; i >= 0; i--) if (ends[i] === '\r' && now[i + 1] === '' && ends[i + 1] === '\n') ends[i] = '\n'
  const out = now.map((line, i) => line + (ends[i] ?? ''))
  const bytes = Buffer.from((raw.bom ? BOM : '') + out.join(''))
  return textOf(bytes) === text ? bytes : null
}

// 쓸 바이트와 있던 바이트의 다른 점이 할 일 상자 몇 개뿐인가 (DC31). 둘 다 UTF-8 글이라 글자로 견준 것이 바이트로 견준 것과 같다
export function onlyFewChecks(was: Buffer, next: Buffer): boolean {
  const n = was.length === next.length ? checksBetween(was.toString(), next.toString()) : null
  return n !== null && n <= CHECKS_UNKEPT
}

// 줄 끝이 섞인 파일에서만: 새 글의 줄마다 옛 글의 몇째 줄에서 왔나 (모르면 빔). 앞뒤의 같은 줄을 걷고, 남은 가운데는 가장 긴 공통 줄로 짝짓는다
const CELLS_MAX = 4_000_000 // 가운데의 줄 수를 곱한 것이 이보다 크면 짝짓지 않는다
function sourceOf(old: string[], now: string[]): (number | undefined)[] {
  const from = new Array<number | undefined>(now.length)
  const room = Math.min(old.length, now.length)
  let head = 0
  while (head < room - 1 && old[head] === now[head]) from[head] = head++
  let tail = 0
  while (tail < room - head && old[old.length - 1 - tail] === now[now.length - 1 - tail]) tail++
  const [m, n] = [old.length - tail - head, now.length - tail - head]
  for (let i = 1; i <= tail; i++) from[now.length - i] = old.length - i
  const pairs: [number, number][] = [] // [옛 가운데, 새 가운데]
  if (m * n <= CELLS_MAX) {
    const w = n + 1
    const best = new Uint32Array((m + 1) * w) // best[i * w + j] = 옛 i째부터 · 새 j째부터의 가장 긴 공통 줄 수
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) best[i * w + j] = old[head + i] === now[head + j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1])
    for (let i = 0, j = 0; i < m && j < n; ) {
      if (old[head + i] === now[head + j]) pairs.push([i++, j++])
      else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++
      else j++
    }
  }
  // 짝 사이에 남은 줄: 수가 같으면 자리끼리 (그 줄을 고친 것이다)
  let [i0, j0] = [0, 0]
  for (const [i, j] of [...pairs, [m, n] as [number, number]]) {
    if (i - i0 === j - j0) for (let k = 0; k < j - j0; k++) from[head + j0 + k] = head + i0 + k
    if (j < n) from[head + j] = head + i
    ;[i0, j0] = [i + 1, j + 1]
  }
  return from
}
function usualEnd(ends: string[]): string {
  const count = new Map<string, number>()
  for (const e of ends) count.set(e, (count.get(e) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '\n'
}
