import type { MarkdownRenderer } from 'vitepress-react'

// 자동 고리(`<https://…>`)를 JSX보다 먼저 읽는다 (이슈 #114, 명세 9-2 1 — 2026-12-15 plan-vps-relay.md에서 다시 겪음).
//
// 포크(vitepress-react 2.1.0)는 글 속의 꺾쇠를 JSX로 넘기는 규칙 둘(`vp_element_inline` · `vp_element_block`)을 markdown-it 규칙 맨 앞쪽
// (inline은 `text` 앞, block은 `html_block` 앞)에 건다. 그 규칙의 태그 읽기(`readTag`)는 `<` 뒤 영문자부터 `>`까지를 태그로 보고,
// `>` 앞이 `/`이면 스스로 닫힌 요소로 친다. 그래서 `/`로 끝나는 주소의 자동 고리 `<https://example.com/a/>`가 JSX 요소
// `<https://example.com/a/>`로 넘어가고, 쪽 변환(compileReactSrc → transformWithOxc)이 `[PARSE_ERROR] Unexpected token`으로 멈춘다.
// `/`로 끝나지 않는 자동 고리는 닫는 태그를 못 찾아 JSX 규칙이 물러나므로 지나간다 (주소 끝이 `.md`인 것도 같음).
//
// 고치는 길: 그 두 규칙보다 앞에 markdown-it 자신의 자동 고리 규칙을 한 번 더 건다. CommonMark에서 `<scheme:…>` · `<메일>`은 자동 고리가 먼저다.
// 자동 고리 꼴이 아니면(빈칸이 있는 `<Foo bar />`, 쌍점 없는 `<Foo/>` 등) 그대로 물러나 포크의 JSX 규칙이 전처럼 읽는다. 포크 · 설치본은 고치지 않는다.
//
// 순서: 포크는 markdown.config 훅이 끝난 뒤에 자기 규칙을 `text` · `html_block` 바로 앞에 넣는다 → 여기서 같은 자리 앞에 넣은 규칙이 그보다 앞에 선다.

// markdown-it 자동 고리 규칙(rules_inline/autolink.mjs)의 두 꼴과 같다: 꺾쇠 안이 scheme:… 또는 메일 주소
const AUTOLINK_LINE =
  /^<(?:[a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^<>\x00-\x20]*|[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*)>/

type Rule = { name: string; fn: (...args: never[]) => boolean }
type BlockState = { src: string; bMarks: number[]; tShift: number[]; eMarks: number[] }

// markdown-it의 이름 붙은 규칙 함수를 꺼낸다 (Ruler.__rules__ — markdown-it 14의 내부 칸. 없으면 바로 알린다)
function ruleFn(ruler: unknown, name: string) {
  const rule = (ruler as { __rules__?: Rule[] }).__rules__?.find((r) => r.name === name)
  if (!rule) throw new Error(`docs-server autolink-first: markdown-it 규칙 '${name}'을 찾지 못함 (markdown-it 판이 바뀌었나)`)
  return rule.fn
}

export function autolinkFirst(md: MarkdownRenderer) {
  const autolink = ruleFn(md.inline.ruler, 'autolink') as (state: unknown, silent: boolean) => boolean
  const paragraph = ruleFn(md.block.ruler, 'paragraph') as (state: unknown, startLine: number, endLine: number, silent: boolean) => boolean

  // 줄 안: `<`에서 자동 고리면 markdown-it 자동 고리 토큰(link_open · text · link_close)으로
  md.inline.ruler.before('text', 'docs_autolink_first', (state, silent) => autolink(state, silent))

  // 줄 머리: 줄이 자동 고리로 시작하면 보통 문단으로 (JSX 덩이 규칙이 줄 통째를 가져가지 않게). 문단 안은 위 줄 안 규칙이 읽는다
  md.block.ruler.before('html_block', 'docs_autolink_first_block', (state, startLine, endLine, silent) => {
    const s = state as unknown as BlockState
    const line = s.src.slice(s.bMarks[startLine] + s.tShift[startLine], s.eMarks[startLine])
    if (!AUTOLINK_LINE.test(line)) return false
    return paragraph(state, startLine, endLine, silent)
  })
}
