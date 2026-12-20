// 글 속 조각 시험: 굵게 · 코드 · 링크 (docs/spec/spec-conversation-viewers.md 18절 4 · 5). 글은 목업이다
import { parseInline, type RichInline } from '../../../packages/foundry/src/shared/ui/rich-text/parse'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

// 비교하기 쉽게: 코드 <c>, 굵게 <b>, 고리 <a 주소>, 누르지 못하는 글 <s 경로>
const show = (parts: RichInline[]): string =>
  parts
    .map((p) => {
      if (p.type === 'text') return p.text
      if (p.type === 'code') return `<c>${p.text}</c>`
      if (p.type === 'strong') return `<b>${show(p.parts)}</b>`
      return p.href ? `<a ${p.href}>${show(p.parts)}</a>` : `<s ${p.title}>${show(p.parts)}</s>`
    })
    .join('')
const plain = (src: string) => show(parseInline(src))
const linked = (src: string) => show(parseInline(src, true))

describe('굵게와 코드', () => {
  it('굵게 안 코드', () => {
    expect(plain('앞 **글 `코드` 글** 뒤')).toBe('앞 <b>글 <c>코드</c> 글</b> 뒤')
    expect(plain('**`a`**와 **`b` · `c`**')).toBe('<b><c>a</c></b>와 <b><c>b</c> · <c>c</c></b>')
  })
  it('코드 안의 ** 는 글자 그대로', () => {
    expect(plain('`a ** b` 와 `**c**`')).toBe('<c>a ** b</c> 와 <c>**c**</c>')
    expect(plain('**굵게 `x ** y` 끝**')).toBe('<b>굵게 <c>x ** y</c> 끝</b>')
  })
  it('빈칸이 붙은 ** 둘이 코드를 끼고 있으면 굵게가 아니다', () => {
    expect(plain('src/** 와 `x` 그리고 **진짜**')).toBe('src/** 와 <c>x</c> 그리고 <b>진짜</b>')
  })
  it('전과 같은 것: 굵게 · 코드 · 짝 없는 것', () => {
    expect(plain('a **b** `c` ``d`e`` **f')).toBe('a <b>b</b> <c>c</c> <c>d`e</c> **f')
    expect(plain('**a** 와 **b**')).toBe('<b>a</b> 와 <b>b</b>')
    expect(plain('')).toBe('')
  })
})

describe('링크', () => {
  it('기본은 꺼짐', () => {
    expect(plain('[글](https://example.com)')).toBe('[글](https://example.com)')
    expect(plain('**[글](https://example.com)**')).toBe('<b>[글](https://example.com)</b>')
  })
  it('http · https만 고리', () => {
    expect(linked('앞 [글](https://example.com/a?b=1#c) 뒤')).toBe('앞 <a https://example.com/a?b=1#c>글</a> 뒤')
    expect(linked('[글](HTTP://example.com/)')).toBe('<a http://example.com/>글</a>')
  })
  it('상대 경로는 누르지 못하는 글', () => {
    expect(linked('[명세](docs/spec/a.md#L3) [위](../b.md) [자리](#절)')).toBe('<s docs/spec/a.md#L3>명세</s> <s ../b.md>위</s> <s #절>자리</s>')
  })
  it('그 밖의 주소는 글자 그대로', () => {
    for (const bad of [
      '[x](javascript:alert(1))',
      '[x](JavaScript:alert(1))',
      '[x](java\tscript:alert(1))',
      '[x](\u0001javascript:alert(1))',
      '[x](data:text/html,<b>)',
      '[x](vbscript:a)',
      '[x](file:///etc/hosts)',
      '[x](mailto:a@example.com)',
      '[x](//example.com)',
      '[x](\\\\example.com)',
      '[x](https:example.com)',
      '[x](https://)',
      '[x](https://good.example@bad.example/)',
      '[x]()',
      '[ ](https://example.com)',
      '[x](a b.md)',
      '[x](https://example.com',
    ])
      expect(linked(bad)).toBe(bad)
  })
  it('괄호 든 주소', () => {
    expect(linked('([위키](https://example.com/a_(b)_c))')).toBe('(<a https://example.com/a_(b)_c>위키</a>)')
  })
  it('굵게와 겹침', () => {
    expect(linked('**앞 [글](https://example.com/**) 뒤**')).toBe('<b>앞 <a https://example.com/**>글</a> 뒤</b>')
    expect(linked('[**굵게** 글](a.md)')).toBe('<s a.md><b>굵게</b> 글</s>')
  })
  it('코드와 겹침', () => {
    expect(linked('`[글](https://example.com)`')).toBe('<c>[글](https://example.com)</c>')
    expect(linked('[`a.ts`](src/a.ts) [x](`y`)')).toBe('<s src/a.ts><c>a.ts</c></s> [x](<c>y</c>)')
  })
  it('그림 · 맨 주소 · 짝 없는 괄호는 글자 그대로', () => {
    expect(linked('![그림](https://example.com/a.png) https://example.com [a] (b) ]](')).toBe('![그림](https://example.com/a.png) https://example.com [a] (b) ]](')
  })
  it('괄호가 아주 많아도 금방', () => {
    const src = '[x](a'.repeat(4000) + '['.repeat(4000) + '**'.repeat(2000)
    const t = performance.now()
    parseInline(src, true)
    expect(performance.now() - t < 1000).toBe(true)
  })
})
