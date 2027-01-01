// 카드 배경의 SVG (이슈 #264 단위 5, docs/security/security-card-style.md 4절 · CS4 ~ CS6 · CS10 · CS11 · CS16 · CS17).
// 진짜 해석기와의 견줌 · 그린 그림의 대비 · 1초는 jsdom이 모른다 — 브라우저로 따로 쟀다. 자료는 지어낸 것이고 저장은 임시 폴더에
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountHome } from '../../core-api/src/home/route'
import { mountPages } from '../../core-api/src/pages'
import { originsOf, SITES } from '../../core-api/src/site'
import { changedLines } from '../../../packages/db/src/home-confirm'
import { unseenPart } from '../../../packages/db/src/home-edit'
import { cleanDress, layersOf, type CardLook } from '../../../schemas/card-look'
import { contrast, paintLook, READS, rgbOf, svgUrl, type Dots } from '../../../schemas/card-look-paint'
import { cleanSvg, SVG_LIMITS } from '../../../schemas/card-look-svg'
import type { HomeView } from '../../../schemas/home-cards'
import { LOOK_SETS } from '../src/widgets/persona-home/model/looks'
import { wear } from '../src/widgets/persona-home/model/look'
import { coverMine } from '../src/widgets/persona-home/model/mine'
import { dotsIn, measure, tryDraw, type Tools, type Use } from '../src/widgets/persona-home/model/picture'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] })
const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { CheckDialog } = await import('../src/widgets/persona-home/ui/CheckDialog')
const { HomeBoard } = await import('../src/widgets/persona-home/ui/HomeBoard')
const { MemoryRouter } = await import('react-router')
const NS = 'xmlns="http://www.w3.org/2000/svg"'
const wrap = (inside: string, more = '') => `<svg ${NS}${more}>${inside}</svg>`
const why = (svg: string) => (cleanSvg(svg) as { why?: string }).why
const PAPERS = LOOK_SETS.paper.tones.map((t) => t.look)

describe('검사와 다시 적기 (CS5)', () => {
  it('모눈종이 셋과 받는 꼴은 지나고, 다시 적어도 같은 글이다', () => {
    for (const look of PAPERS) expect(cleanDress({ look })).toEqual({ dress: { look }, problems: [] })
    const all = wrap(
      '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" gradientTransform="rotate(30, 2 2)" x1="0%"><stop offset=".5" stop-color="#FFF" stop-opacity="1e-1"/></linearGradient><radialGradient id="b" fx="1" spreadMethod="reflect"/></defs>' +
        '<g transform="translate(1,2) scale(-1)" opacity=".5"><path d="M0 0c1,1 2-2.5.5 3z" fill="url(#a)" fill-rule="evenodd"/><rect rx="2" width="9px" height="9"/><ellipse/><line x2="4" stroke="red" stroke-width="2" stroke-dasharray="4 2" stroke-linecap="round"/><polyline points="1,2 3,4"/><polygon points="1 2 3 4 5 6"/></g>',
      ' viewBox="0 0 9 9" preserveAspectRatio="xMidYMid slice"',
    )
    expect(cleanSvg(all)).toEqual({ svg: all })
    expect(cleanDress({ look: { image: { svg: `${wrap("<g id='a' />")}\n` } } }).dress.look!.image).toEqual({ svg: wrap('<g id="a"/>') }) // 받은 글이 아니라 다시 적은 글
    expect(cleanSvg(` <svg\n ${NS.replaceAll('"', "'")} ><path d = "M0 0\n\tL4 4" ></path >\n</svg >\n`)).toEqual({ svg: wrap('<path d="M0 0 L4 4"></path>') })
  })
  it('나쁜 꼴은 모두 거절한다', () => {
    const bad = {
      '스크립트': wrap('<script>1</script>'), '대문자 스크립트': wrap('<SCRIPT/>'), '이름 공간 스크립트': wrap('<svg:script/>'), foreignObject: wrap('<foreignObject><p/></foreignObject>'), '사건 속성': wrap('', ' onload="1"'), '붙은 사건 속성': wrap('<g fill="red"onclick="1"/>'),
      '움직임': wrap('<circle><animate attributeName="r" dur="1s"/></circle>'), set: wrap('<set/>'), animateTransform: wrap('<animateTransform/>'), style: wrap('<style>*{}</style>'), 'style 속성': wrap('<g style="fill:red"/>'), class: wrap('<g class="a"/>'),
      image: wrap('<image href="https://mock.example/a.png"/>'), use: wrap('<use href="#a"/>'), a: wrap('<a href="https://mock.example/"/>'), 'xlink:href': wrap('<g xlink:href="#a"/>'), 'xmlns:xlink': wrap('', ' xmlns:xlink="http://www.w3.org/1999/xlink"'),
      '바깥 색': wrap('<g fill="url(https://mock.example/a#b)"/>'), '색과 바깥': wrap('<g fill="url(#a) url(//mock.example)"/>'), 'var': wrap('<g fill="var(--x)"/>'), pattern: wrap('<pattern/>'), mask: wrap('<mask/>'), filter: wrap('<filter/>'), 'filter 속성': wrap('<g filter="url(#a)"/>'), marker: wrap('<marker/>'), text: wrap('<text>글</text>'), switch: wrap('<switch/>'),
      DOCTYPE: `<!DOCTYPE svg [<!ENTITY a "b">]>${wrap('')}`, CDATA: wrap('<![CDATA[<script/>]]>'), '선언': `<?xml version="1.0"?>${wrap('')}`, '스타일 선언': `<?xml-stylesheet href="https://mock.example/a.css"?>${wrap('')}`, '설명': wrap('<!-- a -->'), '글자 부르기': wrap('<g fill="&#114;ed"/>'),
      '한글': wrap('<g id="가"/>'), 'NUL': wrap('<g\u0000/>'), '글': wrap('a'), '뒤의 글': `${wrap('')}a`, '둘': wrap('') + wrap(''), '안의 svg': wrap(wrap('')), '짝 틀림': wrap('<g></defs>'), '안 닫힘': `<svg ${NS}><g>`, '이름 공간 없음': '<svg><g/></svg>', '다른 이름 공간': '<svg xmlns="http://www.w3.org/1999/xhtml"/>', '두 번': wrap('<g fill="red" fill="blue"/>'), '따옴표 없음': wrap('<circle r=4/>'), '안의 이름 공간': wrap(`<g ${NS}/>`),
      '긴 글': wrap(' '.repeat(SVG_LIMITS.bytes)), '많은 태그': wrap('<g/>'.repeat(300)), '깊음': wrap('<g>'.repeat(12) + '</g>'.repeat(12)), '큰 수': wrap('<circle r="1e9"/>'), '아주 큰 지수': wrap('<circle r="1e999"/>'), '짧은 점선': wrap('<line stroke-dasharray="0.001"/>'), '0뿐인 점선': wrap('<line stroke-dasharray="0 0"/>'), '이름 자리': wrap('<g constructor="1"/>'), '__proto__': wrap('<g __proto__="1"/>'), '빈 글': '', 'svg 아님': '<g/>',
    }
    for (const [name, svg] of Object.entries(bad)) expect([name, typeof why(svg)]).toEqual([name, 'string'])
    expect(cleanSvg(wrap('<g>'.repeat(11) + '</g>'.repeat(11)))).toHaveProperty('svg')
  })
  it('지수는 두 자리까지: 나눠 읽어 한도를 지나치지 않는다', () => {
    for (const n of ['1e006', '1e0038', '1e+0030', '1E-001']) expect([n, why(wrap(`<path d="M0 0L${n} 4"/>`)), typeof why(wrap(`<circle r="${n}"/>`)), typeof why(wrap(`<polygon points="1 ${n}"/>`))]).toEqual([n, '<path>의 d에 받지 않는 값이 있다', 'string', 'string'])
    expect(cleanSvg(wrap('<path d="M0 0L1e02 1e-3"/>'))).toHaveProperty('svg')
  })
  it('점선의 토막은 0이나 1부터, 여덟까지. 보통의 점선은 지난다', () => {
    const dash = (v: string) => 'svg' in cleanSvg(wrap(`<line stroke-dasharray="${v}"/>`))
    expect(['4 2', '4,2', '1', '0 3', '6 2 1 2', '1 2 3 4 5 6 7 8', 'none', '2.5'].map((v) => [v, dash(v)])).toEqual(['4 2', '4,2', '1', '0 3', '6 2 1 2', '1 2 3 4 5 6 7 8', 'none', '2.5'].map((v) => [v, true]))
    for (const v of ['.5', '4 .9', '1 2 3 4 5 6 7 8 9', `${'0 '.repeat(3000)}1`]) expect([v.slice(0, 20), dash(v)]).toEqual([v.slice(0, 20), false])
  })
  it('이어 까는 그림은 폭과 높이를 8px부터 적는다. 가득 까는 그림은 안 적어도 된다', () => {
    const fits = (more: string, fit?: string) => !!cleanDress({ look: { image: { svg: `<svg ${NS}${more}/>`, ...(fit && { fit }) } } }).dress.look
    expect([[' width="8" height="8px"', 'tile'], [' width="200" height="8"', 'tile'], ['', 'cover'], ['']].map(([m, f]) => fits(m, f))).toEqual([true, true, true, true])
    for (const more of ['', ' width="7.9" height="20"', ' width="20" height=".01"', ' width="1e-9" height="20"', ' width="100%" height="100%"', ' width="20" viewBox="0 0 1000 1"', ' height="20"', ' width="-9" height="9"']) expect([more, fits(more, 'tile')]).toEqual([more, false])
    expect(cleanDress({ look: { image: { svg: `<svg ${NS}/>`, fit: 'tile' } } }).problems[0]).toBe('look.image.svg: 이어 깔려면 <svg>에 width와 height를 8px부터 적는다')
  })
  it('까닭에는 태그 이름까지만. SVG의 글과 값은 없다', () => {
    expect(why(wrap('<script>secret</script>'))).toBe('<script>은 받지 않는다')
    for (const inside of ['<secret-tag/>', '<g secret="1"/>', '<g fill="secret!"/>', 'secret', '<g id="1secret"/>', `<${'secret'.repeat(9)}/>`]) expect([inside, why(wrap(inside))!.includes('secret')]).toEqual([inside, false])
    expect(cleanDress({ look: { image: { svg: wrap('<script/>') }, dark: { text: '#112233', image: { svg: wrap('<use/>') } } } }).problems).toEqual(['look.image.svg: <script>은 받지 않는다', 'look.dark.image.svg: <use>은 받지 않는다'])
  })
  it('심술궂게 긴 글도 바로 끝난다', () => {
    const t = performance.now()
    for (const s of ['<svg' + ' '.repeat(8000), `<svg ${NS}` + ' a="1"'.repeat(1300) + '!', '<'.repeat(8000), wrap(`<path d="${'1'.repeat(7000)}x"/>`), wrap(`<g transform="${'rotate(1) '.repeat(700)}x"/>`), wrap(`<g transform="rotate(${'1 , '.repeat(1700)}x"/>`), wrap(`<polygon points="${'1 '.repeat(3600)}x"/>`)]) expect(why(s)).toBeTypeOf('string')
    expect(performance.now() - t).toBeLessThan(300)
  })
})

const SVG = wrap('<circle r="4"/>', ' width="9" height="9"')
const OTHER = wrap('<circle r="5"/>')
const TMP = mkdtempSync(join(tmpdir(), 'card-look-svg-'))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
let made = 0
function desk() {
  const dir = join(TMP, String(made++))
  mkdirSync(dir, { mode: 0o700 })
  const origins = originsOf(SITES.team)
  const app = new Hono().basePath('/api')
  mountPages(app as never, () => dir)
  mountHome(app as never, { placeOf: () => ({ dir, own: false }), origins, readLinks: async () => [], log: () => {} } as Any)
  const post = async (action: string, body: object = {}) => {
    const r = await app.request(`/api/home/ceo/${action}`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: [...origins][0], 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { status: r.status, body: (await r.json()) as Any }
  }
  const seen = async () => (await post('read')).body.seen
  const view = async () => ((await (await app.request('/api/pages?persona=ceo')).json()) as Any).homes[0] as HomeView
  return {
    write: (over: object, more: object = {}) => writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: [card(over)], ...more })),
    save: async (...ops: object[]) => post('save', { seen: await seen(), ops }),
    act: async (action: string) => (await post(action, { seen: await seen(), id: 'one' })).status,
    undo: async () => (await post('undo', { seen: await seen() })).status,
    view,
    show: async () => (await view()).sections.find((s) => s.id === 'one')!,
    saved: () => JSON.parse(readFileSync(join(dir, '.confirmed', 'ceo.json'), 'utf8')).cards.one?.card.look,
  }
}
const card = (over: object = {}) => ({ id: 'one', title: '봄 화단', source: { kind: 'heading' }, ...over })
const pic = (svg: string, more: object = {}) => ({ look: { image: { svg, ...more } } })

describe('확인 (CS10 · CS11)', () => {
  it('받아들여야만 보인다. 봤다 · 이름 고치기 · 옮기기 · 감췄다 보이기 · 되돌리기 하나로는 확인되지 않는다', async () => {
    const t = desk()
    t.write({})
    await t.act('seen')
    t.write(pic(SVG))
    const still = async (what: string) => expect([what, (await t.show())?.look, (await t.show())?.check?.state, t.saved()]).toEqual([what, undefined, what === '감춤' ? undefined : 'waiting', undefined])
    await still('처음')
    expect(await t.act('seen')).toBe(409)
    await still('봤다')
    for (const over of [{}, { title: '여름 화단' }]) {
      const r = await t.save({ op: 'card-save', card: card({ ...pic(SVG), ...over }) })
      expect([r.status, r.body.detail]).toEqual([409, '"one"은 확인을 기다리는 카드다 — 먼저 받아들이거나 되돌린다'])
    }
    for (const [what, op] of [['옮김', { op: 'layout', boxes: { one: [2, 3, 8, 2] } }], ['감춤', { op: 'hide', id: 'one' }], ['다시 보임', { op: 'show', id: 'one' }]] as const) {
      expect([what, (await t.save(op)).status]).toEqual([what, 200])
      await still(what)
    }
    expect([await t.act('revert'), await t.undo()]).toEqual([200, 200])
    await still('되돌리기를 되돌림')
    expect([await t.act('accept'), (await t.show()).look, (await t.show()).check]).toEqual([200, pic(SVG).look, undefined])
    // 확인한 그림은 이름을 고쳐도 남고, 다른 그림이나 다른 fit은 다시 기다린다
    expect([(await t.save({ op: 'card-save', card: card({ title: '여름 화단', ...pic(SVG) }) })).status, (await t.show()).look]).toEqual([200, pic(SVG).look])
    for (const over of [pic(OTHER), pic(SVG, { fit: 'tile' }), { look: { ...pic(SVG).look, dark: { image: { svg: OTHER } } } }]) {
      t.write(pic(SVG))
      const r = await t.save({ op: 'card-save', card: card(over) })
      expect([r.status, r.body.detail]).toEqual([409, '"one"의 배경 그림이 창에서 본 그림이 아니다. 그사이 그림 파일이 바뀌었거나 없어졌을 수 있다 — 카드 고치기에서 꾸밈을 펴 다시 보고 저장한다'])
      t.write(over)
      expect([(await t.show()).look, (await t.show()).pendingDress]).toEqual([pic(SVG).look, over])
    }
  })
  it('새로 더하는 카드의 그림도 거절한다. dark 안의 그림과 파일도. 창이 그려 보인 것만 받는다 (card-look-edit.test.ts)', async () => {
    for (const look of [pic(SVG).look, { dark: { image: { svg: SVG } } }, { image: { file: 'a.jpg' } }, { dark: { image: { file: 'a.jpg' } } }]) expect((await desk().save({ op: 'card-add', card: card({ look }) })).status).toBe(409)
    const [copy, base] = [{ cards: {}, hidden: [] }, { sections: [] }] as Any[]
    expect([unseenPart(copy, base, card(pic(SVG)) as Any), unseenPart(copy, base, card(pic(SVG)) as Any, (p) => 'svg' in p && p.svg === SVG), unseenPart(copy, base, card({ look: { background: '#112233' } }) as Any)]).toEqual(['picture', null, null])
  })
  it('감춘 사이 바뀐 꾸밈은 창이 그려 보일 수 있게 앞뒤가 함께 온다', async () => {
    const t = desk()
    t.write({ look: { background: '#112233' } })
    await t.act('seen')
    await t.save({ op: 'hide', id: 'one' })
    t.write(pic(SVG))
    expect((await t.view()).hiddenCards!.find((h) => h.id === 'one')).toMatchObject({ waiting: true, look: { background: '#112233' }, pendingDress: pic(SVG), check: { state: 'waiting' } })
  })
  it('꾸밈에서 바뀐 줄은 길어도 자르지 않는다. 카드의 줄은 지금처럼 자른다', async () => {
    const long = wrap('<circle r="4"/>'.repeat(200))
    const t = desk()
    t.write(pic(long))
    expect((await t.show()).check!.lines.join('\n')).toContain(JSON.stringify(long))
    expect(changedLines({}, { a: 'x'.repeat(500) }).join('').length).toBeLessThan(300)
  })
})

describe('확인 창 (CS6 · CS10)', () => {
  const html = (item: object) => renderToStaticMarkup(h(CheckDialog, { item, error: '', busy: false, screenName: String, sizeOf: () => null, lenderOf: String, onAnswer: () => {}, onClose: () => {} } as Any))
  const waiting = (over: object) => ({ id: 'one', title: '봄 화단', weight: 'normal', empty: '', source: { kind: 'heading' }, mine: true, check: { state: 'waiting', lookOnly: true, changes: [], lines: [] }, ...over })
  const off = (s: string) => /<button[^>]*data-answer="accept"[^>]*>/.exec(s)![0].includes('aria-disabled="true"')
  it('그려 보기 전에는 받아들일 수 없고 그림도 없다. 되돌리기는 된다. 색만이면 바로 넷을 그린다', () => {
    const picture = html({ kind: 'card', id: 'one', title: '봄 화단', card: waiting({ pendingDress: pic(SVG) }) })
    expect([off(picture), picture.includes('data-drawn="drawing"'), picture.includes('<figure'), /data-answer="revert"[^>]*aria-disabled="true"/.test(picture)]).toEqual([true, true, false, false])
    const color = html({ kind: 'card', id: 'one', title: '봄 화단', card: waiting({ pendingDress: { look: { background: '#112233', text: '#112233' } } }) })
    expect([off(color), color.match(/<figure/g)!.length, color.includes('data-drawn-note')]).toEqual([false, 4, false])
  })
  it('감춘 카드의 창은 꾸밈까지 받아들인다고 말한다. css는 한 줄도 빼지 않는다', () => {
    const css = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`x-${i}`, `${i}px`]))
    const text = html({ kind: 'hidden', id: 'one', title: '봄 화단', check: { state: 'waiting', lookOnly: true, changes: [], lines: [] }, pendingDress: { look: { background: '#112233' }, css } })
    expect([text.includes('다시 보이면 아래의 새 꾸밈까지 받아들인다'), Object.keys(css).every((k) => text.includes(`+ ${k}: `))]).toEqual([true, true])
  })
})

describe('무거운 그림 (security-card-style.md 12-3절)', () => {
  // 그리는 시간을 지어낸다: 그림마다 잴 때마다의 ms
  const tools = (ms: Record<string, number[]>, more: Partial<Tools> = {}) => {
    const drawn: string[] = []
    const t: Tools = { open: async (p) => p as Any, draw: (_, p) => (drawn.push((p as Any).svg), (ms[(p as Any).svg] ?? [1]).shift() ?? 1), count: () => [[1, 2, 3, 1]], ...more }
    return { t, drawn }
  }
  const uses = (list: Record<string, number>) => new Map(Object.entries(list).map(([svg, times]): [string, Use] => [svg, { p: { svg }, times }]))
  it('하나씩 재며 더하고, 1초를 넘으면 남은 그림은 풀지 않는다', async () => {
    const { t, drawn } = tools({ a: [600, 600], b: [600, 600], c: [1] })
    const known = new Map()
    expect([await measure(uses({ a: 1, b: 1, c: 1, d: 1 }), { known, tools: t }), [...known.keys()], drawn]).toEqual([['c', 'd'], ['a', 'b'], ['a', 'b', 'b']])
  })
  it('바쁜 순간에 느리게 나온 가벼운 그림은 한 번 더 재서 남는다', async () => {
    const { t } = tools({ a: [3000, 2] })
    const known = new Map()
    expect([await measure(uses({ a: 1, b: 1 }), { known, tools: t }), known.get('a'), known.has('b')]).toEqual([[], { dots: [[1, 2, 3, 1]], ms: 2 }, true])
  })
  it('못 푼 그림 하나가 나머지를 막지 않는다', async () => {
    const { t } = tools({}, { open: async (p) => { if ((p as Any).svg === 'a') throw new Error('x'); return {} as Any } })
    const known = new Map()
    await measure(uses({ a: 1, b: 1 }), { known, tools: t })
    expect([known.get('a').dots, known.get('b').dots]).toEqual([null, [[1, 2, 3, 1]]])
  })
  it('홈: 카드마다 더해 1초를 넘기는 카드는 색만 그리고 이름을 말한다. 가벼운 것은 그 뒤에도 남는다', async () => {
    const [big, light] = [wrap('<circle r="41"/>'), wrap('<circle r="42"/>')]
    const { t } = tools({ [big]: [400], [light]: [1] })
    expect(await tryDraw([{ svg: big }, { svg: light }], [100, 100], { tools: t })).toBe('ok')
    const cards = Array.from({ length: 4 }, (_, i) => ({ id: `c${i}`, title: `카드${i}`, weight: 'normal', empty: '', source: { kind: 'heading' }, mine: true, look: { background: '#ffffff', image: { svg: i === 3 ? light : big } } }))
    const view = { persona: 'ceo', sections: cards, layout: Object.fromEntries(cards.map((c, i) => [c.id, [0, i, 12, 1]])) }
    const html = renderToStaticMarkup(h(MemoryRouter, null, h(HomeBoard as Any, { persona: 'ceo', personaName: '가', view, sections: cards, sectionsOf: (v: Any) => v.sections, pages: [], screens: [], focus: false, covered: false, hrefOf: String, renderRows: () => null, getLinks: async () => [], getKeywords: async () => [], reload: async () => null, onDirty: () => {}, discards: 0, asked: null, ready: true })))
    expect([html.match(/--look-image:/g)?.length, html.match(/data-look-face/g)?.length, /배경 그림이 무거워 카드 1장은 색만 보인다: 카드2/.test(html)]).toEqual([3, 4, true])
  })
  it('받아들이기 전: 색까지 세야 ok. 못 세면 bad, 1초를 넘으면 slow', async () => {
    const ask = (more: Partial<Tools>, ms = 1) => tryDraw([{ svg: 'x' }], [100, 100], { known: new Map(), tools: tools({ x: [ms] }, more).t })
    expect([await ask({}), await ask({ count: () => { throw new Error('x') } }), await ask({ count: () => [] }), await ask({}, 1001), await tryDraw([{ file: 'a.jpg' }], [1, 1])]).toEqual(['ok', 'bad', 'bad', 'slow', 'bad'])
  })
  it('이어 까는 그림은 카드를 채워 그려서 잰다', async () => {
    const filled: Any[] = []
    const to = { scale() {}, createPattern: (_: Any, how: string) => how, fillRect: (...a: number[]) => filled.push([to.fillStyle, ...a]), drawImage: () => filled.push('한 장'), getImageData: () => ({ data: [1, 2, 3, 255] }), fillStyle: '' } as Any
    const was = document.createElement
    document.createElement = (() => ({ getContext: () => to })) as Any
    const image = G.Image
    G.Image = class { width = 9; height = 9; async decode() {} }
    try {
      expect([await tryDraw([{ svg: SVG, fit: 'tile' }], [431, 260], { known: new Map() }), filled[0]]).toEqual(['ok', ['repeat', 0, 0, 431, 260]])
    } finally {
      document.createElement = was
      G.Image = image
    }
  })
  it('?plain에서는 창도 그리지 않고 되돌리기만 준다. 까닭을 말한다', () => {
    dom.window.history.replaceState(null, '', '/?plain')
    try {
      const card = { id: 'one', title: '봄 화단', weight: 'normal', empty: '', source: { kind: 'heading' }, mine: true, check: { state: 'waiting', lookOnly: true, changes: [], lines: [] } }
      for (const look of [pic(SVG).look, { background: '#112233' }]) {
        const html = renderToStaticMarkup(h(CheckDialog, { item: { kind: 'card', id: 'one', title: '봄 화단', card: { ...card, pendingDress: { look } } }, error: '', busy: false, screenName: String, sizeOf: () => null, lenderOf: String, onAnswer: () => {}, onClose: () => {} } as Any))
        expect([[...html.matchAll(/data-answer="(\w+)"/g)].map((m) => m[1]), html.includes('data-drawn="plain"'), html.includes('<figure')]).toEqual([['revert'], true, false])
      }
    } finally {
      dom.window.history.replaceState(null, '', '/')
    }
  })
})

describe('그리기 (CS4 · CS16 · CS17)', () => {
  const dots: Dots = [[76, 127, 211, 0.45], [0, 0, 0, 0]]
  it('data: 그림으로만. 글은 모두 바꿔 적어 url() 밖으로 나가지 못한다', () => {
    expect(svgUrl(wrap("<g id='a'/>"))).toMatch(/^url\("data:image\/svg\+xml,[\w%.!~*'()-]+"\)$/)
    const w = wear(PAPERS[0], false, () => dots)!
    expect([(w.style as Any)['--look-image'].includes('url("data:image/svg+xml,%3Csvg'), w.attrs['data-look-tile'], wear(pic(SVG).look, false, () => dots)!.attrs['data-look-tile']]).toEqual([true, true, undefined])
  })
  it('점을 아직 모르거나 못 풀면 그림 없이, 배경색에 맞춘 글자색으로', () => {
    for (const dotsOf of [undefined, () => null]) {
      const w = JSON.stringify(wear({ background: '#ffffff', ...pic(SVG).look, text: '#ffffff' }, false, dotsOf))
      expect([w.includes('url('), w.includes('"--look-text":"#ffffff"')]).toEqual([false, false])
    }
    expect(wear({ background: '#ffffff', image: { file: 'a.jpg' } }, false, () => dots)!.style).not.toHaveProperty('--look-image')
  })
  it('어떤 그림이든 글자색을 고르지 않으면 가장 나쁜 점에서도 읽힌다. 이어 까는 결에는 어두운 막을 더하지 않는다', () => {
    for (const image of [pic(SVG).look.image, pic(SVG, { fit: 'tile' }).look.image]) for (const list of [dots, [[0, 0, 0, 1], [255, 255, 255, 1]], [[119, 119, 119, 1]]] as Dots[]) for (const dark of [false, true]) {
      const p = paintLook({ background: '#fafafa', image }, dark, list)
      expect([dark, Math.min(p.reads.text, p.reads.title) >= READS]).toEqual([dark, true])
    }
    const dimmed = paintLook({ image: { svg: SVG } }, true, [[243, 217, 196, 1], [226, 112, 58, 1]])
    expect([dimmed.side, contrast(rgbOf(dimmed.text), [0, 0, 0]) > 10]).toEqual(['dark', true]) // 덮은 뒤의 글자와 단추가 같은 쪽을 따른다
    const veil = (fit: string) => /rgb\([\d ]+ \/ ([\d.]+)\)/.exec(paintLook({ background: '#fafafa', image: { svg: SVG, fit } } as CardLook, true, [[0, 0, 0, 0]]).image!)?.[1]
    expect([veil('tile'), veil('cover')]).toEqual([undefined, '0.35'])
  })
  it('점을 셀 때 비슷한 색을 묶어도 가장 밝은 것과 가장 어두운 것은 남는다', () => {
    const data = Array.from({ length: 5000 }, (_, i) => [i % 256, (i * 7) % 256, (i * 13) % 256, 255]).flat()
    const got = dotsIn([...data, 0, 0, 0, 255, 255, 255, 255, 255])
    expect(dotsIn([0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 5]).map((d) => Math.round(d[3] * 255))).toEqual([9, 0]) // 비치는 정도의 끝도
    expect([got.length <= 1024, got.some((d) => d.join() === '0,0,0,1'), got.some((d) => d.join() === '255,255,255,1')]).toEqual([true, true, true])
  })
  it('그라디언트의 사이 색도 센다: 양끝에서만 읽히는 글자색은 받지 않는다', () => {
    const p = paintLook({ image: { gradient: { stops: ['#000000', '#ffffff'] } }, veil: 0, text: '#757575' }, false)
    expect(p.reads.text).toBeLessThan(1.2)
    expect(contrast(rgbOf('#757575'), rgbOf('#000000'))).toBeGreaterThan(4.5)
  })
  it('갈무리 보기에는 SVG가 없다', () => {
    const covered = coverMine({ id: 'a', title: 'a', weight: 'normal', empty: '', source: { kind: 'heading' }, mine: true, look: { background: '#112233', ...pic(SVG).look, dark: { image: { svg: SVG } } } } as Any)
    expect([JSON.stringify(covered).includes('svg'), layersOf(covered.look!).some((l) => l.image), covered.look!.background]).toEqual([false, false, '#112233'])
  })
  it('면의 배경은 칸마다 따로 적는다 — 막과 그림이 함께일 때 한 줄로 적으면 통째로 버려진다', () => {
    const css = readFileSync(new URL('../src/widgets/persona-home/ui/card-look.css', import.meta.url), 'utf8')
    expect([css.includes('background-image: var(--look-image, none)'), /background: [^;]*--look-image/.test(css)]).toEqual([true, false])
  })
})
