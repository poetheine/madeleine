// 카드 꾸밈의 셈과 그리기 (이슈 #264 단위 3, docs/design/design-card-looks.md 4 · 5절, docs/security/security-card-style.md CS11 · CS13 · CS16 · CS17 · CS19).
// 셈은 순수 함수로, 그리기는 지어낸 카드를 실은 HomeBoard를 글로 뽑아 본다. 색이 실제로 듣는지 · 자리 · 줄 수는 jsdom이 모른다 — 브라우저로 따로 쟀다
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CardLook } from '../../../schemas/card-look'
import { lookReads, repick, withoutPictures } from '../../../schemas/card-look'
import { contrast, lowerFace, paintLook, READS, rgbOf, TOKENS, wayOf } from '../../../schemas/card-look-paint'
import type { HomeCard } from '../../../schemas/home-cards'
import { coverMine } from '../src/widgets/persona-home/model/mine'
import { isPlain, wear } from '../src/widgets/persona-home/model/look'
import { LOOK_SETS } from '../src/widgets/persona-home/model/looks'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/ceo', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] })
const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { MemoryRouter } = await import('react-router')
const { HomeBoard } = await import('../src/widgets/persona-home/ui/HomeBoard')

const HOME = new URL('../src/widgets/persona-home/', import.meta.url).pathname
const TOKENS_CSS = readFileSync(new URL('../../../packages/shell/src/tokens.css', import.meta.url), 'utf8')
const SIDES = [false, true]
const SVG = { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' }
const gradient = (...stops: string[]) => ({ gradient: { stops } })
// 늘 같은 차례로 나오는 색 (Math.random 없이)
let seed = 7
const some = () => `#${((seed = (seed * 48271) % 2147483647) % 0xffffff).toString(16).padStart(6, '0')}`

describe('셈 (CS11)', () => {
  it('바탕색이 tokens.css와 같다', () => {
    for (const [name, { light, dark }] of Object.entries(TOKENS)) expect([name, new RegExp(`^  --${name}: light-dark\\((#\\w+), (#\\w+)\\);`, 'm').exec(TOKENS_CSS)?.slice(1)]).toEqual([name, [light, dark]])
  })
  it('대비는 WCAG의 값이다', () => {
    const on = (a: string, b: string) => contrast(rgbOf(a), rgbOf(b)).toFixed(2)
    expect([on('#000000', '#ffffff'), on('#ffffff', '#777777'), on('#336699', '#336699')]).toEqual(['21.00', '4.48', '1.00'])
  })
  it('준비된 꾸밈의 색 아홉은 두 화면에서 제목 · 본문 · 옅은 글 · 빨강 · 고리가 모두 4.5 이상 — 바로 보인다', () => {
    for (const set of ['tint', 'dawn', 'blocks'] as const) for (const { name, look } of LOOK_SETS[set].tones) {
      expect([name, lookReads(look)]).toEqual([name, true])
      for (const dark of SIDES) {
        const p = paintLook(look, dark)
        expect([name, dark, p.backed, p.reads.title >= READS, p.reads.text >= READS]).toEqual([name, dark, false, true, true])
        if ('image' in look) continue // 그라디언트의 점들은 reads가 이미 셌다
        const face = p.back.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number]
        for (const ink of [p.title, p.text, p.muted, p.red, p.link, p.safe]) expect([name, dark, ink, contrast(rgbOf(ink), face) >= READS]).toEqual([name, dark, ink, true])
      }
    }
  })
  it('자동 조절의 세 길. 유지는 그대로, 묶음은 그 값으로', () => {
    expect([['#0c1f35'], ['#e2f3e4'], ['#ffd747'], ['#ffffff'], ['#005b7e', '#18365b', '#0c1f35']].map(wayOf)).toEqual(['same', 'sink', 'dim', 'sink', 'same'])
    expect(lowerFace('#0c1f35', 'same')).toBe('#0c1f35')
    const back = (look: CardLook, dark: boolean) => paintLook(look, dark).back
    const pale: CardLook = { background: '#e2f3e4', text: '#1c2b1e' }
    expect([back(pale, false), back({ ...pale, dark: 'same' }, true), back({ ...pale, dark: { background: '#112233' } }, true)]).toEqual(['rgb(226 243 228 / 1)', 'rgb(226 243 228 / 1)', 'rgb(17 34 51 / 1)'])
    expect(contrast(rgbOf(paintLook(pale, true).text), [255, 255, 255])).toBeLessThan(2) // 가라앉은 면의 글자는 밝다
    expect(paintLook({ background: '#ffd747', text: '#2a240f' }, true).text).toBe('#2a240f') // 또렷한 면의 글자는 그대로
  })
  it('글자색을 고르지 않으면 어떤 배경 · 그라디언트 · 투명도에서도 읽힌다. 닿지 않는 글은 글자색을 골라도 읽힌다 (CS13)', () => {
    for (let i = 0; i < 400; i++) {
      const plain: CardLook = { background: some(), ...(i % 3 === 1 && { opacity: (i * 7) % 101 }), ...(i % 3 === 2 && { image: gradient(some(), some(), some()) }), borderColor: some(), ...(i % 5 === 0 && { dark: 'same' }) }
      for (const dark of SIDES) {
        const p = paintLook(plain, dark)
        expect([plain, dark, Math.min(p.reads.text, p.reads.title) >= 4.4, JSON.stringify(p).includes('NaN')]).toEqual([plain, dark, true, false])
        const inked = paintLook({ ...plain, title: some(), text: some() }, dark)
        if (plain.image || plain.opacity !== undefined) continue // 비치지 않는 단색이면 읽히는 색이 늘 있다
        const face = inked.back.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number]
        expect([plain, dark, inked.backed]).toEqual([plain, dark, false])
        for (const ink of [inked.safe, inked.muted, inked.red]) expect([plain, dark, ink, contrast(rgbOf(ink), face) >= READS]).toEqual([plain, dark, ink, true])
      }
    }
    const never = paintLook({ image: gradient('#000000', '#ffffff'), veil: 0, text: '#777777' }, false)
    expect([never.backed, never.reads.text < READS]).toEqual([true, true]) // 어떤 색으로도 안 된다 → 제 바탕을 깐다
  })
  it('고른 막은 그대로, 고르지 않으면 읽히는 가장 얇은 막', () => {
    const image = gradient('#000000', '#ffffff')
    const veils = (look: CardLook) => /^linear-gradient\(rgb\([\d ]+ \/ ([\d.]+)\)/.exec(paintLook(look, false).image!)?.[1]
    expect([veils({ image, veil: 0 }), veils({ image, veil: 35 }), Number(veils({ image })) > 0, veils({ image: gradient('#ffffff', '#fefefe') })]).toEqual([undefined, '0.35', true, undefined])
  })
})
describe('입히기 (CS16 · CS17 · CS19)', () => {
  it('SVG · 파일 · css의 글은 카드에 실리지 않고, 그림에 맞춘 글자색도 함께 빠진다', () => {
    const look: CardLook = { background: '#ffffff', image: SVG, veil: 0, title: '#ffffff', text: '#ffffff', dark: { image: { file: 'a.jpg' }, text: '#000000' } }
    expect(withoutPictures(look)).toEqual({ background: '#ffffff', dark: {} })
    const style = JSON.stringify(wear(look, false))
    expect([style.includes('svg'), style.includes('url'), (wear(look, false)!.style as Any)['--look-text']]).toEqual([false, false, TOKENS.text.light])
    expect(withoutPictures({ title: '#ffffff' })).toEqual({ title: '#ffffff' })
    expect([wear({ image: SVG }, false), wear({ dark: 'same' }, false), wear(undefined, true)]).toEqual([null, null, null])
  })
  it('꾸밈을 그리다 난 오류는 그 카드의 꾸밈만 끈다', () => {
    expect(wear({ get background(): string { throw new Error('x') } } as CardLook, false)).toBe(null)
    expect(wear({ image: { gradient: null } } as Any, false)).toBe(null)
  })
  it('갈무리 보기: 색 · 그라디언트 · 테두리만 남고, 안 읽히는 글자색은 다시 고른다. 읽히는 것은 그대로', () => {
    const cover = (look: CardLook) => coverMine({ id: 'a', title: 'a', weight: 'normal', empty: '', source: { kind: 'heading' }, mine: true, look } as Any).look
    const fine: CardLook = { background: '#e2f3e4', text: '#1c2b1e', borderWidth: 2 }
    expect(cover(fine)).toEqual(fine)
    expect(cover({ background: '#0c1f35', text: '#101010', borderColor: '#ffffff', dark: 'same' })).toEqual({ background: '#0c1f35', borderColor: '#ffffff', dark: 'same' })
    expect(cover({ background: '#ffffff', image: { file: 'secret.jpg' }, text: '#ffffff' })).toEqual({ background: '#ffffff' })
    expect(repick({ image: gradient('#000000', '#ffffff'), veil: 0, dark: { title: '#000000' } })).toEqual({ image: gradient('#000000', '#ffffff'), dark: {} })
  })
  it('?plain', () => expect(['?plain', '?a=1&plain=1', '', '?plainly'].map((s) => isPlain(s))).toEqual([true, true, false, false]))
})

describe('그리기', () => {
  const card = (over: Partial<HomeCard> = {}): HomeCard => ({ id: 'one', title: '봄 화단', weight: 'normal', empty: '빈 글', source: { kind: 'calendar', ref: 'x' }, mine: true, ...over }) as HomeCard
  const draw = (c: HomeCard, over: object = {}) =>
    renderToStaticMarkup(h(MemoryRouter, null, h(HomeBoard as Any, { persona: 'ceo', personaName: '가', view: { persona: 'ceo', sections: [c], layout: {} }, sections: [c], sectionsOf: (v: Any) => v.sections, pages: [], screens: [], focus: false, covered: false, hrefOf: String, renderRows: () => null, getLinks: async () => [], getKeywords: async () => [], reload: async () => null, onDirty: () => {}, discards: 0, asked: null, ready: true, ...over })))
  const LOOK: CardLook = { background: '#e2f3e4', borderWidth: 6 }
  const body = (html: string) => /<section[\s\S]*<\/section>/.exec(html)![0]

  it('면은 글보다 먼저, 띠는 맨 뒤에 선다. 꾸미지 않은 카드에는 아무것도 더해지지 않는다', () => {
    const html = body(draw(card({ look: LOOK, check: { state: 'new', changes: [], lines: [] } })))
    expect([...html.matchAll(/class="(home-card__(?:face|in|mark))"/g)].map((m) => m[1])).toEqual(['home-card__face', 'home-card__in', 'home-card__mark'])
    expect([html.includes('data-look-face="true"'), html.includes('--look-edge-w:6px'), html.includes('--look-back:rgb(226 243 228 / 1)')]).toEqual([true, true, true])
    expect(body(draw(card()))).not.toContain('look')
  })
  it('css의 글은 화면에 없다', () => expect(draw(card({ look: LOOK, css: { 'font-family': 'secret' } }))).not.toContain('secret'))
  it('?plain이면 꾸밈이 하나도 없다', () => {
    dom.window.history.replaceState(null, '', '/cns/ceo?plain')
    expect(body(draw(card({ look: LOOK })))).toBe(body(draw(card())))
    dom.window.history.replaceState(null, '', '/cns/ceo')
  })
  it('꾸밈의 까닭은 볼 때 보이지 않는다', () => expect(draw(card({ look: LOOK, lookProblems: ['look.veil: 0 ~ 90의 정수'] }))).not.toContain('look.veil'))
  it('강제 색과 인쇄에서는 꾸밈의 규칙이 하나도 듣지 않는다: 규칙은 모두 한 @media 안에', () => {
    const css = readFileSync(join(HOME, 'ui/card-look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const [before, inside] = css.split('@media screen and (forced-colors: none) {')
    expect([before.trim(), inside.trimEnd().endsWith('}\n}')]).toEqual(['.home-card__face { display: none; }', true])
  })
})
