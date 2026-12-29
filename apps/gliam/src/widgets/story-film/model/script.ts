// 대본의 표에서 초를 읽는다 (docs/plan/plan-studio-story.md 6절). 원본의 글은 고치지 않고, 읽지 못한 줄은 초 없이 그대로 보인다
export type Span = [from: number, to: number | null] // null = 끝이 적혀 있지 않다 (한 순간)
export type Row = { spans: Span[]; when: string; cells: { name: string; text: string }[] }
export type Timed = { title: string; rows: Row[]; end: number } // title = 바로 위 제목
export type Part = { kind: 'text'; heading: string | null; text: string } | { kind: 'table'; table: Timed }

// 남이 쓴 글이 화면을 멈추지 못하게 (docs/security/security-gliam-works.md GW17). 글 하나에서 초를 읽는 줄 · 초 · 끊는 자리는 이만큼까지이고, 넘는 표는 글로만 보인다
export const MOST = 1000
const MOST_CELLS = 10 * MOST

export const SLACK = 0.5 // 초. 대본의 끝이 영상보다 이만큼까지 길어도 같은 영상으로 본다

const COLUMN = /^(?:영상 )?(?:초|때|시각)$/
const RANGE = /^(\d+(?:\.\d+)?)\s*(?:[~–-]\s*(\d+(?:\.\d+)?))?/
const bare = (s: string) => s.replace(/[*`]/g, '').replace(/\([^()]*\)/g, '').trim()

// "0.4 ~ 5.6" · "1.6" · "0.0 ~ 12.0 (0 ~ 359)" · "0.0 ~ 4.2 · 27.0 ~ 30.0". 숫자로 시작하지 않는 조각은 버린다
export function spansOf(cell: string): Span[] {
  return bare(cell).split('·', MOST + 1).flatMap((s): Span[] => {
    const m = RANGE.exec(s.trim())
    if (!m) return []
    const [from, to] = [Number(m[1]), m[2] === undefined ? null : Number(m[2])]
    return to !== null && to < from ? [] : [[from, to]]
  })
}
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))

function timedOf(lines: string[], title: string, left: number): Timed | null {
  if (lines.length - 2 > left) return null
  const head = cellsOf(lines[0])
  const at = head.findIndex((h) => COLUMN.test(bare(h)))
  if (at < 0) return null
  const rows = lines.slice(2).map(cellsOf).map((c): Row => ({ spans: spansOf(c[at] ?? ''), when: bare(c[at] ?? ''), cells: c.slice(0, head.length).flatMap((text, i) => (i === at || !text ? [] : [{ name: head[i], text }])) }))
  const read = rows.filter((r) => r.spans.length)
  if (!read.length || read.length * 2 < rows.length) return null // '때'라는 칸에 초가 아닌 글이 든 표
  const spans = read.flatMap((r) => r.spans)
  if (spans.length > left || rows.reduce((n, r) => n + r.cells.length, 0) > MOST_CELLS) return null
  return { title, rows, end: Math.max(...spans.map(([a, b]) => b ?? a)) }
}

// 글을 제목마다, 초가 적힌 표마다 끊는다. 나머지는 손대지 않은 마크다운
export function partsOf(text: string): Part[] {
  const lines = text.split('\n')
  const parts: Part[] = []
  let own: string[] = []
  let heading: string | null = null
  let last = '' // 바로 위 제목. 다듬는 것은 표를 만났을 때만
  let fence = false
  let left = MOST
  const flush = () => {
    if (own.some((l) => l.trim())) parts.push({ kind: 'text', heading, text: own.join('\n') })
    own = []
    heading = null
  }
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('```')) fence = !fence
    const h = !fence && /^#{1,6} (.*)/.exec(lines[i])
    if (h) {
      last = h[1]
      if (parts.length < MOST) {
        flush()
        heading = bare(last)
      }
    }
    if (!fence && lines[i].startsWith('|') && /^\|[\s|:-]+$/.test(lines[i + 1] ?? '')) {
      let end = i + 2
      while (lines[end]?.startsWith('|')) end++
      const table = timedOf(lines.slice(i, end), bare(last), left)
      if (table) {
        flush()
        parts.push({ kind: 'table', table })
        left -= table.rows.length
      } else for (let k = i; k < end; k++) own.push(lines[k]) // 펼쳐 넘기면(...) 줄이 많을 때 던진다
      i = end - 1
      continue
    }
    own.push(lines[i])
  }
  flush()
  return parts
}

export const fits = (table: Timed, seconds: number) => table.end <= seconds + SLACK

// 지금 나오는 줄들. 끝이 적힌 줄은 그 사이에만, 한 순간인 줄은 다음 줄이 시작할 때까지. 겹치면 여럿이다
export function rowsAt(table: Timed, t: number): number[] {
  const last = table.rows.reduce((m, r) => r.spans.reduce((n, [a]) => (a <= t ? Math.max(n, a) : n), m), -Infinity) // 방금 시작한 때. 프레임마다 부르므로 줄마다 다시 찾지 않는다
  return table.rows.flatMap((r, i) => (r.spans.some(([a, b]) => (b === null ? a === last : t >= a && t < b)) ? [i] : []))
}
export const nextStart = (table: Timed, t: number) => table.rows.flatMap((r) => r.spans.map(([a]) => a)).filter((a) => a > t).sort((a, b) => a - b)[0] ?? null
