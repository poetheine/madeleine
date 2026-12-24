// 글 그리기가 어떤 글에서도 곧 끝나는가 (docs/security/security-documents.md DC12 · 8절). 글은 모두 지어낸 것이다
import { checkLines, columnsOf, MAX_ELEMENTS, parseInline, parseRichText, type RichBlock, type RichInline, type RichList } from '../../../packages/foundry/src/shared/ui/rich-text/parse'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toBeLessThan: (n: number) => void }

const MAX = 256 * 1024
const LIMIT_MS = 300
const fill = (piece: string, n = MAX) => piece.repeat(Math.ceil(n / piece.length)).slice(0, n)
const blank = (n: number) => ' '.repeat(n)

// 그릴 요소의 수를 RichText.tsx와 같은 꼴로 센다
function elementsOf(blocks: RichBlock[]): number {
  let n = 0
  const inline = (parts: RichInline[]) => {
    for (const p of parts) {
      if (p.type !== 'text') n++
      if (p.type === 'strong' || p.type === 'link') inline(p.parts)
    }
  }
  const lines = (list: string[]) => {
    for (const l of list) {
      n += 2
      inline(parseInline(l, true))
    }
  }
  const tree = (list: RichList) => {
    n++
    for (const item of list.items) {
      n++
      lines(item.text.split('\n'))
      item.lists.forEach(tree)
    }
  }
  for (const b of blocks) {
    n++
    if (b.type === 'paragraph' || b.type === 'quote') lines(b.lines)
    else if (b.type === 'heading') inline(parseInline(b.text, true))
    else if (b.type === 'list') tree(b)
    else if (b.type === 'table') {
      const cols = columnsOf(b)
      for (const row of [b.head, ...b.rows]) {
        n += 1 + cols
        for (const cell of row) inline(parseInline(cell, true))
      }
    }
  }
  return n
}

const BLOCKS: Record<string, string> = {
  '제목 한 줄에 빈칸 500': `# a${blank(500)}b`,
  '제목 한 줄에 빈칸 2,000': `# a${blank(2000)}b`,
  '제목 한 줄에 빈칸 256KB': `# a${blank(MAX - 4)}b`,
  '코드 여는 줄의 빈칸': `\`\`\`${blank(MAX - 4)}\``,
  '코드 여는 줄의 글자': `\`\`\`${fill('a', MAX - 4)}\``,
  '구분선 같은 줄의 빈칸': `| a |\n${blank(MAX)}x`,
  '가름줄 같은 줄': `${fill('- ')}x`,
  '목록 줄의 빈칸': `- ${blank(MAX)}\u2028x`,
  '넓은 머리 줄과 빈 줄들': `${'|'.repeat(4096)}\n|-|\n${fill('|\n', 4096)}`,
  '줄이 13만인 표': `| a |\n|-|\n${fill('|\n')}`,
  '한 글자 줄들': fill('a\n'),
  '한 글자 목록': fill('- a\n'),
  '고리와 코드': fill('[a](b) `c` '),
  '굵게와 코드': fill('**a** `c` '),
  '작은 코드 덩이들': fill('```\na\n```\n'),
}
const LINES: Record<string, string> = {
  '고리와 코드 4,000쌍': '[a](b) `c` '.repeat(4000),
  '굵게와 코드 4,000쌍': '**a** `c` '.repeat(4000),
  '짝 없는 ` 묶음들': Array.from({ length: 700 }, (_, i) => '`'.repeat(700 - i)).join(' '),
  '닫지 않은 고리들': fill('[a]('),
  '겹친 [ 들': `${fill('[', MAX / 2)}${fill('](', MAX / 2)}`,
  '닫지 않은 굵게들': fill('** a'),
  '별들': fill('*'),
}

describe('어떤 글도 곧 끝난다', () => {
  for (const [name, src] of Object.entries(BLOCKS))
    it(`덩이 — ${name}`, () => {
      const t = performance.now()
      const n = elementsOf(parseRichText(src))
      expect(performance.now() - t).toBeLessThan(LIMIT_MS)
      expect(n).toBeLessThan(MAX_ELEMENTS * 1.5)
    })
  const boxes = { '할 일': fill('- [ ] 가\n'), '들여 쓴 코드의 할 일': fill('- 가\n  ```\n  - [ ] 나\n  ```\n'), '점점 들여 쓴 할 일': Array.from({ length: 700 }, (_, i) => `${blank(i)}- [ ] 가`).join('\n'), '표시만 이어진 줄': fill('- '), '표시 뒤의 빈칸': `-${blank(MAX - 2)}\`` }
  for (const [name, src] of Object.entries({ ...BLOCKS, ...boxes }))
    it(`상자의 줄 — ${name}`, () => {
      const t = performance.now()
      checkLines(src)
      expect(performance.now() - t).toBeLessThan(LIMIT_MS)
    })
  for (const [name, src] of Object.entries(LINES))
    it(`한 줄 — ${name}`, () => {
      const t = performance.now()
      parseInline(src, true)
      expect(performance.now() - t).toBeLessThan(LIMIT_MS)
    })
})

describe('한도를 넘은 자리부터 글자 그대로', () => {
  it('앞은 그리고, 남은 글자는 하나도 잃지 않는다', () => {
    const tail = `| a |\n|-|\n${'|\n'.repeat(30_000)}끝`
    const blocks = parseRichText(`# 제목\n\n첫 문단\n\n${tail}`)
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'plain'])
    const last = blocks[2]
    expect(last.type === 'plain' && last.text).toBe(tail)
  })
  it('보통 글은 끝까지 그린다', () => {
    const blocks = parseRichText(fill('오늘은 물길을 세 갈래로 나눈다. 아침과 저녁에 잰다.\n\n- 밸브를 바꾼다\n- 물을 잰다\n\n', 100_000))
    expect(blocks.some((b) => b.type === 'plain')).toBe(false)
  })
})

describe('전과 같은 답', () => {
  const head = (s: string) => parseRichText(s)[0]
  it('제목의 끝 #과 빈칸', () => {
    expect(head('## 할 것 ##  ')).toEqual({ type: 'heading', level: 2, text: '할 것' })
    expect(head('#  ###')).toEqual({ type: 'heading', level: 1, text: '' })
    expect(head('#a')).toEqual({ type: 'paragraph', lines: ['#a'] })
  })
  it('코드의 ` 묶음', () => {
    expect(parseInline('a ```b``` ``c`d`` `')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'code', text: 'b' },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'c`d' },
      { type: 'text', text: ' `' },
    ])
  })
})
