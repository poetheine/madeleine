import type { MarkdownRenderer } from 'vitepress-react'

// 책의 원문의 자리표 (이슈 #217, docs/security/security-book-reading.md 5절 BK9). 책의 도구는 절 · 그림 · 용어의 자리에 `<a id="…"></a>`를 적는다.
// HTML은 꺼져 있어 그대로 두면 글자로 보인다 → 맨 바깥 문단의 첫머리에 이 식과 정확히 맞는 것이 있을 때만 떼어 그 문단의 id로 옮긴다. HTML을 새로 내지 않고, 다른 꼴은 모두 글자로 남는다.
// 원문에서만 건다 (config.ts — edition의 draft)
const MARK = /^<a id="([a-z][a-z0-9]*(?:-[a-z0-9]+)*)"><\/a>(?=$|\*\*)/
const MARK_MAX = 32 // 책의 스키마가 id에 거는 길이
const OURS = /^(?:app$|shell-help)/ // 화면이 쓰는 이름

type Token = { type: string; level: number; content: string; attrSet: (name: string, value: string) => void }

export function anchors(md: MarkdownRenderer) {
  md.core.ruler.before('inline', 'docs_book_anchors', (state) => {
    const tokens = state.tokens as unknown as Token[]
    const seen = new Set<string>()
    tokens.forEach((open, i) => {
      if (open.type !== 'paragraph_open' || open.level !== 0) return
      const inline = tokens[i + 1]
      const found = MARK.exec(inline.content)
      if (!found || found[1].length > MARK_MAX) return
      if (seen.has(found[1]) || OURS.test(found[1])) throw new Error(`${(state.env as { relativePath?: string }).relativePath ?? '글'}: 자리표의 이름이 겹치거나 화면이 쓰는 이름이다`)
      seen.add(found[1])
      open.attrSet('id', found[1])
      inline.content = inline.content.slice(found[0].length)
    })
  })
}
