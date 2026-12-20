// 코드 색 구간 + 검색어 강조 (spec-conversation-viewers 16절). 순수 함수.
// 색 구간은 글을 들고 있지 않고 "길이"만 센다 — 그리는 글은 늘 원문을 잘라 쓰므로 글자가 바뀌지 않는다

export interface CodeRuns {
  styles: [light: string, dark: string][] // 밝은 · 어두운 화면의 글자색
  runs: number[] // [길이, 색 번호(-1 = 기본 글자색)] 를 이어 붙인 것. 길이의 합 = 원문 길이
}

export interface CodePiece {
  start: number
  text: string
  style: number // styles의 번호, -1 = 기본 글자색
}
export interface CodeSegment {
  start: number
  mark: boolean // 검색어 강조 하나 = 구간 하나 (색 경계를 넘어도 갈라지지 않는다)
  pieces: CodePiece[]
}

export interface Range {
  from: number
  to: number
}

// 검색어가 걸린 자리들 (겹치지 않게, 앞에서부터)
export function matchRanges(text: string, pattern: RegExp | null): Range[] {
  if (!pattern || !text) return []
  const out: Range[] = []
  pattern.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = pattern.exec(text))) {
    if (m[0] === '') {
      pattern.lastIndex++
      continue
    }
    out.push({ from: m.index, to: m.index + m[0].length })
  }
  return out
}

export interface ColorToken {
  content: string
  offset: number
  light?: string
  dark?: string
}

const HEX = /^#[0-9a-f]{3,8}$/i

// 색 조각(토큰) → 색 구간. 조각이 원문과 어긋나면 null (색 없이 그린다).
// 조각 사이 빈 곳(줄바꿈 등)과 빈칸뿐인 조각은 앞 구간에 붙인다 — 요소 수를 줄인다
export function tokensToRuns(text: string, tokens: ColorToken[], base: { light: string; dark: string }): CodeRuns | null {
  const styles: [string, string][] = []
  const index = new Map<string, number>()
  const runs: number[] = []
  const push = (length: number, style: number) => {
    if (length <= 0) return
    if (runs.length && runs[runs.length - 1] === style) runs[runs.length - 2] += length
    else runs.push(length, style)
  }
  const last = () => (runs.length ? runs[runs.length - 1] : -1)
  const styleOf = (t: ColorToken) => {
    const light = t.light?.toLowerCase() ?? ''
    const dark = t.dark?.toLowerCase() ?? ''
    if (!HEX.test(light) || !HEX.test(dark)) return -1
    if (light === base.light.toLowerCase() && dark === base.dark.toLowerCase()) return -1
    const key = light + dark
    let i = index.get(key)
    if (i === undefined) {
      i = styles.length
      styles.push([light, dark])
      index.set(key, i)
    }
    return i
  }
  let at = 0
  for (const t of tokens) {
    if (t.offset < at || !text.startsWith(t.content, t.offset)) return null
    push(t.offset - at, last())
    push(t.content.length, t.content.trim() === '' ? last() : styleOf(t))
    at = t.offset + t.content.length
  }
  push(text.length - at, last())
  return { styles, runs }
}

// 원문을 색 구간과 강조 자리로 나눈다. runs가 글보다 짧으면 나머지는 기본 글자색 (글이 뒤에 더 붙은 동안)
export function splitCode(text: string, runs: readonly number[], ranges: readonly Range[]): CodeSegment[] {
  const out: CodeSegment[] = []
  let run = 0
  let runEnd = runs.length ? runs[0] : text.length
  let at = 0
  const take = (to: number, mark: boolean) => {
    if (to <= at) return
    const seg: CodeSegment = { start: at, mark, pieces: [] }
    while (at < to) {
      while (runEnd <= at) {
        run += 2
        runEnd = run < runs.length ? runEnd + runs[run] : text.length
      }
      const end = Math.min(to, runEnd)
      seg.pieces.push({ start: at, text: text.slice(at, end), style: run < runs.length ? runs[run + 1] : -1 })
      at = end
    }
    out.push(seg)
  }
  for (const r of ranges) {
    take(r.from, false)
    take(Math.min(r.to, text.length), true)
  }
  take(text.length, false)
  return out
}
