// 글 그리기의 앞 절반: 마크다운 비슷한 글을 "블록" 목록으로 나눈다 (순수 함수, 새 패키지 없음 — spec-conversation-viewers 정한 것 6).
// HTML을 만들지 않는다. 그리기(RichText.tsx)가 이 블록을 React 요소로 직접 그리므로 글 속 꺾쇠 · <script>는 글자로 남는다.
// 다루는 것: 문단(줄바꿈 유지) · 제목(#) · 목록(- * + / 1. 1)) · 코드 블록(```) · 표(|, 둘째 줄이 구분선일 때) · 인용(>) · 가름줄(---)
// 다루지 않는 것은 글자 그대로 문단에 남는다 (기울임 *, 그림, HTML 등). 링크 [](…)는 켠 화면에서만

export type TableAlign = 'left' | 'center' | 'right' | null

// 겹친 목록 (이슈 #52 · spec-conversation-viewers 14-4): 단마다 제 목록 — 번호인지 점인지 · 시작 번호를 단마다 따로 가진다.
// 하위 목록은 부모 항목의 lists에 든다 (한 항목 아래 종류가 바뀌면 하위 목록이 둘 이상)
// check = 할 일 상자의 줄 (켠 화면만, docs/spec/spec-document-checkbox.md 2절). line = 글의 몇째 줄 (0부터). text에는 [ ]가 그대로 있다
export interface RichListItem {
  text: string
  check?: { line: number; done: boolean }
  lists: RichList[]
}
export interface RichList {
  type: 'list'
  ordered: boolean
  start: number
  items: RichListItem[]
}

export type RichBlock =
  | { type: 'paragraph'; lines: string[] }
  | { type: 'heading'; level: number; text: string }
  | RichList
  | { type: 'code'; lang: string; text: string }
  | { type: 'table'; head: string[]; align: TableAlign[]; rows: string[][] }
  | { type: 'quote'; lines: string[] }
  | { type: 'rule' }
  | { type: 'plain'; text: string } // 그릴 요소가 너무 많아 글자 그대로 두는 나머지

// 줄 하나를 보는 함수는 모두 줄의 길이만큼만 걷는다. 빈칸을 두 번 세는 정규식(\s+(.*?)\s*)은 빈칸 수천 개에서 멈춘다 → 앞만 정규식으로 보고 끝은 자른다
const FENCE = /^ {0,3}```/
const FENCE_END = /^ {0,3}```\s*$/
const HEADING = /^ {0,3}(#{1,6})(?=\s)/
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+([^]*)$/
const RULE = /^ {0,3}([-*_])/
const QUOTE = /^ {0,3}>\s?([^]*)$/

// 여는 ``` 줄이면 언어 이름, 아니면 null
function fenceLang(line: string): string | null {
  const open = FENCE.exec(line)
  if (!open) return null
  const rest = line.slice(open[0].length)
  return rest.includes('`') ? null : /^\S*/.exec(rest.trimStart())![0]
}
function headingOf(line: string): { level: number; text: string } | null {
  const open = HEADING.exec(line)
  if (!open) return null
  const rest = line.slice(open[0].length).trimEnd()
  let end = rest.length
  while (end > 0 && rest[end - 1] === '#') end--
  return { level: open[1].length, text: rest.slice(0, end).trim() }
}
// 같은 글자 셋부터, 사이에는 빈칸만
function isRule(line: string): boolean {
  const mark = RULE.exec(line)?.[1]
  if (!mark) return false
  let n = 0
  for (const ch of line) {
    if (ch === mark) n++
    else if (ch.trim() !== '') return false
  }
  return n >= 3
}
// 표의 구분선: |---|:-:| 꼴
function isTableSep(line: string): boolean {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').every((cell) => /^:?-+:?$/.test(cell.trim()))
}

function isTableRow(line: string) {
  return line.trim().startsWith('|')
}

export function splitTableRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  // \| 는 칸 안의 글자 |
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|'
      i++
    } else if (ch === '|') {
      cells.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  cells.push(cur.trim())
  return cells
}

function alignOf(cell: string): TableAlign {
  const c = cell.trim()
  const l = c.startsWith(':')
  const r = c.endsWith(':')
  return l && r ? 'center' : r ? 'right' : l ? 'left' : null
}

// 들여쓰기 너비 (탭 하나 = 빈칸 2개)
function widthOf(indent: string) {
  return indent.replace(/\t/g, '  ').length
}

// 겹침은 4단까지 (더 깊은 줄은 4단째의 형제로)
const MAX_LIST_LEVELS = 4

// 목록 표시 바로 뒤의 [ ] · [x] · [X]. 그 뒤는 빈칸이거나 줄의 끝 — [x](주소)는 고리다
export const CHECK_BOX = /^\[([ xX])\](?=\s|$)/

// 들여 쓴 ```이 열려 있는 줄들. 목록 아래의 코드는 덩이로 읽지 않으므로, 그 안의 [ ]가 상자가 되지 않게 따로 센다.
// 목록 안에서 연 것은 그 항목보다 덜 들여 쓴 줄에서도 끝난다
// 탭은 여기서만 4칸 자리까지로 센다 (마크다운의 규칙). 2칸으로 세면 `1. ```js` 다음의 탭 줄이 항목 밖이 되어 코드가 끝난 것으로 보인다
function columnOf(lead: string): number {
  let at = 0
  for (const ch of lead) at += ch === '\t' ? 4 - (at % 4) : 1
  return at
}
function fencedLines(lines: string[]): boolean[] {
  let open: { size: number; inside: number; deepest: number } | null = null // deepest = 닫는 줄이 들여 쓸 수 있는 너비
  let items: number[] = [] // 열린 항목들의 글이 서는 너비, 바깥 → 안
  return lines.map((line) => {
    if (line.trim() === '') return open !== null
    const width = columnOf(/^\s*/.exec(line)![0])
    if (open && width >= open.inside) {
      const end = /^\s*(`{3,})\s*$/.exec(line)
      if (end && end[1].length >= open.size && width <= open.deepest) open = null
      return true
    }
    open = null
    items = items.filter((at) => at <= width)
    const lead = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)*/.exec(line)![0]
    if (lead.trim() !== '') items.push(columnOf(lead))
    const ticks = /^`{3,}/.exec(line.slice(lead.length))
    const inside = items.at(-1) ?? 0
    if (ticks && !line.includes('`', lead.length + ticks[0].length)) open = { size: ticks[0].length, inside, deepest: Math.max(inside + 3, width) }
    return false
  })
}

// 목록 블록 하나를 읽는다. lines[i]는 목록 항목 줄. 돌려주는 next = 목록 다음 줄 번호
// 단 가르기: 앞 단보다 빈칸 2개 이상 더 들여 쓰면 앞 항목의 하위 단 ("- " 아래 2칸, "1. " 아래 3칸 모두 한 단).
// 덜 들여 쓰면 그 너비에 맞는 바깥 단으로 돌아간다. 맨 바깥 단에서 종류(번호 / 점)가 바뀌면 새 목록 블록
function parseList(lines: string[], i: number, fenced: boolean[] | null): { list: RichList; next: number } {
  const first = LIST_ITEM.exec(lines[i])!
  const newList = (marker: string): RichList => {
    const ordered = /\d/.test(marker)
    return { type: 'list', ordered, start: ordered ? Number.parseInt(marker, 10) : 1, items: [] }
  }
  const root = newList(first[2])
  // 열린 단들: 바깥 → 안. indent = 그 단 항목의 들여쓰기 너비
  const stack: { list: RichList; indent: number }[] = [{ list: root, indent: widthOf(first[1]) }]
  let last: RichListItem | null = null
  while (i < lines.length) {
    const cur = lines[i]
    const m = LIST_ITEM.exec(cur)
    if (m) {
      const w = widthOf(m[1])
      const ordered = /\d/.test(m[2])
      // 바깥 단으로 돌아가기. 두 단 사이 너비면 (바로 바깥 단 + 2 이상) 안쪽 단의 형제로 본다
      while (stack.length > 1 && stack[stack.length - 1].indent > w && stack[stack.length - 2].indent + 2 > w) stack.pop()
      let top = stack[stack.length - 1]
      if (w >= top.indent + 2 && last && stack.length < MAX_LIST_LEVELS) {
        // 하위 단: 앞 항목 아래 새 목록
        const sub = newList(m[2])
        last.lists.push(sub)
        top = { list: sub, indent: w }
        stack.push(top)
      } else if (top.list.ordered !== ordered) {
        if (stack.length === 1) break // 맨 바깥 단에서 종류가 바뀌면 새 목록 블록
        // 안쪽 단에서 종류가 바뀌면 같은 부모 아래 새 목록
        const parent = stack[stack.length - 2].list
        const owner = parent.items[parent.items.length - 1]
        const sub = newList(m[2])
        owner.lists.push(sub)
        top = { list: sub, indent: top.indent }
        stack[stack.length - 1] = top
      }
      last = { text: m[3], lists: [] }
      const box = fenced && !fenced[i] && CHECK_BOX.exec(m[3])
      if (box) last.check = { line: i, done: box[1] !== ' ' }
      top.list.items.push(last)
      i++
      continue
    }
    // 들여 쓴 이어지는 줄은 앞 항목에 붙인다. 빈 줄 하나 뒤에 목록이 이어지면 같은 목록
    if (cur.trim() !== '' && /^\s+/.test(cur) && last) {
      last.text += '\n' + cur.trim()
      i++
      continue
    }
    if (cur.trim() === '' && i + 1 < lines.length && LIST_ITEM.test(lines[i + 1])) {
      i++
      continue
    }
    break
  }
  return { list: root, next: i }
}

function startsBlock(line: string, next: string | undefined) {
  return fenceLang(line) !== null || HEADING.test(line) || LIST_ITEM.test(line) || isRule(line) || QUOTE.test(line) || (isTableRow(line) && next !== undefined && isTableSep(next))
}

// 글 하나가 그릴 요소의 한도. 넘는 덩이부터 끝까지는 글자 그대로 한 덩이로 둔다 (넓은 머리 줄 하나와 | 줄 수천 개면 8KB가 칸 400만 개가 된다)
export const MAX_ELEMENTS = 20_000
// 줄 하나가 그릴 요소를 어림한다 (실제보다 적지 않게): 줄과 줄바꿈 둘 + 코드 · 굵게 · 고리
function elementsIn(line: string): number {
  let n = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '[') n += 4
    else if (ch === '`') n += 2 // 코드 하나에 적어도 둘
    else if (ch === '*') n++ // 굵게 하나에 넷
  }
  return 2 + Math.ceil(n / 4)
}
// 표의 열 수 = 가장 넓은 줄. 줄이 십만이 넘을 수 있어 Math.max(...줄들)로 세지 않는다
export function columnsOf(table: { head: string[]; rows: string[][] }): number {
  let cols = table.head.length
  for (const row of table.rows) if (row.length > cols) cols = row.length
  return cols
}

export function parseRichText(src: string, checks = false): RichBlock[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const fenced = checks ? fencedLines(lines) : null
  const blocks: RichBlock[] = []
  let i = 0
  let elements = 0
  let from = 0 // 마지막 덩이의 첫 줄
  // 방금 넣은 덩이까지 세어 한도를 넘으면 그 덩이부터 글자 그대로
  const full = () => {
    const last = blocks.at(-1)
    if (!last) return false
    if (last.type === 'table') elements += (columnsOf(last) + 1) * (last.rows.length + 1)
    if (last.type === 'code') elements += 4
    else for (let at = from; at < i && elements <= MAX_ELEMENTS; at++) elements += elementsIn(lines[at])
    if (elements <= MAX_ELEMENTS) return false
    blocks[blocks.length - 1] = { type: 'plain', text: lines.slice(from).join('\n').trimEnd() }
    return true
  }
  while (i < lines.length) {
    if (i > from && full()) return blocks
    from = i
    const line = lines[i]
    if (line.trim() === '') {
      i++
      continue
    }
    // 코드 블록: 닫는 ``` 가 없으면 끝까지
    const lang = fenceLang(line)
    if (lang !== null) {
      const body: string[] = []
      i++
      while (i < lines.length && !FENCE_END.test(lines[i])) body.push(lines[i++])
      i++ // 닫는 줄
      blocks.push({ type: 'code', lang, text: body.join('\n') })
      continue
    }
    const heading = headingOf(line)
    if (heading) {
      blocks.push({ type: 'heading', ...heading })
      i++
      continue
    }
    if (isRule(line)) {
      blocks.push({ type: 'rule' })
      i++
      continue
    }
    // 표: 첫 줄이 | 로 시작하고 다음 줄이 구분선일 때만
    if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = splitTableRow(line)
      const align = splitTableRow(lines[i + 1]).map(alignOf)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && isTableRow(lines[i])) rows.push(splitTableRow(lines[i++]))
      blocks.push({ type: 'table', head, align, rows })
      continue
    }
    if (QUOTE.test(line)) {
      const body: string[] = []
      while (i < lines.length) {
        const q = QUOTE.exec(lines[i])
        if (!q) break
        body.push(q[1])
        i++
      }
      blocks.push({ type: 'quote', lines: body })
      continue
    }
    if (LIST_ITEM.test(line)) {
      const { list, next } = parseList(lines, i, fenced)
      blocks.push(list)
      i = next
      continue
    }
    // 문단: 빈 줄이나 다른 블록이 나올 때까지
    const para: string[] = [line]
    i++
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i], lines[i + 1])) para.push(lines[i++])
    blocks.push({ type: 'paragraph', lines: para })
  }
  if (i > from) full()
  return blocks
}

// 할 일 상자가 있는 줄들 (0부터). 글 전체로 부른다 — 자른 글로 정하면 코드 안의 줄이 상자가 될 수 있다 (docs/security/security-documents.md DC27)
export function checkLines(src: string): Set<number> {
  const out = new Set<number>()
  const walk = (list: RichList) => {
    for (const { check, lists } of list.items) {
      if (check) out.add(check.line)
      lists.forEach(walk)
    }
  }
  for (const b of parseRichText(src, true)) if (b.type === 'list') walk(b)
  return out
}

// 글 속 조각: `코드` · **굵게** · [글](주소) (링크는 켤 때만). 나머지는 글자 그대로 (18절 4 · 5)
// href가 없는 링크 = 상대 경로: 누르지 못하는 글 (title에 경로)
export type RichInline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; parts: RichInline[] }
  | { type: 'link'; href?: string; title: string; parts: RichInline[] }

// 주소 → 고리로 쓸 것. http · https만 href를 준다. 상대 경로는 title만. 그 밖(javascript: · data: · //host · 계정 든 주소 …)은 null = 글자 그대로
export function linkTarget(dest: string): { href?: string; title: string } | null {
  if (!dest || /[\s\\<>\u0000-\u001f\u007f]/.test(dest) || dest.startsWith('//')) return null
  if (!/^[a-z][a-z0-9+.-]*:/i.test(dest)) return { title: dest }
  if (!/^https?:\/\//i.test(dest)) return null
  try {
    const url = new URL(dest)
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return null
    return { href: url.href, title: url.href }
  } catch {
    return null
  }
}

const HOLE = '\0' // 코드 · 링크 주소 자리를 가려 둔 글자 (길이는 그대로라 자리가 원래 글과 맞는다)
const MAX_DEST = 2000

interface InlineLink {
  start: number
  close: number // 글을 닫는 ]
  end: number
  target: { href?: string; title: string }
}

// 여는 괄호 → 짝이 맞는 닫는 괄호. 빈칸이나 가린 자리를 넘는 짝은 없다
function parensIn(mask: string): Map<number, number> {
  const out = new Map<number, number>()
  let opens: number[] = []
  for (let i = 0; i < mask.length; i++) {
    const ch = mask[i]
    if (ch === '(') opens.push(i)
    else if (ch === ')') {
      const open = opens.pop()
      if (open !== undefined) out.set(open, i)
    } else if ((ch === ' ' || ch === HOLE) && opens.length) opens = []
  }
  return out
}

// [글](주소)를 찾는다. mask = 코드를 가린 글. 글의 [ ] 와 주소의 ( ) 는 짝이 맞아야 한다. 그림 ![…](…)은 링크가 아니다
function findLinks(mask: string): InlineLink[] {
  const out: InlineLink[] = []
  const opens: number[] = []
  const closes = parensIn(mask)
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === '[') opens.push(i)
    if (mask[i] !== ']') continue
    const start = opens.pop()
    if (start === undefined || mask[i + 1] !== '(' || mask[start - 1] === '!' || !mask.slice(start + 1, i).trim()) continue
    const j = closes.get(i + 1)
    const target = j !== undefined && j - i - 2 < MAX_DEST ? linkTarget(mask.slice(i + 2, j)) : null
    if (!target) continue
    while (out.length && out[out.length - 1].start > start) out.pop() // 글 속의 링크보다 바깥이 먼저
    out.push({ start, close: i, end: j! + 1, target })
    i = j!
  }
  return out
}

// 굵게: **…** (같은 줄 안, 비어 있지 않을 때, 짧은 쪽부터). 코드 · 링크를 품은 것은 ** 안쪽에 빈칸이 붙어 있지 않을 때만 (src/** 와 `x` …)
function findStrong(mask: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = []
  const re = /\*\*([^*\n](?:[^\n]*?[^*\n])??)\*\*/g
  let m: RegExpExecArray | null
  while ((m = re.exec(mask))) {
    if (m[1].includes(HOLE) && m[1] !== m[1].trim()) re.lastIndex = m.index + 2
    else out.push({ start: m.index, end: re.lastIndex })
  }
  return out
}

// 코드: 여는 ` 묶음과 같은 길이의 ` 묶음까지. 같은 길이가 없으면 뒤에 있는 가장 긴 것에 맞춰 짧게 연다.
// 정규식 /(`+)(.+?)\1(?!`)/과 같은 답을, 뒤의 가장 긴 묶음을 먼저 세어 두고 한 번만 걸어 찾는다
interface CodeSpan {
  start: number
  end: number
  text: string
}
function findCodes(src: string): CodeSpan[] {
  const runs = [...src.matchAll(/`+/g)].map((m) => ({ at: m.index, size: m[0].length }))
  const later = new Array<number>(runs.length + 1).fill(0) // later[k] = k번째부터의 묶음 가운데 가장 긴 것
  for (let k = runs.length - 1; k >= 0; k--) later[k] = Math.max(later[k + 1], runs[k].size)
  const out: CodeSpan[] = []
  for (let k = 0; k < runs.length; k++) {
    const { at, size } = runs[k]
    const self = Math.floor((size - 1) / 2) // 묶음 하나가 제 안에서 열고 닫는 길이 (``` = ` ` `)
    const n = Math.min(size, Math.max(later[k + 1], self))
    if (n < 1) continue
    let close = k
    if (n > self) do close++
      while (runs[close].size < n)
    const end = runs[close].at + runs[close].size
    out.push({ start: at, end, text: src.slice(at + n, end - n) })
    k = close
  }
  return out
}

export function parseInline(src: string, links = false): RichInline[] {
  // 코드를 먼저 (한 줄 안 — 그리기가 줄마다 부른다). 코드 안의 ** · [ 는 글자 그대로
  const codes = findCodes(src)
  let mask = ''
  for (const c of codes) mask += src.slice(mask.length, c.start) + HOLE.repeat(c.end - c.start)
  mask += src.slice(mask.length)
  const found = links ? findLinks(mask) : []
  let bare = ''
  for (const l of found) bare += mask.slice(bare.length, l.close) + HOLE.repeat(l.end - l.close)
  const strongs = findStrong(bare + mask.slice(bare.length))

  // 모두 한 번만 늘어놓고 자리로 찾는다 — 조각마다 전체를 다시 거르면 조각 수의 제곱이 된다
  type Node = { start: number; end: number; kind: 'code' | 'link' | 'strong'; make: (inStrong: boolean, inLink: boolean) => RichInline }
  const nodes: Node[] = [
    ...codes.map((c): Node => ({ start: c.start, end: c.end, kind: 'code', make: () => ({ type: 'code', text: c.text }) })),
    ...found.map((l): Node => ({ start: l.start, end: l.end, kind: 'link', make: (inStrong) => ({ type: 'link', ...l.target, parts: build(l.start + 1, l.close, inStrong, true) }) })),
    ...strongs.map((s): Node => ({ start: s.start, end: s.end, kind: 'strong', make: (_, inLink) => ({ type: 'strong', parts: build(s.start + 2, s.end - 2, true, inLink) }) })),
  ].sort((a, b) => a.start - b.start)
  const firstFrom = (from: number) => {
    let [low, high] = [0, nodes.length]
    while (low < high) {
      const mid = (low + high) >> 1
      if (nodes[mid].start < from) low = mid + 1
      else high = mid
    }
    return low
  }
  // [from, to) 를 조각으로. 안에 다 들어오는 것만 쓴다
  const build = (from: number, to: number, inStrong: boolean, inLink: boolean): RichInline[] => {
    const out: RichInline[] = []
    let at = from
    for (let k = firstFrom(from); k < nodes.length && nodes[k].start < to; k++) {
      const node = nodes[k]
      if (node.start < at || node.end > to || (inStrong && node.kind === 'strong') || (inLink && node.kind === 'link')) continue
      if (node.start > at) out.push({ type: 'text', text: src.slice(at, node.start) })
      out.push(node.make(inStrong, inLink))
      at = node.end
    }
    if (at < to) out.push({ type: 'text', text: src.slice(at, to) })
    return out
  }
  return build(0, src.length, false, false)
}
