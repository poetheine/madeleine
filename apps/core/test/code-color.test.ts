// 코드 색 시험 (docs/spec/spec-conversation-viewers.md 16절): 언어 이름 · 할지 말지 · 색 구간과 강조 나누기 · 진짜 문법에서 글자 그대로.
// 돌리는 길 (저장소 맨 위에서): packages/ligand/node_modules/.bin/vitest run --globals --root apps/core/test
// 글은 목업이다
import { GRAMMARS } from '../../../packages/foundry/src/shared/ui/rich-text/code-color'
import { CODE_LANGS, codeLang, colorableLang, isLongCode, MAX_CODE_LINE_CHARS, MAX_CODE_LINES, type CodeLang } from '../../../packages/foundry/src/shared/ui/rich-text/code-lang'
import { matchRanges, splitCode, tokensToRuns, type CodeSegment } from '../../../packages/foundry/src/shared/ui/rich-text/code-runs'
import { loadGrammars, tokenize } from '../../../packages/foundry/src/shared/ui/rich-text/code-tokenize'
import { highlightPattern } from '../../../packages/foundry/src/shared/ui/rich-text/RichText'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const join = (segs: CodeSegment[]) => segs.map((s) => s.pieces.map((p) => p.text).join('')).join('')
const base = { light: '#000000', dark: '#ffffff' }

describe('언어 이름', () => {
  it('별칭 · 대소문자', () => {
    expect(['ts', 'TSX', 'bash', 'sh', 'zsh', 'shell', 'py', 'yml', 'md'].map(codeLang)).toEqual(['typescript', 'tsx', 'shellscript', 'shellscript', 'shellscript', 'shellscript', 'python', 'yaml', 'markdown'])
  })
  it('모르는 언어 · 없음 · 물려받은 이름', () => {
    expect(['', 'brainfun', 'constructor', '__proto__', 'ts:a.ts'].map(codeLang)).toEqual([null, null, null, null, null])
  })
})

describe('할지 말지', () => {
  it('줄 수의 경계', () => {
    expect(isLongCode(Array(MAX_CODE_LINES).fill('a').join('\n'))).toBe(false)
    expect(isLongCode(Array(MAX_CODE_LINES + 1).fill('a').join('\n'))).toBe(true)
  })
  it('아주 긴 한 줄 (가운데 · 끝)', () => {
    const long = 'x'.repeat(MAX_CODE_LINE_CHARS + 1)
    expect([`a\n${long}\nb`, `a\n${long}`, long.slice(1)].map(isLongCode)).toEqual([true, true, false])
  })
  it('빈 글은 하지 않는다', () => {
    expect([colorableLang('ts', ' \n'), colorableLang('ts', 'a'), colorableLang('', 'a')]).toEqual([null, 'typescript', null])
  })
})

describe('색 조각 → 색 구간', () => {
  it('사이의 줄바꿈 · 빈칸은 앞 구간에, 기본 색은 -1, 이웃 같은 색은 합친다', () => {
    const red = { light: '#AA0000', dark: '#ff0000' }
    const r = tokensToRuns('ab\n cd e', [{ content: 'ab', offset: 0, ...red }, { content: ' ', offset: 3, ...base }, { content: 'cd', offset: 4, ...red }, { content: ' e', offset: 6, ...base }], base)
    expect(r).toEqual({ styles: [['#aa0000', '#ff0000']], runs: [6, 0, 2, -1] })
  })
  it('원문과 어긋나면 null', () => {
    expect(tokensToRuns('abc', [{ content: 'x', offset: 0 }], base)).toBe(null)
    expect(tokensToRuns('abc', [{ content: 'bc', offset: 1 }, { content: 'a', offset: 0 }], base)).toBe(null)
    expect(tokensToRuns('abc', [{ content: 'bcd', offset: 1 }], base)).toBe(null)
  })
  it('색 꼴이 아니면 기본 색', () => {
    expect(tokensToRuns('a', [{ content: 'a', offset: 0, light: 'url(x)', dark: '#fff' }], base)).toEqual({ styles: [], runs: [1, -1] })
  })
})

describe('색 구간 + 강조 나누기', () => {
  it('색도 강조도 없으면 한 조각, 빈 글은 0', () => {
    expect(splitCode('abc', [], [])).toEqual([{ start: 0, mark: false, pieces: [{ start: 0, text: 'abc', style: -1 }] }])
    expect(splitCode('', [], [])).toEqual([])
  })
  it('강조가 색 경계를 넘어도 강조 하나', () => {
    const s = splitCode('abcdef', [2, 0, 2, 1, 2, -1], [{ from: 1, to: 5 }])
    expect(s.map((x) => [x.mark, x.pieces.map((p) => `${p.text}${p.style}`)])).toEqual([
      [false, ['a0']],
      [true, ['b0', 'cd1', 'e-1']],
      [false, ['f-1']],
    ])
  })
  it('글이 뒤에 더 붙으면 나머지는 기본 색', () => {
    expect(splitCode('abcd', [2, 0], [])[0].pieces).toEqual([
      { start: 0, text: 'ab', style: 0 },
      { start: 2, text: 'cd', style: -1 },
    ])
  })
  it('맞닿은 강조 · 처음과 끝의 강조', () => {
    const s = splitCode('aaab', [1, 0, 3, 1], matchRanges('aaab', highlightPattern('a')))
    expect([s.length, s.filter((x) => x.mark).length, join(s)]).toEqual([4, 3, 'aaab'])
  })
  it('대소문자 · 정규식 글자 · 빈 검색어', () => {
    expect(matchRanges('A.b a.B axb', highlightPattern('a.b'))).toEqual([{ from: 0, to: 3 }, { from: 4, to: 7 }])
    expect(matchRanges('abc', highlightPattern('  '))).toEqual([])
  })
})

const SAMPLES: Record<CodeLang, string> = {
  typescript: "import a from 'a'\n\n// 주석 😀\r\nexport const f = <T,>(x: T): number => /a+/g.test('<b>') ? 1 : 2\n",
  tsx: 'const A = () => <div className="a">{x} &lt; 글</div>',
  javascript: "const s = `a${1 + 2}b` // </script>",
  jsx: '<A b={1}>t</A>',
  json: '{ "a": [1, true, null], "b": "<script>" }',
  jsonc: '{ /* c */ "a": 1 }',
  shellscript: 'for f in *.txt; do echo "$f" | grep x; done # 끝',
  python: 'def f(x: int) -> str:\n\treturn f"{x!r}"  # c',
  css: '.a:hover { color: #fff; margin: 0 auto !important; }',
  html: '<p class="a">x</p>\n<script>let a = 1</script>\n<style>.a{color:red}</style>',
  sql: "SELECT a, count(*) FROM t WHERE b = 'x' -- c",
  yaml: 'a: 1\nb:\n  - "x" # c\n',
  toml: '[a]\nb = "c" # d',
  markdown: '# 제목\n\n**굵게** `code`\n\n```ts\nconst a = 1\n```',
  diff: '--- a\n+++ b\n@@ -1 +1 @@\n-old\n+new',
}

// 화면이 실제로 쓰는 언어별 표에서 받는다
const all = (await Promise.all(Object.values(GRAMMARS).map((load) => load()))).flatMap((m) => m.default)

describe('진짜 문법 (JavaScript 정규식 엔진)', () => {
  it('표의 언어 = 언어 목록', () => {
    expect(Object.keys(GRAMMARS).sort()).toEqual([...CODE_LANGS].sort())
  })
  loadGrammars(all.filter((g, i) => all.findIndex((h) => h.name === g.name) === i))
  for (const lang of CODE_LANGS)
    it(`${lang}: 색이 있고 글자 그대로`, () => {
      const text = SAMPLES[lang]
      const r = tokenize(text, lang)!
      let sum = 0
      for (let i = 0; i < r.runs.length; i += 2) sum += r.runs[i]
      expect(sum).toBe(text.length)
      expect(r.styles.length > 0).toBe(true)
      expect(join(splitCode(text, r.runs, matchRanges(text, /a/giu)))).toBe(text)
    })
})
