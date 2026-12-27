// 대본의 표에서 초를 읽는다 (docs/plan/plan-studio-story.md 6절). 원본의 글은 고치지 않고, 읽지 못한 줄은 초 없이 그대로 보인다
export type Span = [from: number, to: number | null] // null = 끝이 적혀 있지 않다 (한 순간)
export type Row = { spans: Span[]; when: string; cells: { name: string; text: string }[] }
export type Timed = { title: string; rows: Row[]; end: number } // title = 바로 위 제목
export type Part = { kind: 'text'; heading: string | null; text: string } | { kind: 'table'; table: Timed }

export const SLACK = 0.5 // 초. 대본의 끝이 영상보다 이만큼까지 길어도 같은 영상으로 본다

const COLUMN = /^(?:영상 )?(?:초|때|시각)$/
const RANGE = /^(\d+(?:\.\d+)?)\s*(?:[~–-]\s*(\d+(?:\.\d+)?))?/
const bare = (s: string) => s.replace(/[*`]/g, '').replace(/\([^)]*\)/g, '').trim()

// "0.4 ~ 5.6" · "1.6" · "0.0 ~ 12.0 (0 ~ 359)" · "0.0 ~ 4.2 · 27.0 ~ 30.0". 숫자로 시작하지 않는 조각은 버린다
export function spansOf(cell: string): Span[] {
  return bare(cell).split('·').flatMap((s): Span[] => {
    const m = RANGE.exec(s.trim())
    if (!m) return []
    const [from, to] = [Number(m[1]), m[2] === undefined ? null : Number(m[2])]
    return to !== null && to < from ? [] : [[from, to]]
  })
}
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))

function timedOf(lines: string[], title: string): Timed | null {
  const head = cellsOf(lines[0])
  const at = head.findIndex((h) => COLUMN.test(bare(h)))
  if (at < 0) return null
  const rows = lines.slice(2).map(cellsOf).map((c): Row => ({ spans: spansOf(c[at] ?? ''), when: bare(c[at] ?? ''), cells: head.flatMap((name, i) => (i === at || !c[i] ? [] : [{ name, text: c[i] }])) }))
  const read = rows.filter((r) => r.spans.length)
  if (!read.length || read.length * 2 < rows.length) return null // '때'라는 칸에 초가 아닌 글이 든 표
  return { title, rows, end: Math.max(...read.flatMap((r) => r.spans.map(([a, b]) => b ?? a))) }
}

// 글을 제목마다, 초가 적힌 표마다 끊는다. 나머지는 손대지 않은 마크다운
export function partsOf(text: string): Part[] {
  const lines = text.split('\n')
  const parts: Part[] = []
  let own: string[] = []
  let heading: string | null = null
  let last = ''
  let fence = false
  const flush = () => {
    if (own.some((l) => l.trim())) parts.push({ kind: 'text', heading, text: own.join('\n') })
    own = []
    heading = null
  }
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('```')) fence = !fence
    const h = !fence && /^#{1,6} (.*)/.exec(lines[i])
    if (h) {
      flush()
      heading = last = bare(h[1])
    }
    if (!fence && lines[i].startsWith('|') && /^\|[\s|:-]+$/.test(lines[i + 1] ?? '')) {
      let end = i + 2
      while (lines[end]?.startsWith('|')) end++
      const table = timedOf(lines.slice(i, end), last)
      if (table) {
        flush()
        parts.push({ kind: 'table', table })
      } else own.push(...lines.slice(i, end))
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
  const starts = table.rows.flatMap((r) => r.spans.map(([a]) => a)).sort((a, b) => a - b)
  return table.rows.flatMap((r, i) => (r.spans.some(([a, b]) => t >= a && t < (b ?? starts.find((s) => s > a) ?? Infinity)) ? [i] : []))
}
export const nextStart = (table: Timed, t: number) => table.rows.flatMap((r) => r.spans.map(([a]) => a)).filter((a) => a > t).sort((a, b) => a - b)[0] ?? null
