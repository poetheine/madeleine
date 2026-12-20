// 글 그리기 파서의 겹친 목록 시험 (이슈 #52 · docs/spec/spec-conversation-viewers.md 14-4).
// describe · it · expect는 vitest 전역 (--globals). 돌리는 길 (저장소 맨 위에서):
//   packages/ligand/node_modules/.bin/vitest run --globals --root apps/core/test
// 글은 목업이다
import { parseRichText, type RichBlock, type RichList } from '../../../packages/foundry/src/shared/ui/rich-text/parse'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

// 목록을 HTML 모양 글로 (비교하기 쉽게). 번호 목록의 시작 번호가 1이 아니면 start를 적는다
function html(list: RichList): string {
  const tag = list.ordered ? 'ol' : 'ul'
  const open = list.ordered && list.start !== 1 ? `<ol start=${list.start}>` : `<${tag}>`
  return open + list.items.map((it) => `<li>${it.text}${it.lists.map(html).join('')}</li>`).join('') + `</${tag}>`
}
const shape = (blocks: RichBlock[]) => blocks.map((b) => (b.type === 'list' ? html(b) : b.type))

describe('겹친 목록 — 단마다 제 ol / ul', () => {
  it('번호 목록 아래 점 목록 (3칸 들여쓰기) — 명세의 예', () => {
    const src = '1. **A**\n   - a\n     - a1\n2. **B**\n   - b'
    expect(shape(parseRichText(src))).toEqual(['<ol><li>**A**<ul><li>a<ul><li>a1</li></ul></li></ul></li><li>**B**<ul><li>b</li></ul></li></ol>'])
  })
  it('2칸 들여쓰기도 한 단', () => {
    expect(shape(parseRichText('- a\n  - b\n    - c\n- d'))).toEqual(['<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>'])
  })
  it('점 목록 아래 번호 목록은 번호, 하위 단의 번호는 1부터 따로', () => {
    expect(shape(parseRichText('- x\n  1. one\n  2. two\n- y\n  1. three'))).toEqual(['<ul><li>x<ol><li>one</li><li>two</li></ol></li><li>y<ol><li>three</li></ol></li></ul>'])
  })
  it('시작 번호는 단마다 따로', () => {
    expect(shape(parseRichText('3. c\n   7. g\n   8. h\n4. d'))).toEqual(['<ol start=3><li>c<ol start=7><li>g</li><li>h</li></ol></li><li>d</li></ol>'])
  })
  it('탭 들여쓰기도 한 단', () => {
    expect(shape(parseRichText('- a\n\t- b'))).toEqual(['<ul><li>a<ul><li>b</li></ul></li></ul>'])
  })
  it('두 단 아래에서 맨 바깥으로 바로 돌아온다', () => {
    expect(shape(parseRichText('1. a\n   - b\n     - c\n2. d'))).toEqual(['<ol><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ol>'])
  })
  it('두 단 사이 너비로 돌아오면 안쪽 단의 형제', () => {
    expect(shape(parseRichText('- a\n    - b\n  - c'))).toEqual(['<ul><li>a<ul><li>b</li><li>c</li></ul></li></ul>'])
  })
  it('빈칸 1개는 단을 바꾸지 않는다', () => {
    expect(shape(parseRichText('- a\n - b'))).toEqual(['<ul><li>a</li><li>b</li></ul>'])
  })
  it('안쪽 단에서 종류가 바뀌면 같은 부모 아래 새 목록', () => {
    expect(shape(parseRichText('1. a\n   - b\n   1. c'))).toEqual(['<ol><li>a<ul><li>b</li></ul><ol><li>c</li></ol></li></ol>'])
  })
  it('겹침은 4단까지 — 더 깊은 줄은 4단째의 형제', () => {
    expect(shape(parseRichText('- 1\n  - 2\n    - 3\n      - 4\n        - 5'))).toEqual(['<ul><li>1<ul><li>2<ul><li>3<ul><li>4</li><li>5</li></ul></li></ul></li></ul></li></ul>'])
  })
})

describe('지금 동작 유지', () => {
  it('맨 바깥 단에서 종류가 바뀌면 새 목록 블록', () => {
    expect(shape(parseRichText('- a\n- b\n1. c'))).toEqual(['<ul><li>a</li><li>b</li></ul>', '<ol><li>c</li></ol>'])
  })
  it('들여 쓴 이어지는 줄은 앞 항목에 붙는다 (하위 단 항목에도)', () => {
    const blocks = parseRichText('1. a\n   - b\n     이어짐\n2. c')
    const list = blocks[0] as RichList
    expect(list.items[0].lists[0].items[0].text).toBe('b\n이어짐')
    expect(list.items.length).toBe(2)
  })
  it('빈 줄 하나 뒤에 목록이 이어지면 같은 목록 (겹침도)', () => {
    expect(shape(parseRichText('1. a\n\n   - b\n\n2. c'))).toEqual(['<ol><li>a<ul><li>b</li></ul></li><li>c</li></ol>'])
  })
  it('목록 뒤 들여 쓰지 않은 줄은 문단', () => {
    expect(shape(parseRichText('- a\n문단'))).toEqual(['<ul><li>a</li></ul>', 'paragraph'])
  })
  it('목록 앞뒤 블록', () => {
    expect(shape(parseRichText('# 제목\n\n- a\n  - b\n\n```\n- 코드 속 줄\n```'))).toEqual(['heading', '<ul><li>a<ul><li>b</li></ul></li></ul>', 'code'])
  })
  it('1) 꼴 번호도 번호 목록', () => {
    expect(shape(parseRichText('1) a\n2) b'))).toEqual(['<ol><li>a</li><li>b</li></ol>'])
  })
})
