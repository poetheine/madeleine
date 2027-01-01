// 카드 꾸밈의 칸 · 검사 · 기다림 (이슈 #264 단위 1 · 2, docs/security/security-card-style.md CS1 ~ CS3 · CS7 ~ CS12 · CS18 · CS19).
// 저장은 진짜 길을 임시 폴더에 붙여 부른다. 카드 · 꾸밈 · 파일 이름은 지어낸 것이고 사용자의 폴더 · DB에는 닿지 않는다
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { freePageStoreOf } from '../../core-api/src/free-page-store'
import { mountFreePages } from '../../core-api/src/free-pages'
import { mountHome } from '../../core-api/src/home/route'
import { mountPages } from '../../core-api/src/pages'
import { originsOf, SITES } from '../../core-api/src/site'
import { judgeDress } from '../../../packages/db/src/home-confirm'
import { cleanDress, CSS_RULES, DRAWN_PARTS, swapFiles, LOOK_KEYS, LOOK_LIMITS, LOOK_NUMBERS, lookReads, tidyDress, undrawnParts, type CardLook, type Dress, type LookPart } from '../../../schemas/card-look'
import { contrast, rgbOf } from '../../../schemas/card-look-paint'
import { checkPageSchema } from '../../../schemas/page-schema'
import type { HomeCard, HomeView } from '../../../schemas/home-cards'
import { cardOf, fileOnly } from '../src/widgets/persona-home/model/decl'
import { wear } from '../src/widgets/persona-home/model/look'
import { coverMine } from '../src/widgets/persona-home/model/mine'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] })
for (const k of ['Event', 'CustomEvent', 'EventTarget']) G[k] = dom.window[k]
const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { CheckDialog } = await import('../src/widgets/persona-home/ui/CheckDialog')

const ROOT = new URL('../../..', import.meta.url).pathname
const TMP = mkdtempSync(join(tmpdir(), 'card-look-'))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
let made = 0

const look = (v: unknown) => cleanDress({ look: v })
const css = (v: unknown) => cleanDress({ css: v })
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>'
const SECRET = 'secret-picnic'

describe('단위 1: look의 칸 (CS1)', () => {
  it('맞는 것은 그대로 지난다. 색은 소문자로', () => {
    const full = { background: '#f6ecd8', opacity: 0, image: { gradient: { shape: 'linear', angle: 360, stops: ['#112233', '#445566', '#778899', '#aabbcc'] } }, veil: 90, borderWidth: 6, borderColor: '#ddc7a0', title: '#8f3d1f', text: '#3f3226' }
    expect(look({ ...full, dark: 'same' })).toEqual({ dress: { look: { ...full, dark: 'same' } }, problems: [] })
    expect(look({ ...full, dark: full })).toEqual({ dress: { look: { ...full, dark: full } }, problems: [] })
    expect(look({ title: '#ABCDEF' }).dress.look).toEqual({ title: '#abcdef' })
    for (const image of [{ svg: SVG }, { svg: SVG.replace('<svg', '<svg width="9" height="9"'), fit: 'tile' }, { file: '봄 화단.JPG', fit: 'cover' }, { file: 'a.webp' }, { gradient: { shape: 'radial', stops: ['#112233', '#445566'] } }]) expect([image, look({ image })]).toEqual([image, { dress: { look: { image } }, problems: [] }])
  })
  it('틀린 값은 그것만 빠지고 까닭이 하나씩. dark 안에서도 같다', () => {
    const bad: [string, unknown][] = [
      ['background', 'red'], ['background', '#fff'], ['background', '#11223344'], ['title', 'var(--text)'], ['text', 1], ['borderColor', null],
      ['opacity', 101], ['opacity', 1.5], ['opacity', NaN], ['opacity', '50'], ['veil', 91], ['veil', -1], ['borderWidth', 7], ['borderWidth', Infinity],
      ['image', 'data:image/png;base64,AA'], ['image', { url: 'http://mock.example/a.png' }], ['image', {}], ['image', { svg: SVG, file: 'a.jpg' }],
      ['image', { gradient: { stops: ['#112233', '#445566'] }, svg: SVG, file: 'a.jpg' }], ['image', { gradient: { stops: ['#112233'] } }], ['image', { gradient: { stops: ['#112233', 'red'] } }],
      ['image', { gradient: { stops: Array(5).fill('#112233') } }], ['image', { svg: '' }], ['image', { svg: 'x'.repeat(LOOK_LIMITS.svgBytes + 1) }], ['image', { svg: '가'.repeat(3000) }],
      ...['../a.jpg', 'a/b.jpg', 'a\\b.jpg', '.a.jpg', 'http://mock.example/a.jpg', 'data:a.png', 'a%2fb.jpg', 'a.svg', 'a.gif', 'a\u0000.jpg', 'a\u202egpj.jpg', `${'a'.repeat(120)}.jpg`, ''].map((file): [string, unknown] => ['image', { file }]),
    ]
    for (const [k, v] of bad) {
      const one = look({ borderWidth: 2, [k]: v, title: k === 'title' ? v : '#112233' })
      expect([k, v, one.problems.length > 0, one.dress.look && k in one.dress.look]).toEqual([k, v, true, false])
      expect(look({ dark: { title: k === 'title' ? v : '#112233', veil: k === 'veil' ? v : 3, [k]: v } }).dress.look!.dark).not.toHaveProperty(k)
    }
    expect(look({ borderWidth: 7, title: '#112233' })).toEqual({ dress: { look: { title: '#112233' } }, problems: ['look.borderWidth: 0 ~ 6의 정수'] })
  })
  it('background의 transparent는 opacity 0과 같다. 다른 색 칸에서는 받지 않는다. 다시 다듬어도 같다', () => {
    const same: [object, object][] = [
      [{ background: 'transparent' }, { opacity: 0 }],
      [{ background: 'transparent', opacity: 60, borderWidth: 2, text: '#112233' }, { opacity: 0, borderWidth: 2, text: '#112233' }],
      [{ background: '#112233', dark: { background: 'transparent', opacity: 60 } }, { background: '#112233', dark: { opacity: 0 } }],
      [{ background: 'transparent', dark: { background: '#112233' } }, { opacity: 0, dark: { background: '#112233', opacity: 100 } }],
      [{ background: 'transparent', dark: { background: '#112233', opacity: 40 } }, { opacity: 0, dark: { background: '#112233', opacity: 40 } }],
      [{ background: 'transparent', dark: { text: '#ffffff' } }, { opacity: 0, dark: { text: '#ffffff' } }],
      [{ background: 'transparent', dark: 'same' }, { opacity: 0, dark: 'same' }],
    ]
    for (const [raw, want] of same) {
      const one = look(raw)
      expect([raw, one]).toEqual([raw, { dress: { look: want }, problems: [] }])
      expect(look(one.dress.look)).toEqual(one)
    }
    for (const k of ['borderColor', 'title', 'text']) expect([k, look({ borderWidth: 1, [k]: 'transparent' }).dress.look, look({ [k]: 'transparent' }).problems]).toEqual([k, { borderWidth: 1 }, expect.arrayContaining([`look.${k}: 색은 #과 여섯 자리로 적는다`])])
  })
  it('transparent의 판정과 그리기: 읽히나 · 그림자 · 바로 보임이 opacity 0과 같고, 한쪽만 투명해도 두 화면에서 맞다', () => {
    const of = (raw: object) => look(raw).dress.look as CardLook
    for (const more of [{}, { text: '#1d1d1f' }, { text: '#ffffff' }, { borderWidth: 2, dark: 'same' }]) {
      const [a, b] = [of({ background: 'transparent', ...more }), of({ opacity: 0, ...more })]
      expect([lookReads(a), judgeDress({}, { look: a })?.wait]).toEqual([lookReads(b), judgeDress({}, { look: b })?.wait])
      for (const dark of [false, true]) expect([wear(a, dark), wear(a, dark)!.attrs['data-look-clear']]).toEqual([wear(b, dark), true])
    }
    expect([judgeDress({}, { look: of({ background: 'transparent' }) })!.wait, judgeDress({}, { look: of({ background: 'transparent', text: '#ffffff' }) })!.wait]).toEqual([false, true])
    const clear = (raw: object) => [false, true].map((dark) => !!wear(of(raw), dark)!.attrs['data-look-clear'])
    expect([clear({ background: 'transparent', dark: { background: '#112233' } }), clear({ background: '#ddeeff', dark: { background: 'transparent' } })]).toEqual([[true, false], [false, true]])
    expect((wear(of({ background: 'transparent', dark: { background: '#112233' } }), true)!.style as Any)['--look-back']).toBe('rgb(17 34 51 / 1)')
  })
  it('그라디언트의 shape: 없으면 linear, radial에는 angle을 쓰지 않는다. fit은 svg와 file에만', () => {
    const stops = ['#112233', '#445566']
    const g = (over: object) => look({ image: { gradient: { stops, ...over } } })
    expect(g({ shape: 'radial', angle: 90 })).toEqual({ dress: { look: { image: { gradient: { shape: 'radial', stops } } } }, problems: ['look.image.gradient.angle: radial에는 쓰지 않는다'] })
    for (const over of [{ shape: 'conic' }, { angle: 361 }, { angle: 1.5 }]) expect([over, g(over).dress.look, g(over).problems.length]).toEqual([over, { image: { gradient: { stops } } }, 1])
    expect(look({ image: { gradient: { stops }, fit: 'tile' } })).toMatchObject({ dress: { look: { image: { gradient: { stops } } } }, problems: ['look.image.fit: svg와 file에만 쓴다'] })
    expect(look({ image: { svg: SVG, fit: 'stretch' } }).dress.look).toEqual({ image: { svg: SVG } })
  })
  it('dark: same · 묶음 · 없음. 그 안에 또 dark는 없고, 쓸 값이 없으면 자동 조절', () => {
    expect(look({ title: '#112233', dark: { text: '#112233', dark: 'same' } })).toEqual({ dress: { look: { title: '#112233', dark: { text: '#112233' } } }, problems: ['look.dark: 모르는 칸 "dark"'] })
    for (const dark of ['auto', true, {}, { title: 'red' }]) expect([look({ title: '#112233', dark }).dress.look, look({ title: '#112233', dark }).problems.length > 0]).toEqual([{ title: '#112233' }, true])
    for (const v of [null, 'x', [], 3]) expect(cleanDress({ look: v, css: v })).toMatchObject({ dress: {}, problems: ['look: { }로 감싼 묶음이어야 한다', 'css: { "속성": "값" } 꼴이어야 한다'] })
  })
})

const GOOD_CSS: Record<string, string[]> = {
  'border-radius': ['0', '32px', '4px 8px 0 1.5px'],
  'box-shadow': ['none', '4px 4px 0 #1c1b1a', '0 4px 8px rgb(0 0 0 / 20%)', 'inset 0 0 40px rgba(0, 0, 0, .3)', '0 0 2px #000, 0 0 4px 8px hsl(20 30% 40%), 1px 1px color-mix(in oklab, #112233 30%, transparent)', '-12px 0 0 oklch(0.5 0.1 200)'],
  'corner-shape': ['round', 'squircle bevel'],
  'border-style': ['dashed', 'solid none'],
  'border-top': ['6px solid #112233', 'none', '1px dashed'],
  'border-right': ['0'], 'border-bottom': ['2px double currentcolor'], 'border-left': ['solid'],
  'background-size': ['cover', '4px', '20px auto', '50% 4px'],
  'background-position': ['right top', '10px 50%', 'center'],
  'background-repeat': ['repeat-x', 'space round'],
  'background-blend-mode': ['multiply'],
  filter: ['none', 'blur(4px)', 'saturate(1.5) brightness(50%) contrast(1) sepia(1)', 'grayscale(.4)'],
  'backdrop-filter': ['blur(12px) saturate(1.8)'],
  'font-family': ['Georgia, "Nanum Myeongjo", serif', '나눔명조', "'KoPub World', a, b, c"],
  'font-weight': ['bold', '350', '900'], 'font-style': ['italic'],
  'font-variant-numeric': ['tabular-nums slashed-zero', 'normal'],
  'font-feature-settings': ['"ss01" 1, "tnum"', 'normal'],
  'letter-spacing': ['-0.05em', '0.3em', 'normal', '0'], 'word-spacing': ['.1em'],
  'text-align': ['center'], 'text-shadow': ['1px 2px 4px #112233', 'none'], 'text-transform': ['uppercase'],
}
const BAD_CSS: Record<string, string[]> = {
  'border-radius': ['33px', '9999%', '1em', '-1px', '1px 1px 1px 1px 1px'],
  'box-shadow': ['12px 0 1px #000', '0 0 0 13px #000', '0 6px 6px 1px #000', '0 0 4px -20px, 0 0 13px', '0 0 1px, 0 0 1px, 0 0 1px, 0 0 1px', 'inset 0 0 0 49px #000', '1px', '0 0 -1px', '1px red 1px', '0 0 1px red blue', '0 0 1px 1px 1px'],
  'corner-shape': ['superellipse(2)'], 'border-style': ['wavy'],
  'border-top': ['7px solid', '48px', 'solid solid', '1px 2px'], 'border-left': ['1em'],
  'background-size': ['0', '3px', '1%', '5000px'], 'background-position': ['3000px', 'left 1px top 1px'], 'background-repeat': ['repeat-x repeat-y'], 'background-blend-mode': ['plus-lighter'],
  filter: ['drop-shadow(0 0 80px #000)', 'blur(5px)', 'blur(2px) blur(2px)', 'brightness(0)', 'contrast(2)', 'opacity(0)', 'hue-rotate(90deg)', 'invert(1)', 'blur(4%)'],
  'backdrop-filter': ['blur(13px)', 'brightness(0)'],
  'font-family': ['a, b, c, d, e', '"a', '"a,b"', '1a', ''],
  'font-weight': ['950', '99', '1e2', 'bolder'], 'font-style': ['oblique 90deg'], 'font-variant-numeric': ['small-caps'],
  'font-feature-settings': ['"liga5" 1', 'liga', '"liga" 100', Array(7).fill('"liga"').join()],
  'letter-spacing': ['48px', '0.31em', '-0.06em', '30%'], 'word-spacing': ['1em'], 'text-align': ['match-parent'],
  'text-shadow': ['3px 0 #000', '0 0 5px #000', '0 0 1px, 0 0 1px', 'inset 0 0 1px'], 'text-transform': ['full-width'],
}

describe('단위 1: css의 목록과 값 (CS7 · CS8)', () => {
  it('받는 속성마다 맞는 값은 지나고 틀린 값은 그 줄만 빠진다. 표에 없는 속성이 없다', () => {
    expect([Object.keys(GOOD_CSS).sort(), Object.keys(CSS_RULES).length]).toEqual([Object.keys(CSS_RULES).sort(), 24])
    for (const [k, list] of Object.entries(GOOD_CSS)) for (const v of list) expect([k, v, css({ [k]: v })]).toEqual([k, v, { dress: { css: { [k]: v } }, problems: [] }])
    for (const [k, list] of Object.entries(BAD_CSS)) for (const v of list) expect([k, v, css({ [k]: v, 'text-align': k === 'text-align' ? v : 'left' }).dress.css]).toEqual([k, v, k === 'text-align' ? undefined : { 'text-align': 'left' }])
  })
  it('어느 속성에서도: 주소 · 변수 · 규칙 밖으로 나가는 글자 · 모르는 함수', () => {
    const never = ['url(a)', 'URL (a)', 'image-set("a" 1x)', 'var(--x)', 'attr(title)', 'src("a")', 'env(x)', 'calc(1px + 1px)', 'expression(1)', '1px; position: fixed', '1px } * { color: red', '1px !important', '@import', '\\75rl(a)', '1px /* x */', '<b>', 'a\u202eb', 'a\u0000b', '1px\u00a01px', 'inherit(', 'constructor']
    for (const k of Object.keys(CSS_RULES)) for (const v of never) {
      if (k === 'font-family' && v === 'constructor') continue // 글꼴의 이름일 수 있다
      expect([k, v, css({ [k]: v }).dress]).toEqual([k, v, {}])
      expect([k, v, css({ [k]: `0 0 1px ${v}` }).dress]).toEqual([k, v, {}])
    }
  })
  it('이름은 글자 그대로. 200자 · 25줄까지. 글자가 아닌 값은 빠진다', () => {
    const own = JSON.parse('{"__proto__":"1px","constructor":"1px","toString":"1px","--x":"1px","Border-Radius":"1px"," border-radius":"1px","position":"fixed","opacity":"0"}')
    expect(css(own).dress).toEqual({})
    for (const v of [1, null, ['1px'], {}, true]) expect(css({ 'border-radius': v }).dress).toEqual({})
    expect(css({ 'font-family': `"a"${' '.repeat(197)}` }).dress.css).toEqual({ 'font-family': '"a"' })
    expect(css({ 'font-family': `"a"${' '.repeat(198)}` }).problems).toEqual(['css.font-family: 200자까지'])
    const many = Object.fromEntries([...Array.from({ length: 25 }, (_, i) => [`x-${i}`, '1px']), ['border-radius', '1px']])
    expect([css(many).dress, css(many).problems[0]]).toEqual([{}, 'css: 26줄은 너무 많다 — 앞의 25줄만 쓴다'])
    expect(css({ 'box-shadow': '  4PX 4px\n 0  #ABCDEF ' }).dress.css).toEqual({ 'box-shadow': '4px 4px 0 #abcdef' })
  })
  it('CS8 그림자와 흐림을 더한 값도 카드 밖 12px까지', () => {
    expect(css({ 'box-shadow': '0 0 6px #000', filter: 'blur(2px)' }).problems).toEqual([])
    const over = css({ 'box-shadow': '0 0 6px #000', filter: 'sepia(1) blur(2.1px)' })
    expect([over.dress.css, over.problems.length]).toEqual([{ 'box-shadow': '0 0 6px #000' }, 1])
  })
  it('긴 값도 바로 끝난다', () => {
    const t = performance.now()
    for (const k of Object.keys(CSS_RULES)) for (const piece of ['a', 'a ', '(', '0 ', '1', '"a",', 'color-mix(', 'blur(']) css({ [k]: piece.repeat(Math.floor(200 / piece.length)) })
    expect(performance.now() - t).toBeLessThan(500)
  })
})

describe('단위 1: 까닭에 싣지 않는 것 (CS2) · 설명 파일', () => {
  it('SVG의 글 · css의 값 · 파일 이름 · 이름 자리에 적은 글은 까닭에 없다', () => {
    const { problems } = cleanDress({
      look: { background: SECRET, title: SECRET, [`${SECRET}.jpg`]: 1, image: { svg: SECRET.repeat(900) }, dark: { image: { file: `x/${SECRET}.jpg` }, text: SECRET } },
      css: { filter: `url(${SECRET})`, 'border-radius': SECRET, [`${SECRET}: 1px`]: '1px' },
    })
    expect(problems.length).toBe(10)
    expect(problems.join('\n')).not.toContain(SECRET)
  })
  it('home-cards.schema.json의 칸 · 한도가 코드와 같고 설명이 있다', () => {
    const { $defs: d } = JSON.parse(readFileSync(join(ROOT, 'schemas/home-cards.schema.json'), 'utf8'))
    const { look: l, css: c } = d.card.properties
    expect(Object.keys(l.properties)).toEqual([...LOOK_KEYS])
    expect(Object.keys(d.lookColors.properties)).toEqual(LOOK_KEYS.filter((k) => k !== 'dark'))
    for (const [k, max] of Object.entries(LOOK_NUMBERS)) expect([l.properties[k].maximum, d.lookColors.properties[k].maximum]).toEqual([max, max])
    expect(Object.entries(c.properties).map(([k, v]) => [k, (v as Any).description, (v as Any).maxLength])).toEqual(Object.entries(CSS_RULES).map(([k, r]) => [k, r.say, LOOK_LIMITS.cssValue]))
    expect([c.maxProperties, d.lookImage.properties.file.maxLength, d.lookImage.properties.gradient.properties.stops.maxItems]).toEqual([LOOK_LIMITS.cssLines, LOOK_LIMITS.fileName, LOOK_LIMITS.stops])
  })
  it('저장소의 홈 선언에 틀린 꾸밈을 적으면 그 파일의 까닭이다', () => {
    const page = (over: object) => checkPageSchema({ id: 'x.home', persona: 'x', route: '', title: 'x', view: 'home', sections: [{ id: 'a', title: 'a', weight: 'normal', empty: 'a', source: { kind: 'heading', ref: 'a' }, ...over }] }, 'x')
    expect([page({ look: { title: '#112233' } }), page({ look: { title: 'red' } }).length]).toEqual([[], 1])
  })
  it('화면이 날것을 카드로 만들 때도 검사를 지난 값만 (CS3). 창은 손잡이가 없는 것으로 보인다. 갈무리 보기는 그림과 css를 뺀다', () => {
    const raw = { id: 'a', title: 'a', source: { kind: 'heading' }, look: { title: '#112233', text: 'red' }, css: { position: 'fixed' } } as Any
    const card = cardOf(raw, { pages: [], goTo: () => ({}) as Any })
    expect([card.look, 'css' in card, raw.look.text]).toEqual([{ title: '#112233' }, false, 'red'])
    expect(fileOnly(raw, [])).toEqual(['손으로 적은 스타일']) // 꾸밈은 창이 고친다
    const covered = coverMine({ ...card, css: { 'font-family': SECRET }, pendingDress: { look: { image: { svg: SECRET } } }, lookProblems: [SECRET] })
    expect([JSON.stringify(covered).includes(SECRET), covered.look, 'css' in covered]).toEqual([false, { title: '#112233' }, false])
  })
})

// ── 단위 2 ──
const SHIPPED = { ...DRAWN_PARTS } // 이 판이 그리는 갈래. 받아들인 뒤의 일을 보는 시험은 모두 켜고 돈다
const LATER: LookPart[] = ['file', 'css'] // 색과 SVG는 늘 켠 채로 (단위 3 · 5)
const drawing = (on: boolean) => {
  beforeEach(() => void LATER.forEach((k) => (DRAWN_PARTS[k] = on)))
  afterEach(() => void Object.assign(DRAWN_PARTS, SHIPPED))
}
describe('단위 2: 꾸밈만의 판정 (CS11, 5-2절)', () => {
  const reads = (v: boolean | null) => () => v
  const wait = (before: Dress, after: Dress, v: boolean | null = true) => judgeDress(before, after, reads(v))?.wait
  const COLOR: Dress = { look: { background: '#112233', text: '#ffffff' } }
  const PICTURES: Dress[] = [{ look: { image: { svg: SVG } } }, { look: { image: { file: 'a.jpg' } } }, { look: { dark: { image: { svg: SVG } } } }, { look: { dark: { image: { file: 'a.jpg' } } } }, { css: { 'text-align': 'left' } }]
  it('색뿐이면 두 화면에서 읽히는 것을 셀 수 있을 때만 바로. 못 세거나 안 읽히면 기다림', () => {
    for (const after of [COLOR, { look: { image: { gradient: { stops: ['#112233', '#445566'] } }, dark: 'same' as const } }]) expect([true, false, null].map((v) => wait({}, after, v))).toEqual([false, true, true])
    expect(wait({ look: { background: '#000000', text: '#ffffff' } }, { look: { text: '#ffffff' } }, false)).toBe(true) // 배경만 뺌
  })
  it('그림이나 css가 생기거나, 바뀌거나, 남아 있으면 어떤 칸이든 기다림. dark 안의 그림도', () => {
    for (const p of PICTURES) {
      expect([p, wait({}, p), wait(COLOR, p)]).toEqual([p, true, true])
      expect([p, wait(p, { ...p, look: { ...p.look, title: '#112233' } })]).toEqual([p, true])
      expect([p, wait(p, COLOR)]).toEqual([p, false]) // 그림을 빼고 읽히는 색만 남음
    }
  })
  it('같으면 판정 없음(칸의 차례는 보지 않는다), 모두 빼면 바로. 새로 생긴 칸은 기다림', () => {
    for (const d of [COLOR, ...PICTURES]) expect([judgeDress(d, d), judgeDress(d, {}, reads(null))]).toEqual([null, { wait: false, says: ['꾸밈을 모두 뺌'] }])
    expect(judgeDress(COLOR, { look: { text: '#ffffff', background: '#112233' } })).toBe(null)
    expect(wait(COLOR, { look: { ...COLOR.look, glow: 3 } as Any })).toBe(true)
  })
  it('까닭은 무엇이 바뀌었는지만 말한다', () => {
    expect(judgeDress({}, { look: { title: '#112233', image: { file: `${SECRET}.jpg`, stamp: 'x' } }, css: { 'text-align': 'left' } })!.says).toEqual(['그림 파일이 바뀜', '손으로 적은 스타일이 바뀜', '꾸밈의 색이나 테두리가 바뀜'])
    expect(judgeDress({ look: { title: '#112233' } }, { look: { title: '#112233', dark: 'same' } })!.says[0]).toBe('꾸밈의 색이나 테두리가 바뀜')
  })
  it('셈: 두 화면 모두 4.5 이상이면 true, 한쪽이라도 모자라면 false, 그림이 있으면 null. 판정이 그대로 따른다', () => {
    const onlyDay: Dress = { look: { background: '#ffffff', text: '#000000', dark: { background: '#000000' } } } // 어두운 화면에서만 검은 배경에 검은 글자
    const cases: [Dress, boolean | null][] = [
      [COLOR, true], [{ look: { background: '#112233' } }, true], [{ look: { borderWidth: 6 } }, true], [onlyDay, false], [{ look: { text: '#ffffff' } }, false],
      [{ look: { background: '#000000', text: '#ffffff' } }, true], [{ look: { background: '#000000', opacity: 0, text: '#ffffff', dark: 'same' } }, false],
      [{ look: { image: { gradient: { stops: ['#000000', '#ffffff'] } } } }, true], [{ look: { image: { gradient: { stops: ['#000000', '#ffffff'] } }, veil: 0 } }, false],
      ...PICTURES.filter((p) => p.look).map((p): [Dress, null] => [p, null]),
    ]
    for (const [d, want] of cases) expect([d, lookReads(d.look!), judgeDress({}, d)!.wait]).toEqual([d, want, want !== true])
  })
  it('대비 4.49와 4.51의 짝', () => {
    // 흰 배경의 잿빛: #777777은 4.48, #767676은 4.54
    const on = (text: string): CardLook => ({ background: '#ffffff', title: '#000000', text, dark: 'same' })
    expect([contrast(rgbOf('#777777'), rgbOf('#ffffff')).toFixed(2), lookReads(on('#777777')), lookReads(on('#767676'))]).toEqual(['4.48', false, true])
    expect(judgeDress({}, { look: on('#777777') })!.says).toContain('글이 잘 읽히는지 셀 수 없거나 읽기 어려움')
  })
})

const ORIGINS = originsOf(SITES.team)
const HEAD = { 'sec-fetch-site': 'same-origin', origin: [...ORIGINS][0], 'content-type': 'application/json' }
const [SITUATION, PAGE] = ['s-aaaaaa', 'b-aaaaaaaa']
const PLACES = ['홈', '상황의 홈', '자유 페이지'] as const
const SAME = 'a'.repeat(64)
const images = { look: async () => () => SAME } // 그림 파일은 모두 있고 지문이 같다. 진짜 폴더의 시험은 card-look-file.test.ts
function desk(where: (typeof PLACES)[number]) {
  const dir = join(TMP, String(made++))
  const free = where === '자유 페이지'
  const persona = where === '상황의 홈' ? SITUATION : 'ceo'
  const at = free ? join(dir, PAGE) : dir
  mkdirSync(at, { recursive: true, mode: 0o700 })
  if (free) writeFileSync(join(dir, `${PAGE}.json`), JSON.stringify({ id: PAGE, owner: 'ceo', label: '지어낸 페이지', order: 0 }))
  const app = new Hono().basePath('/api')
  const readLinks = async () => []
  if (free) mountFreePages(app as never, { dirOf: () => dir, own: false, store: freePageStoreOf(() => dir, () => true, false, () => true), livePersona: () => true, readLinks, readKeywords: async () => [], images })
  else {
    mountPages(app as never, () => dir, undefined, undefined, undefined, images)
    mountHome(app as never, { placeOf: () => ({ dir, own: false }), origins: ORIGINS, readLinks, images, situations: () => new Map([[SITUATION, {}]]), log: () => {} })
  }
  const file = join(at, `${persona}.json`)
  const copy = join(at, '.confirmed', `${persona}.json`)
  const post = async (action: string, body: object = {}) => {
    const r = await app.request(free ? `/api/free-pages/${PAGE}/cards/${action}` : `/api/home/${persona}/${action}`, { method: 'POST', headers: HEAD, body: JSON.stringify(body) })
    return { status: r.status, body: (await r.json()) as Any }
  }
  const read = async () => (await post('read')).body
  const answer = async () => (await (await app.request(free ? `/api/free-pages/${PAGE}?owner=ceo` : `/api/pages?persona=${persona}`)).json()) as Any
  return {
    file, copy, read, answer,
    write: (...cards: object[]) => writeFileSync(file, JSON.stringify({ persona, cards })),
    save: async (...ops: object[]) => post('save', { seen: (await read()).seen, ops }),
    undo: async () => post('undo', { seen: (await read()).seen }),
    act: async (action: string) => post(action, { seen: (await read()).seen, id: 'one', ...(action === 'accept' && { pictures: [{ print: SAME }] }) }),
    show: async () => ((free ? (await answer()).home : (await answer()).homes[0]) as HomeView).sections.find((s) => s.id === 'one') as HomeCard,
    raw: () => JSON.parse(readFileSync(file, 'utf8')).cards[0],
    saved: () => JSON.parse(readFileSync(copy, 'utf8')).cards.one.card,
  }
}
const card = (over: object = {}) => ({ id: 'one', title: '봄 화단', source: { kind: 'heading' }, ...over })
const CSS = { css: { 'border-radius': '4px' } }
const PIC = { look: { image: { svg: SVG } } }

describe.each(PLACES)('단위 2: %s에서 (그리는 판)', (where) => {
  drawing(true)
  it('새 카드에 SVG나 css → 카드는 보이고 꾸밈은 없고 기다림 (CS9 · CS19)', async () => {
    const t = desk(where)
    for (const over of [PIC, CSS, { look: { background: '#112233', text: '#112233' } }]) {
      t.write(card(over))
      const c = await t.show()
      expect([c.title, c.source.kind, c.look, c.css, c.problems, c.pending, c.pendingDress]).toEqual(['봄 화단', 'heading', undefined, undefined, undefined, undefined, over])
      expect(c.check).toMatchObject({ state: 'waiting', lookOnly: true })
    }
  })
  it('읽히는 색뿐이면 바로 보인다 (CS11)', async () => {
    const t = desk(where)
    const over = { look: { background: '#112233', borderWidth: 3 } }
    t.write(card())
    await t.act('seen')
    t.write(card(over))
    expect([(await t.show()).look, (await t.show()).pendingDress, (await t.show()).check]).toMatchObject([over.look, undefined, { state: 'changed', changes: ['꾸밈의 색이나 테두리가 바뀜'] }])
    expect([(await t.act('seen')).status, t.saved().look, (await t.show()).check]).toEqual([200, over.look, undefined])
  })
  it('이름과 css를 함께 고침 → 새 이름, 옛 꾸밈. save · seen은 409이고 파일과 사본 그대로. 받아들여야 오른다 (CS9 · CS10)', async () => {
    const t = desk(where)
    t.write(card(CSS))
    expect((await t.act('accept')).status).toBe(200)
    expect([(await t.show()).css, (await t.show()).check]).toEqual([CSS.css, undefined])
    const next = { css: { 'border-radius': '9px' } }
    t.write(card({ title: '여름 화단', ...next }))
    const c = await t.show()
    expect([c.title, c.css, c.pendingDress, c.pending]).toEqual(['여름 화단', CSS.css, next, undefined])
    const before = [readFileSync(t.file, 'utf8'), readFileSync(t.copy, 'utf8')]
    expect([(await t.save({ op: 'card-save', card: card({ title: '가을', ...next }) })).status, (await t.act('seen')).status]).toEqual([409, 409])
    expect([readFileSync(t.file, 'utf8'), readFileSync(t.copy, 'utf8')]).toEqual(before)
    expect((await t.act('accept')).status).toBe(200)
    expect([(await t.show()).css, (await t.show()).check, t.saved().css]).toEqual([next.css, undefined, next.css])
  })
  it('되돌리면 꾸밈만 확인된 것으로 — 새 카드가 지워지거나 새 이름이 옛 이름이 되지 않는다', async () => {
    const t = desk(where)
    t.write(card(PIC))
    expect((await t.act('revert')).status).toBe(200)
    expect([t.raw(), (await t.show()).check]).toEqual([card(), undefined])
    t.write(card({ title: '여름 화단', ...CSS }))
    expect((await t.act('revert')).status).toBe(200)
    expect([t.raw(), (await t.show()).check]).toEqual([card({ title: '여름 화단' }), undefined])
  })
  it('꾸밈을 모두 빼면 바로', async () => {
    const t = desk(where)
    t.write(card({ ...PIC, ...CSS }))
    await t.act('accept')
    t.write(card())
    const c = await t.show()
    expect([c.look, c.css, c.check]).toMatchObject([undefined, undefined, { state: 'changed', changes: ['꾸밈을 모두 뺌'] }])
    expect((await t.act('seen')).status).toBe(200)
  })
  it('홈의 답에 파일 이름이 없다 — 기다리는 동안에도, 확인한 뒤에도, 틀렸을 때도 (CS18)', async () => {
    const t = desk(where)
    const over = { look: { title: '#112233', image: { file: `${SECRET}.jpg` }, dark: { image: { file: `${SECRET}.png` } } } }
    for (const o of [over, { look: { image: { file: `x/${SECRET}.jpg` } } }]) {
      t.write(card(o))
      expect(JSON.stringify(await t.answer())).not.toContain(SECRET)
    }
    t.write(card(over))
    expect((await t.show()).check!.changes).toContain('그림 파일이 바뀜')
    await t.act('accept')
    expect([JSON.stringify(await t.answer()).includes(SECRET), (await t.show()).check, JSON.stringify(await t.read()).includes(SECRET)]).toEqual([false, undefined, true])
  })
})

describe('단위 2: 저장과 사본 (그리는 판)', () => {
  drawing(true)
  it('사용자가 화면에서 고친 색은 기다리지 않는다. 확인된 적 없는 css는 화면에서 저장하지 못하고, 있던 것은 남는다 (CS10)', async () => {
    const t = desk('홈')
    expect((await t.save({ op: 'card-add', card: card({ look: { background: '#112233' } }) })).status).toBe(200)
    expect([(await t.show()).look, (await t.show()).check]).toEqual([{ background: '#112233' }, undefined])
    const bad = await t.save({ op: 'card-save', card: card(CSS) })
    expect([bad.status, bad.body.detail.includes('손으로 적은 스타일(css)'), bad.body.detail.includes('4px')]).toEqual([409, true, false])
    t.write(card(CSS))
    await t.act('accept')
    expect((await t.save({ op: 'card-save', card: card({ title: '여름 화단', ...CSS }) })).status).toBe(200)
    expect([(await t.show()).title, (await t.show()).css]).toEqual(['여름 화단', CSS.css])
    expect((await t.save({ op: 'card-save', card: card({ css: { 'border-radius': '9px' } }) })).status).toBe(409)
  })
  it('사본에는 검사를 지난 꾸밈만. 받는 목록이 넓어지면 그 줄은 기다린다 (CS12)', async () => {
    const t = desk('홈')
    t.write(card({ css: { 'border-radius': '4px', cursor: 'none' } }))
    await t.act('accept')
    expect([t.saved().css, t.raw().css]).toEqual([CSS.css, { 'border-radius': '4px', cursor: 'none' }]) // 파일은 그대로
    expect((await t.show()).check).toBe(undefined)
    CSS_RULES.cursor = { say: '-', ok: () => true }
    const c = await t.show()
    expect([c.css, c.check?.state, c.pendingDress]).toEqual([CSS.css, 'waiting', { css: { 'border-radius': '4px', cursor: 'none' } }])
  })
  afterEach(() => void delete CSS_RULES.cursor)
  it('틀린 꾸밈이 든 카드도 화면에서 고칠 수 있다. 새로 틀리게는 저장하지 못한다', async () => {
    const t = desk('홈')
    t.write(card({ look: { title: 'red' } }))
    expect((await t.save({ op: 'card-save', card: card({ title: '여름 화단', look: { title: 'red' } }) })).status).toBe(200)
    expect((await t.save({ op: 'card-save', card: card({ look: { title: 'red', veil: 200 } }) })).status).toBe(400)
  })
  it('자료와 꾸밈이 함께 넓어지면 자료는 옛 카드로, 하나로 확인하고 하나로 되돌린다', async () => {
    const t = desk('홈')
    const links = (over: object = {}, meta: string[] = []) => ({ id: 'one', title: '링크', source: { kind: 'table', table: 'portal.links', row: { text: 'label', meta } }, ...over })
    t.write(links())
    await t.act('seen')
    t.write(links(CSS, ['note']))
    const c = await t.show()
    expect([c.source.row!.meta, c.pending!.source.row!.meta, 'css' in c.pending!, c.css, c.pendingDress, c.check!.lookOnly]).toEqual([[], ['note'], false, undefined, CSS, undefined])
    expect((await t.act('revert')).status).toBe(200)
    expect(t.raw()).toEqual(links())
  })
  it('같은 id의 기본 카드를 꾸민 것도 자료는 내 카드 그대로', async () => {
    const t = desk('홈')
    const base = (await t.read()).base[0]
    writeFileSync(t.file, JSON.stringify({ persona: 'ceo', cards: [{ ...base, ...CSS }] }))
    const c = (((await t.answer()).homes[0]) as HomeView).sections.find((s) => s.id === base.id)!
    expect([c.title, c.source, c.css, c.check!.lookOnly, c.pending]).toEqual([base.title, base.source, undefined, true, undefined])
  })
})

describe('그리지 못하는 꾸밈은 확인되지 않는다 (CS19)', () => {
  const COLORS: Dress[] = [{ look: { background: '#112233' } }, { look: { dark: 'same' } }, { look: { image: { gradient: { stops: ['#112233', '#445566'] } } } }, { look: { dark: { text: '#112233' } } }]
  const PARTS: [LookPart, Dress][] = [
    ['svg', PIC], ['svg', { look: { dark: { image: { svg: SVG } } } }], ['file', { look: { image: { file: 'a.jpg' } } }], ['file', { look: { dark: { image: { file: 'a.jpg' } } } }], ['css', CSS],
  ]
  it('지금 판은 css만 꺼져 있다. 갈래마다 따로 켜진다', () => {
    expect(SHIPPED).toEqual({ color: true, svg: true, file: true, css: false })
    for (const d of COLORS) expect([d, undrawnParts(d)]).toEqual([d, []])
    expect(undrawnParts({})).toEqual([])
    DRAWN_PARTS.svg = DRAWN_PARTS.file = false
    for (const [part, dress] of PARTS) {
      expect([dress, undrawnParts(dress)]).toEqual([dress, [part]])
      DRAWN_PARTS[part] = true
      expect([dress, undrawnParts(dress)]).toEqual([dress, []])
      expect(undrawnParts({ look: { title: '#112233', image: { svg: SVG } }, css: { 'text-align': 'left' } })).toEqual((['css', 'svg'] as LookPart[]).filter((p) => p !== part))
      DRAWN_PARTS[part] = false
    }
    Object.assign(DRAWN_PARTS, SHIPPED)
  })
  describe.each(PLACES)('%s', (where) => {
    drawing(false)
    beforeEach(() => void (DRAWN_PARTS.svg = false)) // 끄는 판도 같은 규칙이다 (SVG를 다시 끌 때)
    const copyOf = (t: ReturnType<typeof desk>) => {
      const { look, css } = t.saved()
      return { look, css }
    }
    const NONE = { look: undefined, css: undefined }
    it('accept: 꾸밈만 기다리면 409이고 사본이 생기지 않는다. seen도 409. revert는 된다', async () => {
      for (const [, dress] of PARTS) {
        const t = desk(where)
        t.write(card(dress))
        expect((await t.show()).check).toMatchObject({ state: 'waiting', lookOnly: true, lookOff: true })
        const no = await t.act('accept')
        expect([dress, no.status, no.body.detail]).toEqual([dress, 409, '이 판은 아직 이 꾸밈을 그리지 못해 받아들이지 않는다 — 꾸밈을 되돌리거나 그대로 둔다'])
        expect([(await t.act('seen')).status, existsSync(t.copy)]).toEqual([409, false])
        expect((await t.act('revert')).status).toBe(200)
        expect([t.raw(), copyOf(t), (await t.show()).check]).toEqual([card(), NONE, undefined])
      }
    })
    it('accept: 자료도 함께 기다리면 자료만 확인된다. 앞의 확인된 꾸밈은 남고 새 꾸밈은 계속 기다린다', async () => {
      const filter = where === '상황의 홈' ? [{ field: 'situationIds', is: 'situation' }] : []
      const link = (meta: string[], over: object = {}) => ({ id: 'one', title: '링크', source: { kind: 'table', table: 'portal.links', filter, row: { text: 'label', meta } }, ...over })
      for (const was of [{}, CSS]) {
        const t = desk(where)
        DRAWN_PARTS.css = true // 앞의 판에서 확인해 둔 것
        t.write(link([], was))
        await t.act('css' in was ? 'accept' : 'seen')
        DRAWN_PARTS.css = false
        t.write(link(['note'], PIC))
        expect((await t.show()).check).toMatchObject({ state: 'waiting', lookOff: true })
        expect((await t.show()).check).not.toHaveProperty('lookOnly')
        expect((await t.act('accept')).status).toBe(200)
        const c = await t.show()
        expect([t.saved().source.row.meta, copyOf(t), c.source.row!.meta, c.look, c.css, c.pendingDress]).toEqual([['note'], { ...NONE, ...was }, ['note'], undefined, (was as Any).css, PIC])
        expect(c.check).toMatchObject({ state: 'waiting', lookOnly: true })
        expect(t.raw()).toEqual(link(['note'], PIC)) // 파일은 그대로
      }
    })
    it('save: card-add와 card-save로 확인된 적 없는 그림이나 css를 보내면 거절하고 사본은 그대로다', async () => {
      for (const [part, dress] of PARTS) {
        const [a, b] = [desk(where), desk(where)]
        const added = await a.save({ op: 'card-add', card: card(dress) })
        b.write(card())
        await b.act('seen')
        const saved = await b.save({ op: 'card-save', card: card({ title: '여름 화단', ...dress }) })
        expect([part, added.status, saved.status]).toEqual([part, 409, 409])
        expect([existsSync(a.copy), copyOf(b), b.saved().title]).toEqual([false, NONE, '봄 화단'])
      }
    })
    it('save: 지우고 같은 id로 다시 더해도, 자리와 크기를 바꿔도, 감췄다 다시 놓아도', async () => {
      const t = desk(where)
      t.write(card())
      await t.act('seen')
      t.write(card(PIC))
      for (const ops of [[{ op: 'layout', boxes: { one: [0, 0, 6, 2] } }], [{ op: 'layout', boxes: { one: [2, 3, 8, 2] } }], [{ op: 'hide', id: 'one' }], [{ op: 'show', id: 'one' }]]) {
        expect([ops, (await t.save(...ops)).status, copyOf(t)]).toEqual([ops, 200, NONE])
      }
      expect((await t.show()).check).toMatchObject({ state: 'waiting', lookOff: true })
      expect((await t.save({ op: 'card-remove', id: 'one' }, { op: 'card-add', card: card(PIC) })).status).toBe(409)
      await t.act('revert')
      expect((await t.save({ op: 'card-remove', id: 'one' }, { op: 'card-add', card: card(PIC) })).status).toBe(409)
      expect([copyOf(t), (await t.show()).look]).toEqual([NONE, undefined])
    })
    it('accept: 감춘 것이 화면 밖에서 풀리고 꾸밈도 바뀌었으면 다시 보이기만 되고 꾸밈은 기다린다', async () => {
      const t = desk(where)
      await t.save({ op: 'card-add', card: card() }, { op: 'hide', id: 'one' })
      t.write(card(PIC))
      expect((await t.act('accept')).status).toBe(200)
      expect([copyOf(t), (await t.show()).look, (await t.show()).check!.lookOnly]).toEqual([NONE, undefined, true])
    })
    it('없어진 카드를 되돌려 놓아도 확인된 꾸밈만. 되돌리기 하나(undo)도 새로 확인하지 않는다', async () => {
      const t = desk(where)
      await t.save({ op: 'card-add', card: card() })
      t.write(card(PIC))
      t.write()
      expect((await t.act('revert')).status).toBe(200)
      expect([t.raw(), copyOf(t)]).toEqual([card(), NONE])
      t.write(card(PIC))
      expect((await t.act('revert')).status).toBe(200)
      expect((await t.undo()).status).toBe(200)
      expect([t.raw(), copyOf(t), (await t.show()).check!.lookOff]).toEqual([card(PIC), NONE, true])
    })
    it('꾸밈을 모두 빼는 것은 바로이고, 봤다로 사본에서도 빠진다', async () => {
      const t = desk(where)
      DRAWN_PARTS.css = true
      t.write(card(CSS))
      await t.act('accept')
      DRAWN_PARTS.css = false
      expect([(await t.show()).css, (await t.show()).check]).toEqual([CSS.css, undefined])
      t.write(card())
      expect((await t.show()).check).toMatchObject({ state: 'changed', changes: ['꾸밈을 모두 뺌'] })
      expect([(await t.act('seen')).status, copyOf(t)]).toEqual([200, NONE])
    })
  })
  describe('확인 창', () => {
    drawing(false)
    const answers = (item: object) => {
      const html = renderToStaticMarkup(h(CheckDialog, { item, error: '', busy: false, screenName: String, sizeOf: () => null, lenderOf: String, onAnswer: () => {}, onClose: () => {} } as Any))
      return { names: [...html.matchAll(/data-answer="(\w+)"/g)].map((m) => m[1]), why: /data-look-off[^>]*>([^<]*)</.exec(html)?.[1] }
    }
    const item = async (cards: object[]) => {
      const t = desk('홈')
      for (const [i, c] of cards.entries()) {
        t.write(c)
        if (i < cards.length - 1) await t.act('seen')
      }
      const c = await t.show()
      return { kind: 'card', id: 'one', title: c.title, card: c }
    }
    it('꾸밈만 기다리면 받아들이기가 없고 까닭 한 줄과 되돌리기만. 켜면 받아들이기가 돌아온다', async () => {
      expect(answers(await item([card(CSS)]))).toEqual({ names: ['revert'], why: '이 판은 아직 이 꾸밈을 그리지 못해 받아들일 수 없다. 꾸밈을 되돌리거나 그대로 둘 수 있다.' })
      DRAWN_PARTS.css = true
      expect(answers(await item([card(CSS)]))).toEqual({ names: ['accept', 'revert'], why: undefined })
    })
    it('자료도 기다리면 받아들이기가 있고 꾸밈은 남는다고 말한다. 꾸밈이 없는 카드의 창은 그대로', async () => {
      const link = (to: string, over: object = {}) => ({ id: 'one', title: '바로가기', source: { kind: 'shortcut', to }, ...over })
      expect(answers(await item([link('links'), link('keywords', CSS)]))).toEqual({ names: ['accept', 'revert'], why: '이 판은 아직 이 꾸밈을 그리지 못한다. 받아들여도 꾸밈은 계속 기다린다.' })
      expect(answers(await item([link('links'), link('keywords')]))).toEqual({ names: ['accept', 'revert'], why: undefined })
      expect(answers(await item([card()]))).toEqual({ names: ['seen'], why: undefined })
    })
  })
})

describe('화면에 보이는 것은 그대로다', () => {
  it('꾸미지 않은 카드에는 새 칸이 하나도 없다. 판정도 같다', async () => {
    for (const where of PLACES) {
      const t = desk(where)
      t.write(card())
      expect(await t.show()).toEqual({ id: 'one', title: '봄 화단', weight: 'normal', empty: '자료가 없는 글 한 줄', source: { kind: 'heading', ref: '내 카드 — 구분 제목' }, mine: true, check: { state: 'new', changes: [], lines: [] } })
      await t.act('seen')
      t.write(card({ title: '여름 화단' }))
      expect((await t.show()).check).toEqual({ state: 'changed', changes: ['이름이 "봄 화단"에서 "여름 화단"으로'], lines: ['- "title": "봄 화단"', '+ "title": "여름 화단"'] })
    }
    const plain = card()
    expect([tidyDress(plain) === plain, swapFiles({}, () => null)]).toEqual([true, {}])
  })
  it('틀린 꾸밈 열 가지 → 카드는 까닭만 빼고 꾸미지 않은 카드와 같다. look · css가 아닌 모르는 칸은 지금처럼 카드의 까닭 (CS2)', async () => {
    const t = desk('홈')
    t.write(card())
    const plain = await t.show()
    const bad = [{ look: 'x' }, { look: { background: 'red' } }, { look: { veil: 200 } }, { look: { image: { file: '../a.jpg' } } }, { look: { image: { url: 'http://mock.example/a.png' } } }, { look: { dark: 'auto' } }, { css: [] }, { css: { position: 'fixed' } }, { css: { filter: 'url(a)' } }, { css: { 'border-radius': '9999%' } }]
    for (const over of bad) {
      t.write(card(over))
      const { lookProblems, ...rest } = await t.show()
      expect([over, rest, lookProblems!.length > 0]).toEqual([over, plain, true])
    }
    t.write(card({ locc: {} }))
    expect((await t.show()).problems!.join()).toContain('모르는 칸 "locc"')
  })
  it('schema:check: 틀린 꾸밈은 까닭, 맞는 꾸밈은 확인을 기다림. 어느 쪽도 값을 찍지 않는다', () => {
    const run = (over: object) => {
      const dir = join(TMP, String(made++))
      mkdirSync(dir)
      writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [card(over)] }))
      const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts')], { env: { PATH: process.env.PATH, MADELEINE_HOME_DIR: dir }, encoding: 'utf8' })
      return { code: r.status, out: r.stdout + r.stderr }
    }
    const bad = run({ look: { image: { file: `x/${SECRET}.jpg` } }, css: { filter: `url(${SECRET})` } })
    expect([bad.code, bad.out.includes('카드 "one" › look.image.file:'), bad.out.includes('카드 "one" › css.filter:'), bad.out.includes(SECRET)]).toEqual([1, true, true, false])
    const good = run({ look: { image: { file: `${SECRET}.jpg` } } })
    expect([good.code, good.out.includes('확인을 기다리는 카드 1'), good.out.includes('그림 파일이 바뀜'), good.out.includes(SECRET)]).toEqual([0, true, true, false])
  }, 20000)
})
