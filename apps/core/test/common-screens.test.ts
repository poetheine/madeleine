// 키워드 · 링크의 주소 시험 (docs/design/design-reserved-routes.md 8절 3(가), 이슈 #64). 돌리는 길은 related.test.ts와 같다
import { commonTo, isCommonPath, resolveActivity } from '@madeleine/foundry/persona'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void }

describe('공통 화면의 주소', () => {
  it('Lens의 앞머리 뒤 (/<앱>/<Lens>)', () => {
    expect(commonTo('/cns/parent', 'links')).toBe('/cns/parent/links')
    expect(commonTo('/gliam/writer', 'keywords')).toBe('/gliam/writer/keywords')
  })
  it('이름과 그 꼬리만', () => {
    for (const path of ['keywords', 'links', 'keywords/recent']) expect(isCommonPath(path)).toBe(true)
    for (const path of ['', 'keyword', 'keywords-old', 'linksx', 'company/keywords']) expect(isCommonPath(path)).toBe(false)
  })
  it('활동 · 옆 패널 · 홈 섹션: 공통 화면이면 앞머리 뒤, 나머지는 깊이 2 아래 그대로', () => {
    const at = (to?: string) => resolveActivity(to, '/cns/ceo/company', '/cns/ceo')
    expect(at('keywords')).toBe('/cns/ceo/keywords')
    expect(at('keywords/recent')).toBe('/cns/ceo/keywords/recent')
    expect(at('decisions')).toBe('/cns/ceo/company/decisions')
    expect(at()).toBe('/cns/ceo/company')
  })
  it("'/'로 시작하면 그 Lens 앞머리 뒤 — 이미 앞머리 아래인 주소는 그대로 (docs/plan/plan-route-rule.md 10절)", () => {
    const at = (to: string) => resolveActivity(to, '/gliam/writer/today', '/gliam/writer')
    expect(at('/books')).toBe('/gliam/writer/books')
    expect(at('/today')).toBe('/gliam/writer/today')
    expect(at('/gliam/writer/set')).toBe('/gliam/writer/set')
    expect(resolveActivity('/cns/trader/overview', '/cns/trader/overview', '/cns/trader')).toBe('/cns/trader/overview')
    expect(resolveActivity('/cns/trader-x', '/cns/trader/overview', '/cns/trader')).toBe('/cns/trader/cns/trader-x') // 앞머리 아래가 아니면 붙인다 (같은 머리 글자만으로는 아래가 아니다)
  })
})
