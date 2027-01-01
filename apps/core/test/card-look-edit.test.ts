// 꾸밈 창의 저장의 막 · 셈 · SVG 다듬기 (이슈 #264 단위 4, docs/security/security-card-style.md CS6 · CS10 · CS12).
// 저장은 진짜 길을 임시 폴더에 붙여 부른다. 그림은 지어낸 것이다. 창의 모양 · 글쇠 · 진짜 그리기는 브라우저로 따로 본다
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { afterAll, describe, expect, it } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountFreePages } from '../../core-api/src/free-pages'
import { freePageStoreOf } from '../../core-api/src/free-page-store'
import { cardImages } from '../../core-api/src/home/card-images'
import { mountHome } from '../../core-api/src/home/route'
import { mountPages } from '../../core-api/src/pages'
import { originsOf, SITES } from '../../core-api/src/site'
import { cleanDress, type CardLook } from '../../../schemas/card-look'
import { packDots, paintLook, READS } from '../../../schemas/card-look-paint'
import type { HomeCard } from '../../../schemas/home-cards'
import { LOOK_SET_KEYS, LOOK_SETS } from '../src/widgets/persona-home/model/looks'
import { cssLines, heldSvg, pictureKey, printed, printsFrom, shownFor, svgWhy, toneOf, undress, unseenIn, withImage, withKind, withPart, withSvg, withTone, type Styling } from '../src/widgets/persona-home/model/styling'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
;(globalThis as Any).DOMParser = new JSDOM('').window.DOMParser
const { readSvg } = await import('../src/widgets/persona-home/model/tidy-svg')

const TMP = mkdtempSync(join(realpathSync(tmpdir()), 'card-look-edit-'))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
let made = 0
const room = () => {
  const dir = join(TMP, String(made++))
  mkdirSync(dir, { mode: 0o700 })
  return dir
}
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')
const chunk = (type: string, body: Buffer) => {
  const out = Buffer.alloc(12 + body.length)
  out.writeUInt32BE(body.length, 0)
  out.write(type, 4, 'latin1')
  body.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length)
  return out
}
const png = (red: number) => {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(8, 0)
  head.writeUInt32BE(8, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.alloc(25 * 8, red))), chunk('IEND', Buffer.alloc(0))])
}
const [GOOD, OTHER] = [png(200), png(20)]
const wrap = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20">${inside}</svg>`
const [SVG, SVG2] = [wrap('<circle r="4"/>'), wrap('<circle r="5"/>')]
const DOTS = packDots([[10, 20, 30, 1]])

const ORIGINS = originsOf(SITES.team)
const PAGE = 'b-aaaaaaaa'
const card = (over: object = {}) => ({ id: 'one', title: '봄 화단', source: { kind: 'heading' }, ...over })
function desk(where: string) {
  const [dir, pics] = [room(), room()]
  const free = where === '자유 페이지'
  const at = free ? join(dir, PAGE) : dir
  const logs: string[] = []
  const app = new Hono().basePath('/api')
  const images = cardImages(() => pics)
  if (free) {
    mkdirSync(at, { mode: 0o700 })
    writeFileSync(join(dir, `${PAGE}.json`), JSON.stringify({ id: PAGE, owner: 'ceo', label: '지어낸 페이지', order: 0 }))
    mountFreePages(app as never, { dirOf: () => dir, own: false, store: freePageStoreOf(() => dir, () => true, false, () => true), livePersona: () => true, readLinks: async () => [], readKeywords: async () => [], images })
  } else {
    mountPages(app as never, () => dir, undefined, undefined, undefined, images)
    mountHome(app as never, { placeOf: () => ({ dir, own: false }), origins: ORIGINS, readLinks: async () => [], images, log: (l: string) => logs.push(l) } as Any)
  }
  const [file, copy] = [join(at, 'ceo.json'), join(at, '.confirmed', 'ceo.json')]
  writeFileSync(file, JSON.stringify({ persona: 'ceo', cards: [card()] }))
  writeFileSync(join(pics, 'a.png'), GOOD)
  const post = async (action: string, body: object = {}) => {
    const r = await app.request(free ? `/api/free-pages/${PAGE}/cards/${action}` : `/api/home/ceo/${action}`, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: [...ORIGINS][0], 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { status: r.status, body: (await r.json()) as Any }
  }
  const seen = async () => (await post('read')).body.seen
  return {
    pic: (b: Buffer) => writeFileSync(join(pics, 'a.png'), b),
    lose: () => rmSync(join(pics, 'a.png')),
    write: (over: object) => writeFileSync(file, JSON.stringify({ persona: 'ceo', cards: [card(over)] })),
    accept: async () => post('seen', { seen: await seen(), id: 'one' }),
    rawWrite: (v: object) => writeFileSync(file, JSON.stringify({ persona: 'ceo', ...v })),
    other: (name: string, b: Buffer) => writeFileSync(join(pics, name), b),
    act: async (action: string, body: object = {}) => post(action, { seen: await seen(), ...body }),
    ops: async (...ops: object[]) => post('save', { seen: await seen(), ops }),
    logs,
    save: async (over: object, shown?: unknown, op = 'card-save', id = 'one') => post('save', { seen: await seen(), ops: [{ op, card: { ...card(over), id }, ...(shown !== undefined && { shown }) }] }),
    text: () => readFileSync(file, 'utf8'),
    row: (id = 'one') => (existsSync(copy) ? (JSON.parse(readFileSync(copy, 'utf8')).cards[id] as Any) : undefined),
    show: async (id = 'one') => {
      const a = (await (await app.request(free ? `/api/free-pages/${PAGE}?owner=ceo` : '/api/pages?persona=ceo')).json()) as Any
      return (free ? a.home : a.homes[0]).sections.find((s: HomeCard) => s.id === id) as HomeCard
    },
  }
}
const svg = (text: string, more: object = {}) => ({ look: { image: { svg: text, ...more } } })
const file = (more: object = {}) => ({ look: { image: { file: 'a.png', ...more } } })

describe.each(['홈', '자유 페이지'])('%s: 저장의 막 — 창이 그려 보인 그림만 확인된 것이 된다 (CS10 · CS12)', (where) => {
  const ready = async () => {
    const t = desk(where)
    await t.accept()
    return t
  }
  const refused = async (t: Awaited<ReturnType<typeof ready>>, over: object, shown?: unknown) => {
    const was = [t.text(), JSON.stringify(t.row())]
    const r = await t.save(over, shown)
    expect([r.status, r.body.detail.includes('창에서 본 그림이 아니다'), t.text(), JSON.stringify(t.row())]).toEqual([409, true, ...was])
    expect(r.body.detail).not.toContain('a.png')
  }
  it('그려 보인 SVG와 파일은 저장하면 바로 보이고 기다리지 않는다. 지문과 센 색이 사본에 남고, 창의 말은 카드 파일에 적히지 않는다', async () => {
    const t = await ready()
    expect((await t.save(svg(SVG), [{ svg: sha(SVG) }])).status).toBe(200)
    expect([(await t.show()).look, (await t.show()).check]).toEqual([svg(SVG).look, undefined])
    expect((await t.save(file({ fit: 'tile' }), [{ print: sha(GOOD), fit: 'tile', dots: DOTS }])).status).toBe(200)
    expect([(await t.show()).look, (await t.show()).check, t.row().files]).toEqual([{ image: { print: sha(GOOD), fit: 'tile', dots: DOTS } }, undefined, [{ file: 'a.png', fit: 'tile', print: sha(GOOD), dots: DOTS }]])
    expect(t.text()).not.toMatch(/shown|print/)
  })
  it('새로 더하는 카드도 같다', async () => {
    const t = await ready()
    expect((await t.save(file(), undefined, 'card-add', 'two')).status).toBe(409)
    expect((await t.save(file(), [{ print: sha(GOOD), dots: DOTS }], 'card-add', 'two')).status).toBe(200)
    expect([(await t.show('two')).look, t.row('two').files[0].print]).toEqual([{ image: { print: sha(GOOD), dots: DOTS } }, sha(GOOD)])
  })
  it('안 보인 것: 말이 없거나 · 비었거나 · 다른 그림의 지문이거나 · 까는 법이 다르면 아무것도 쓰지 않는다', async () => {
    const t = await ready()
    for (const shown of [undefined, [], [{ svg: sha(SVG2) }], [{ svg: sha(SVG), fit: 'tile' }], [{ print: sha(SVG) }]]) await refused(t, svg(SVG), shown)
    for (const shown of [undefined, [], [{ print: sha(OTHER) }], [{ print: sha(GOOD), fit: 'tile' }], [{ svg: sha(GOOD) }]]) await refused(t, file(), shown)
  })
  it('지문이 다른 것: 본 뒤에 파일이 바뀌거나 없어지면 거절하고, 다시 보면 된다', async () => {
    const t = await ready()
    t.pic(OTHER)
    await refused(t, file(), [{ print: sha(GOOD), dots: DOTS }])
    t.lose()
    await refused(t, file(), [{ print: sha(GOOD), dots: DOTS }])
    t.pic(OTHER)
    expect([(await t.save(file(), [{ print: sha(OTHER) }])).status, t.row().files[0].print]).toEqual([200, sha(OTHER)])
  })
  it('dark에만 있는 것: 그것의 지문이 없으면 거절하고, 둘 다 있어야 된다', async () => {
    const t = await ready()
    const night = (image: object) => ({ look: { background: '#ffffff', dark: { image } } })
    await refused(t, night({ svg: SVG }))
    await refused(t, night({ file: 'a.png' }), [{ svg: sha(SVG) }])
    expect((await t.save(night({ svg: SVG }), [{ svg: sha(SVG) }])).status).toBe(200)
    const both = { look: { image: { file: 'a.png' }, dark: { image: { svg: SVG2 } } } }
    await refused(t, both, [{ print: sha(GOOD) }])
    await refused(t, both, [{ svg: sha(SVG2) }])
    expect([(await t.save(both, [{ print: sha(GOOD) }, { svg: sha(SVG2) }])).status, (await t.show()).check]).toEqual([200, undefined])
  })
  it('css는 그림을 보였어도 거절한다. 기다리는 카드도 먼저 받아들이거나 되돌린다', async () => {
    const t = await ready()
    const r = await t.save({ ...svg(SVG), css: { 'border-radius': '4px' } }, [{ svg: sha(SVG) }])
    expect([r.status, r.body.detail.includes('손으로 적은 스타일(css)은')]).toEqual([409, true])
    t.write(svg(SVG))
    const w = await t.save(svg(SVG), [{ svg: sha(SVG) }])
    expect([w.status, w.body.detail.includes('확인을 기다리는 카드')]).toEqual([409, true])
  })
  it('꼴이 틀린 말은 400, 틀린 색은 버리고 지문만 적는다. 다른 동작에는 실을 수 없다', async () => {
    const t = await ready()
    for (const shown of ['x', {}, [1], [{}], [{ svg: SVG }], [{ print: 'a.png' }], [{ svg: sha(SVG), print: sha(GOOD) }], [{ svg: sha(SVG), fit: 'x' }], [{ svg: sha(SVG) }, { svg: sha(SVG) }, { svg: sha(SVG) }]]) expect([shown, (await t.save(svg(SVG), shown)).status]).toEqual([shown, 400])
    expect([(await t.save(file(), [{ print: sha(GOOD), dots: 'url(x)' }])).status, t.row().files]).toEqual([200, [{ file: 'a.png', print: sha(GOOD) }]])
  })
})

const put = (over: object, shown?: unknown, op = 'card-save', id = 'one') => ({ op, card: { ...card(over), id }, ...(shown !== undefined && { shown }) })
describe.each(['홈', '자유 페이지'])('%s: 한 요청에 동작이 여럿이거나 파일이 그사이 바뀔 때 (docs/security/security-card-style.md 14-2절)', (where) => {
  const ready = async () => {
    const t = desk(where)
    await t.accept()
    return t
  }
  const [OK, EVIL, SEEN] = [svg(SVG), svg(SVG2), [{ svg: sha(SVG) }]]
  it.each<[string, number, object[]]>([
    ['본 것 다음에 안 본 것', 409, [put(OK, SEEN), put(EVIL)]],
    ['안 본 것 다음에 본 것', 409, [put(EVIL), put(OK, SEEN)]],
    ['앞 동작에 실은 지문은 뒤 동작에 듣지 않는다', 409, [put({}, [{ svg: sha(SVG2) }]), put(EVIL)]],
    ['다른 카드에 실은 지문도', 409, [put(OK, [{ svg: sha(SVG) }, { svg: sha(SVG2) }]), put(EVIL, undefined, 'card-add', 'two')]],
    ['파일의 지문도', 409, [put({}, [{ print: sha(GOOD) }]), put(file())]],
    ['저장하고 지운 뒤 같은 id로 더하기', 409, [put(OK, SEEN), { op: 'card-remove', id: 'one' }, put(EVIL, undefined, 'card-add')]],
    ['옮기기에는 실을 수 없다', 400, [{ op: 'layout', boxes: {}, shown: SEEN }]],
  ])('%s: 아무것도 쓰지 않는다', async (_name, status, ops) => {
    const t = await ready()
    const was = [t.text(), JSON.stringify(t.row()), t.row('two')]
    expect([(await t.ops(...ops)).status, t.text(), JSON.stringify(t.row()), t.row('two')]).toEqual([status, ...was])
  })
  it('둘 다 제 그림을 보였으면 둘 다 저장된다', async () => {
    const t = await ready()
    expect((await t.ops(put(OK, SEEN), put(EVIL, [{ svg: sha(SVG2) }], 'card-add', 'two'))).status).toBe(200)
    expect([(await t.show()).look, (await t.show('two')).look]).toEqual([OK.look, EVIL.look])
  })
  it('파일에 같은 id가 둘이고 뒤의 것에 안 본 그림: 앞의 것을 고치거나 지워도 뒤의 것은 확인되지 않는다', async () => {
    for (const ops of [[put(OK, SEEN)], [put(OK, SEEN), { op: 'card-remove', id: 'one' }], [{ op: 'card-remove', id: 'one' }]]) {
      const t = await ready()
      t.rawWrite({ cards: [card(), card(EVIL)] })
      await t.ops(...ops)
      expect([ops.length, JSON.stringify(t.row() ?? {}).includes('r=\\"5')]).toEqual([ops.length, false])
      expect((await t.show())?.look).not.toEqual(EVIL.look)
    }
  })
  it('감춘 카드의 다시 놓기는 감춤만 푼다. 저장과 함께 담으면 거절한다', async () => {
    const [t, u] = [await ready(), await ready()]
    for (const x of [t, u]) x.rawWrite({ cards: [card(EVIL)], hidden: ['one'] })
    expect([(await t.ops({ op: 'show', id: 'one' })).status, t.row().card.look, (await t.show()).look, (await t.show()).check!.state]).toEqual([200, undefined, undefined, 'waiting'])
    expect((await u.ops({ op: 'show', id: 'one' }, put({ ...EVIL, title: '여름 화단' }))).status).toBe(409)
  })
  it('저장한 뒤 바뀐 파일: 앞 모습으로 · 직전 저장 되돌리기 · 다시 저장 · 같은 id로 더하기 어느 것도 새 지문을 올리지 않는다', async () => {
    const swapped = async () => {
      const t = await ready()
      expect((await t.ops(put(file(), [{ print: sha(GOOD) }]))).status).toBe(200)
      t.pic(OTHER)
      expect([(await t.show()).look, (await t.show()).check!.state]).toEqual([{}, 'waiting'])
      return t
    }
    const clean = (t: Awaited<ReturnType<typeof swapped>>) => expect(JSON.stringify(t.row() ?? {})).not.toContain(sha(OTHER))
    const back = await swapped()
    expect((await back.act('revert', { id: 'one' })).status).toBe(200)
    clean(back)
    const undone = await swapped()
    expect((await undone.act('undo')).status).toBe(200)
    clean(undone)
    const again = await swapped()
    expect((await again.ops(put(file(), [{ print: sha(OTHER) }]))).status).toBe(409)
    clean(again)
    const gone = await swapped()
    gone.rawWrite({ cards: [] })
    await gone.ops(put(file(), undefined, 'card-add'))
    clean(gone)
    expect((await gone.show())?.look ?? {}).toEqual({})
  })
  it('이름으로 떠보기: 있는 파일 · 없는 파일 · 그림이 아닌 파일의 답이 같고, 기록에 이름과 지문이 없다', async () => {
    const t = await ready()
    t.other('bad.png', Buffer.from('그림이 아니다'))
    const told = []
    for (const name of ['a.png', 'none.png', 'bad.png']) {
      const r = await t.ops(put({ look: { image: { file: name } } }, [{ print: sha('짐작') }]))
      told.push(JSON.stringify([r.status, r.body]))
    }
    expect([new Set(told).size, told[0].startsWith('[409')]).toEqual([1, true])
    expect(t.logs.join()).not.toMatch(/png|[0-9a-f]{64}/)
  })
  it('다듬지 않은 글: 서버가 다시 적은 글의 지문만 맞다. 스크립트가 든 글은 어디에도 남지 않는다', async () => {
    const t = await ready()
    const messy = SVG.replace('<circle', ' <circle').replace('r="4"', "r = '4'")
    expect([(await t.ops(put(svg(messy), [{ svg: sha(messy) }]))).status, (await t.ops(put(svg(messy), SEEN))).status, t.row().card.look.image.svg]).toEqual([409, 200, SVG])
    for (const bad of [SVG.replace('<circle', '<script>1</script><circle'), SVG.replace('r="4"', 'r="4" onload="x"')]) {
      await t.ops(put(svg(bad), [{ svg: sha(bad) }]))
      expect(JSON.stringify([t.row().card, (await t.show()).look])).not.toMatch(/script|onload/)
    }
  })
  it('꾸밈에 틀린 값이 든 카드도 이름은 바꿔 저장된다. 틀린 값은 파일에 그대로 남는다', async () => {
    const t = desk(where)
    const odd = { look: { background: '#112233', opacity: 900, later: 1 } }
    t.write(odd)
    await t.accept()
    expect([(await t.ops(put({ title: '여름 화단', ...odd }))).status, JSON.parse(t.text()).cards[0]]).toEqual([200, card({ title: '여름 화단', ...odd })])
  })
})

describe('준비된 꾸밈', () => {
  it('네 벌의 색 셋은 그대로 받는 꼴이고, 그림 없이도 밝은 · 어두운 화면에서 대비 4.5 이상', () => {
    expect(LOOK_SET_KEYS.map((k) => LOOK_SETS[k].tones.length)).toEqual([3, 3, 3, 3])
    for (const k of LOOK_SET_KEYS)
      for (const { name, look } of LOOK_SETS[k].tones) {
        expect([name, cleanDress({ look })]).toEqual([name, { dress: { look }, problems: [] }])
        for (const dark of [false, true]) expect([k, name, dark, Math.min(...Object.values(paintLook(look, dark).reads)) >= READS]).toEqual([k, name, dark, true])
      }
  })
  it('처음 값은 자동 조절, 색종이만 유지. 같은 벌의 다른 색은 고른 반응을 지니고, 다른 벌은 그 벌의 처음 값', () => {
    const raw = card() as Any
    expect(LOOK_SET_KEYS.map((k) => (withTone(raw, k, 0, undefined).look as CardLook).dark)).toEqual([undefined, undefined, undefined, 'same'])
    const kept = withPart(withTone(raw, 'tint', 0, undefined), { dark: 'same' })
    expect([toneOf(kept.look as CardLook), (withTone(kept, 'tint', 2, 'tint').look as CardLook).dark, (withTone(kept, 'paper', 0, 'tint').look as CardLook).dark]).toEqual([{ set: 'tint', at: 0 }, 'same', undefined])
    const auto = withPart(withTone(raw, 'blocks', 0, undefined), { dark: undefined })
    expect((withTone(auto, 'blocks', 1, 'blocks').look as CardLook).dark).toBe(undefined)
  })
})

describe('창의 셈', () => {
  const raw = (over: object) => card(over) as Any
  it('모두 초기화는 꾸밈과 css를 함께 비우고 나머지는 그대로. 마지막 칸을 빼면 look도 없다', () => {
    expect(undress(raw({ ...svg(SVG), css: { color: 'red' }, note: '메모' }))).toEqual(raw({ note: '메모' }))
    expect([withPart(raw({ look: { background: '#112233' } }), { background: undefined }), withImage(raw({ look: { image: { svg: SVG }, veil: 30 } }), undefined)]).toEqual([raw({}), raw({})])
    expect([cssLines(raw({})), cssLines(raw({ css: { color: 'red', 'letter-spacing': '1px' } }))]).toEqual([0, 2])
  })
  it('보아야 할 그림: 고치기 전에도 있던 것과 이미 본 것은 빼고, 까는 법이 다르면 다른 그림이다', () => {
    const key = pictureKey({ svg: SVG })
    const now = raw({ look: { image: { svg: SVG }, dark: { image: { svg: SVG2 } } } })
    expect([unseenIn(now, undefined, {}).length, unseenIn(now, raw(svg(SVG)), {}).length, unseenIn(now, raw(svg(SVG, { fit: 'tile' })), {}).length, unseenIn(now, undefined, { [key]: { svg: sha(SVG) } })]).toEqual([2, 1, 2, [{ svg: SVG2 }]])
    expect([shownFor(now, { [key]: { svg: 'x' }, [pictureKey({ file: 'z.png' })]: { print: 'y' } }), shownFor(now, undefined)]).toEqual([[{ svg: 'x' }], []])
  })
  it('본 뒤에 이름은 같고 내용이 바뀐 파일은 다시 보아야 한다 — 고치기 전에도 있던 것이라도', () => {
    const now = raw(file())
    const seen = { [pictureKey({ file: 'a.png' })]: { print: sha(GOOD) } }
    expect([unseenIn(now, undefined, seen).length, unseenIn(now, undefined, seen, () => false).length, unseenIn(now, now, {}, () => false).length, unseenIn(now, now, {}, () => true).length]).toEqual([0, 1, 1, 0])
  })
  it('SVG를 고치다 잠깐 틀려도 까는 법과 막이 남는다. 이어 깔 수 없게 되면 까닭을 말한다', () => {
    const big = SVG.replace('<svg', '<svg version="1.1"')
    const start = raw({ look: { background: '#ffffff', veil: 40, image: { svg: SVG, fit: 'tile' } } })
    const broken = withSvg(start, {}, { svg: '<svg' })
    expect([broken.raw.look, broken.styling.fit, broken.styling.veil, svgWhy(broken.styling).length > 0]).toEqual([{ background: '#ffffff' }, 'tile', 40, true])
    const more = withSvg(broken.raw, broken.styling, { svg: '<sv' })
    expect(withSvg(more.raw, more.styling, { svg: big }).raw.look).toEqual({ ...start.look, image: { svg: SVG.replace('/></svg>', '></circle></svg>'), fit: 'tile' } })
    const tiny = withSvg(start, {}, { svg: SVG.replace('width="20"', 'width="4"') })
    expect([tiny.raw.look, svgWhy(tiny.styling)]).toEqual([{ background: '#ffffff' }, expect.stringContaining('이어 깔려면')])
    expect(withSvg(tiny.raw, tiny.styling, { fit: undefined }).raw.look).toEqual({ background: '#ffffff', veil: 40, image: { svg: SVG.replace('width="20"', 'width="4"') } })
  })
  it('갈래를 바꾸면 막을 빼고, 떠난 SVG의 코드와 까는 법은 돌아오면 그대로다', () => {
    const first = { gradient: { stops: ['#ffffff', '#eeeeee'] } }
    const start = raw({ look: { veil: 40, image: { svg: SVG, fit: 'tile' } } })
    for (const to of ['none', 'gradient', 'file'] as const) {
      const left = withKind(start, {}, to, first)
      expect([to, left.raw.look]).toEqual([to, to === 'gradient' ? { image: first } : undefined])
      expect([to, heldSvg(left.raw, left.styling).svg, withKind(left.raw, left.styling, 'svg', first).raw.look]).toEqual([to, SVG, { image: { svg: SVG, fit: 'tile' } }])
    }
  })
  it('파일의 이름은 아는 지문으로만 바뀐다. 모르는 것이 하나라도 있으면 그리지 않는다', () => {
    const dress = cleanDress(file()).dress
    const print = { print: sha(GOOD) }
    expect([printed(dress, printsFrom({})), printed(dress, printsFrom({ [pictureKey({ file: 'a.png' })]: print })), printed(dress, printsFrom({}, { raw: raw(file()), look: { image: print } })), printed(dress, printsFrom({}, { raw: raw(file({ fit: 'tile' })), look: { image: { ...print, fit: 'tile' } } }))]).toEqual([null, { look: { image: print } }, { look: { image: print } }, null])
  })
})

describe('SVG 다듬기 (CS6)', () => {
  const AGAIN = SVG.replace('/></svg>', '></circle></svg>') // 다듬은 글은 닫는 태그를 늘 적는다
  const within = (text: string) => {
    const from = performance.now()
    const got = readSvg(text)
    return ['why' in got, performance.now() - from < 1000]
  }
  it('닫지 않은 선언을 되풀이한 글에서 멈추지 않는다', () => {
    for (const text of ['<!DOCTYPE ' + '[]'.repeat(5_000), '<!DOCTYPE '.repeat(19_000), '<!DOCTYPE ['.repeat(17_000), '<?'.repeat(99_000), '<!DOCTYPE x>'.repeat(16_000), ' '.repeat(199_000), '<!DOCTYPE ' + '[]'.repeat(500_000), '<?'.repeat(500_000)]) expect([text.slice(0, 12), ...within(text)]).toEqual([text.slice(0, 12), true, true])
  }, 20_000)
  it('쪼개 적어 덜어 낸 뒤에 다시 이어지는 선언은 받지 않는다', () => {
    for (const text of [`<!DOC<?x?>TYPE svg>${SVG}`, `<!doc<?x?>type svg>${SVG}`, `<!DOC<?x?>TYPE svg [<!ENT<?x?>ITY a "b">]>${SVG}`]) expect([text, 'why' in readSvg(text)]).toEqual([text, true])
    for (const text of [`<!DOCTYPE svg>${SVG}`, `<?xml version="1.0"?><!DOCTYPE svg [<!ATTLIST g x CDATA "y">]>${SVG}`]) expect([text, 'svg' in readSvg(text)]).toEqual([text, true])
  })
  it('아주 깊이 겹친 글은 던지지 않고 까닭 한 줄로', () => {
    for (const n of [20, 500, 3000, 6000]) expect([n, readSvg(`<svg version="1">${'<g>'.repeat(n)}${'</g>'.repeat(n)}</svg>`)]).toEqual([n, { why: '겹치는 것은 12번까지' }])
  }, 60_000)
  it('선언은 안쪽 묶음까지 통째로 덜어 낸다', () => {
    expect(readSvg(`\uFEFF<?xml version="1.0"?>\n<!doctype svg [<!-- x -->]>\n${SVG}`)).toEqual({ svg: AGAIN, tidied: true })
  })
  it('숨긴 층은 보이지 않게 빼고, 그 안의 것을 밖에서 부르면 거절한다. 켜 둔 층은 그대로', () => {
    const of = (inside: string) => readSvg(`<svg ${NS} version="1.1" width="20" height="20">${inside}</svg>`) as Any
    for (const off of ['style="display:none"', 'display="none"', 'style="fill:red;display : none !important"']) expect([off, of(`<g ${off}><circle r="9"/></g><circle r="4"/>`).svg]).toEqual([off, AGAIN])
    expect(of('<g style="display:inline"><circle r="4"/></g>').svg).toBe(AGAIN.replace('<circle r="4"></circle>', '<g><circle r="4"></circle></g>'))
    expect('why' in of('<g style="display:none"><linearGradient id="a"><stop offset="0"/></linearGradient></g><circle r="4" fill="url(#a)"/>')).toBe(true)
    expect('why' in of('<g style="display:/**/none"><circle r="9"/></g>')).toBe(true)
  })
  const NS = 'xmlns="http://www.w3.org/2000/svg"'
  const svgOf = (t: string) => (readSvg(t) as Any).svg as string | undefined
  it('받는 꼴은 글 그대로. 편집기가 붙인 것과 설명은 덜고, style은 속성으로 옮긴다', () => {
    expect(readSvg(SVG)).toEqual({ svg: SVG, tidied: false })
    const got = readSvg(`<?xml version="1.0"?><!DOCTYPE svg PUBLIC "x" "y"><!-- 편집기 --><svg ${NS} xmlns:ink="http://ink.example/" version="1.1" id="layer" data-name="x" viewBox="0 0 9 9"><title>이름</title><metadata><a/></metadata><g ink:label="x" class="a"><path d="M0 0h9v9z" style="fill:#112233;stroke:none"/></g></svg>`) as Any
    expect(got.tidied).toBe(true)
    expect(got.svg).toMatch(/<path d="M0 0h9v9z" fill="#112233" stroke="none"/)
    expect(got.svg).not.toMatch(/ink|title|metadata|class|style|data-|이름|id=/)
    expect(svgOf('<svg viewBox="0 0 9 9"><circle r="4"/></svg>')).toContain(NS)
  })
  it('위험하거나 그림이 달라질 것은 덜지 않고 까닭과 함께 거절한다', () => {
    for (const inside of ['<script>1</script>', '<circle r="4" onclick="x()"/>', '<foreignObject/>', '<image href="https://x.example/a.png"/>', '<text>글</text>', '<style>circle{fill:red}</style>', '<animate attributeName="r"/>', '<circle r="4" style="filter:url(https://x.example/)"/>', '<circle r="4" fill="url(https://x.example/a)"/>', '<a href="https://x.example/"><circle r="4"/></a>']) {
      const got = readSvg(`<svg ${NS} version="1.1" width="20" height="20">${inside}</svg>`)
      expect([inside, 'why' in got && got.why.length > 0]).toEqual([inside, true])
    }
    for (const text of ['', '글', '<svg', '<html/>', `<!DOCTYPE svg [<!ENTITY a "b">]>${SVG}`, `<svg ${NS}>${'<circle r="4"/>'.repeat(20_000)}</svg>`]) expect('why' in readSvg(text)).toBe(true)
  })
})
