// 카드 배경의 그림 파일 (이슈 #264, docs/security/security-card-style.md CS12 · CS14 · CS15 · CS16 · CS18).
// 진짜 길을 임시 폴더에 붙여 부른다. 그림과 이름은 지어낸 것이고 사용자의 폴더에는 닿지 않는다
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountFreePages } from '../../core-api/src/free-pages'
import { freePageStoreOf } from '../../core-api/src/free-page-store'
import { cardImages, cardImagesDirOf, IMAGE_LIMITS, IMAGE_REASON, imageDoor, mountCardImages, myCardImagesDir } from '../../core-api/src/home/card-images'
import { mountHome } from '../../core-api/src/home/route'
import { writeConfirmed } from '../../core-api/src/home/store'
import { mountPages } from '../../core-api/src/pages'
import { originsOf, SITES } from '../../core-api/src/site'
import { parseConfirmed } from '../../../packages/db/src/home-confirm'
import { CONFIRMED_MAX } from '../../../packages/db/src/home-file'
import { cleanDress, type CardLook } from '../../../schemas/card-look'
import { ANY_DOTS, contrast, DOTS_MAX, packDots, paintLook, readDots, rgbOf, type Dots } from '../../../schemas/card-look-paint'
import type { HomeCard, HomeView } from '../../../schemas/home-cards'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] })
for (const k of ['Event', 'CustomEvent', 'EventTarget']) G[k] = dom.window[k]
G.IS_REACT_ACT_ENVIRONMENT = true
const { act, createElement: h } = await import('react')
const { createRoot } = await import('react-dom/client')
const { renderToStaticMarkup } = await import('react-dom/server')
const { createPhotos, photos } = await import('../src/widgets/persona-home/model/photos')
const { LookFace } = await import('../src/widgets/persona-home/ui/LookFace')
const { CheckDialog } = await import('../src/widgets/persona-home/ui/CheckDialog')
const { wear } = await import('../src/widgets/persona-home/model/look')
const { dotsIn } = await import('../src/widgets/persona-home/model/picture')
const { coverMine } = await import('../src/widgets/persona-home/model/mine')

const TMP = mkdtempSync(join(realpathSync(tmpdir()), 'card-look-file-'))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
let made = 0
const room = () => {
  const dir = join(TMP, String(made++))
  mkdirSync(dir, { mode: 0o700 })
  return dir
}

// ── 지어낸 그림 ──
const chunk = (type: string, body: Buffer) => {
  const out = Buffer.alloc(12 + body.length)
  out.writeUInt32BE(body.length, 0)
  out.write(type, 4, 'latin1')
  body.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length)
  return out
}
function png(w: number, h: number, red = 200, extra: Buffer[] = []): Buffer {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0)
  head.writeUInt32BE(h, 4)
  head.set([8, 2, 0, 0, 0], 8)
  const all = Buffer.alloc((1 + w * 3) * Math.min(h, 50), red)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), ...extra, chunk('IDAT', deflateSync(all)), chunk('IEND', Buffer.alloc(0))])
}
const jpeg = (w: number, hh: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, hh >> 8, hh & 255, w >> 8, w & 255]), Buffer.alloc(10), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9])])
function webp(w: number, hh: number, { flag = 0, extra = '' } = {}): Buffer {
  const b = Buffer.alloc(40)
  b.write('RIFF', 0)
  b.write('WEBPVP8X', 8)
  b.writeUInt32LE(10, 16)
  b[20] = flag
  b.writeUIntLE(w - 1, 24, 3)
  b.writeUIntLE(hh - 1, 27, 3)
  if (extra) b.write(extra, 30)
  b.writeUInt32LE(32, 4)
  return b
}
const GOOD = png(8, 6)
const OTHER = png(8, 6, 90)
const printOf = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const SECRET = '지어낸비밀이름'

describe('폴더 (CS14 · CS15)', () => {
  const lookOne = async (dir: string | null, name: string) => (await cardImages(() => dir).look([name]))(name)
  it('거절할 이름: 폴더에 진짜로 있는 것이 아니면 모두 없는 이름이다', async () => {
    const dir = room()
    writeFileSync(join(TMP, 'x.jpg'), GOOD)
    mkdirSync(join(dir, 'a'))
    writeFileSync(join(dir, 'a', 'b.jpg'), GOOD)
    writeFileSync(join(dir, 'a.jpg'), GOOD)
    writeFileSync(join(dir, '.b.jpg'), GOOD)
    for (const name of ['../x.jpg', 'a/b.jpg', 'a%2fb.jpg', 'a\\b.jpg', join(dir, 'a.jpg'), '.b.jpg', './a.jpg', 'A.JPG', 'a.jpg:숨은것', 'CON', 'CON.jpg', 'a.jpg\0', '', '.', '..', 'a.jpg/', '없는것.jpg']) expect([name, await lookOne(dir, name)]).toEqual([name, null])
    expect(await lookOne(dir, 'a.jpg')).toBe(printOf(GOOD))
    expect(cleanDress({ look: { image: { print: 'a'.repeat(64) } } }).dress).toEqual({}) // 카드 파일에는 지문을 적을 수 없다
  })
  it('거절할 파일: 링크 · 폴더 · SVG · 큰 것 · 움직이는 것 · 다른 형식', async () => {
    const dir = room()
    const bad: Record<string, Buffer> = {
      'svg.jpg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
      'wide.png': png(10_000, 4), 'tall.png': png(4, 4097), 'moving.png': png(8, 6, 200, [chunk('acTL', Buffer.alloc(8))]),
      'moving.webp': webp(8, 6, { flag: 2 }), 'moving2.webp': webp(8, 6, { extra: 'ANIM' }), 'gif.jpg': Buffer.concat([Buffer.from('GIF89a'), Buffer.from([8, 0, 6, 0]), Buffer.alloc(40)]),
      'heavy.png': Buffer.concat([GOOD, Buffer.alloc(IMAGE_LIMITS.bytes)]), 'empty.jpg': Buffer.alloc(0), 'cut.png': GOOD.subarray(0, 14), 'text.gif': GOOD,
    }
    for (const [n, b] of Object.entries(bad)) writeFileSync(join(dir, n), b)
    writeFileSync(join(TMP, 'out.png'), GOOD)
    symlinkSync(join(TMP, 'out.png'), join(dir, 'link.png'))
    mkdirSync(join(dir, 'folder.png'))
    for (const n of [...Object.keys(bad), 'link.png', 'folder.png']) expect([n, await lookOne(dir, n)]).toEqual([n, null])
    expect(await cardImages(() => dir).list()).toEqual({ images: [], more: 0 })
    for (const [n, b, w] of [['p.png', png(4096, 6), 4096], ['j.jpg', jpeg(40, 30), 40], ['w.webp', webp(40, 30), 40], ['png-inside.jpg', GOOD, 8]] as const) {
      writeFileSync(join(dir, n), b)
      expect((await cardImages(() => dir).list()).images.find((i) => i.name === n)).toEqual({ name: n, size: b.length, w, h: expect.any(Number), print: printOf(b) })
    }
    expect((await cardImages(() => dir).send(printOf(GOOD)))!.type).toBe('image/png') // 확장자가 아니라 내용의 형식
  })
  it('폴더가 링크거나 없으면 닫힌다. 읽다가 만들지 않는다. 풀어 쓴 한글 이름은 같은 이름이다', async () => {
    const dir = room()
    writeFileSync(join(dir, '봄.png'.normalize('NFD')), GOOD)
    expect(await lookOne(dir, '봄.png')).toBe(printOf(GOOD))
    const link = join(TMP, `link-${made++}`)
    symlinkSync(dir, link)
    const none = join(TMP, 'none')
    for (const d of [link, none, null, join(dir, '봄.png')]) expect([await lookOne(d, '봄.png'), await cardImages(() => d).list(), await cardImages(() => d).send(printOf(GOOD))]).toEqual([null, { images: [], more: 0 }, null])
    expect(existsSync(none)).toBe(false)
  })
  it('목록은 200개까지. 그 뒤의 것도 카드에 적은 이름은 찾는다', async () => {
    const dir = room()
    for (let i = 0; i < 203; i++) writeFileSync(join(dir, `p${1000 + i}.png`), GOOD)
    const { images, more } = await cardImages(() => dir).list()
    expect([images.length, more, await lookOne(dir, 'p1202.png')]).toEqual([200, 3, printOf(GOOD)])
  })
  it('모르는 지문은 500개까지만 찾는다. 그 뒤의 것도 카드에 적혀 있으면 준다', async () => {
    const dir = room()
    for (let i = 0; i < 500; i++) writeFileSync(join(dir, `p${1000 + i}.png`), 'x')
    const last = png(8, 6, 33)
    writeFileSync(join(dir, 'z.png'), last)
    const images = cardImages(() => dir)
    expect(await images.send(printOf(last))).toBe(null)
    await images.look(['z.png'])
    expect((await images.send(printOf(last)))!.bytes.equals(last)).toBe(true)
  })
  it('같은 크기 · 같은 고친 때로 갈아 끼워도 안다. 견준 뒤 바꾸면 주지 않는다', async () => {
    const dir = room()
    const at = join(dir, 'a.png')
    writeFileSync(at, GOOD)
    const time = new Date(1_700_000_000_000)
    utimesSync(at, time, time)
    const images = cardImages(() => dir)
    expect([(await images.look(['a.png']))('a.png'), (await images.send(printOf(GOOD)))!.bytes.equals(GOOD)]).toEqual([printOf(GOOD), true])
    const swap = Buffer.from(GOOD)
    swap[swap.length - 1] ^= 1
    writeFileSync(at, swap)
    utimesSync(at, time, time)
    expect([await images.send(printOf(GOOD)), (await images.look(['a.png']))('a.png')]).toEqual([null, printOf(swap)])
  })
  it('자리: 기본은 홈 폴더 아래, 개발 사이트는 변수를 줄 때만, 상대 경로는 던진다. 이름이 없으면 폴더를 묻지도 않는다', async () => {
    const home = room()
    expect([cardImagesDirOf(undefined, home).startsWith(home), cardImagesDirOf(undefined, home).endsWith('/card-images')]).toEqual([true, true])
    for (const raw of ['', 'x/y', '~/x']) expect(() => cardImagesDirOf(raw, home)).toThrow('절대 경로')
    const dir = room()
    expect([myCardImagesDir(SITES.team, undefined, home), myCardImagesDir(SITES.team, dir, home), myCardImagesDir(SITES.team, join(homedir(), '.gliam', 'card-images')), myCardImagesDir(SITES.team, join(process.cwd(), 'x'))]).toEqual([null, dir, null, null])
    const asked = vi.fn(() => dir)
    expect((await cardImages(asked).look([]))('a.png')).toBe(null)
    expect(asked).not.toHaveBeenCalled()
  })
})

describe('길 (CS15)', () => {
  const app = (dir: string | null) => {
    const a = new Hono().basePath('/api')
    mountCardImages(a as never, cardImages(() => dir))
    return a
  }
  it('지문으로만 준다. 답의 머리. 없는 그림의 까닭에 이름도 경로도 없다', async () => {
    const dir = room()
    writeFileSync(join(dir, `${SECRET}.png`), GOOD)
    const [good, list] = [await app(dir).request(`/api/card-images/${printOf(GOOD)}`), await app(dir).request('/api/card-images')]
    for (const r of [good, list]) expect([r.status, r.headers.get('cache-control'), r.headers.get('x-content-type-options'), r.headers.get('cross-origin-resource-policy')]).toEqual([200, 'no-store', 'nosniff', 'same-origin'])
    expect([good.headers.get('content-type'), Buffer.from(await good.arrayBuffer()).equals(GOOD), ((await list.json()) as Any).images[0].name]).toEqual(['image/png', true, `${SECRET}.png`])
    for (const what of [`${SECRET}.png`, encodeURIComponent(`${SECRET}.png`), '0'.repeat(64), '..%2fx.jpg', printOf(GOOD).toUpperCase()]) {
      const r = await app(dir).request(`/api/card-images/${what}`)
      const text = await r.text()
      expect([what, r.status, text.includes(SECRET), text.includes(dir), text.includes(what)]).toEqual([what, 404, false, false, false])
    }
    expect([await (await app(null).request('/api/card-images')).json(), (await app(null).request(`/api/card-images/${printOf(GOOD)}`)).status]).toEqual([{ images: [], more: 0 }, 404])
  })
  it('문: 같은 화면에서 연 것만. 꼴이 다른 길은 이 문이 아니다', () => {
    expect([imageDoor.kind, imageDoor.team]).toEqual(['opened', 'always'])
    for (const site of ['same-site', 'cross-site', 'none', undefined, '']) expect([site, imageDoor.deny!({ secFetchSite: site } as Any)]).toEqual([site, IMAGE_REASON])
    expect(imageDoor.deny!({ secFetchSite: 'same-origin' } as Any)).toBe(null)
    const p = '0'.repeat(64)
    expect([['GET', '/api/card-images'], ['GET', `/api/card-images/${p}`], ['POST', `/api/card-images/${p}`], ['GET', '/api/card-images/a.jpg'], ['GET', `/api/card-images/${p}/x`]].map(([m, at]) => imageDoor.shape!(m, at))).toEqual([true, true, false, false, false])
  })
})

// ── 홈에서 ──
const ORIGINS = originsOf(SITES.team)
const HEAD = { 'sec-fetch-site': 'same-origin', origin: [...ORIGINS][0], 'content-type': 'application/json' }
const PAGE = 'b-aaaaaaaa'
const DOTS = packDots([[10, 20, 30, 1], [40, 50, 60, 1]])
type Where = '홈' | '자유 페이지'
function desk(where: Where = '홈') {
  const [dir, pics] = [room(), room()]
  const free = where === '자유 페이지'
  const at = free ? join(dir, PAGE) : dir
  if (free) {
    mkdirSync(at, { mode: 0o700 })
    writeFileSync(join(dir, `${PAGE}.json`), JSON.stringify({ id: PAGE, owner: 'ceo', label: '지어낸 페이지', order: 0 }))
  }
  const app = new Hono().basePath('/api')
  const images = cardImages(() => pics)
  if (free) mountFreePages(app as never, { dirOf: () => dir, own: false, store: freePageStoreOf(() => dir, () => true, false, () => true), livePersona: () => true, readLinks: async () => [], readKeywords: async () => [], images })
  else {
    mountPages(app as never, () => dir, undefined, undefined, undefined, images)
    mountHome(app as never, { placeOf: () => ({ dir, own: false }), origins: ORIGINS, readLinks: async () => [], images, log: () => {} } as Any)
  }
  const [file, copy] = [join(at, 'ceo.json'), join(at, '.confirmed', 'ceo.json')]
  const post = async (action: string, body: object = {}) => {
    const r = await app.request(free ? `/api/free-pages/${PAGE}/cards/${action}` : `/api/home/ceo/${action}`, { method: 'POST', headers: HEAD, body: JSON.stringify(body) })
    return { status: r.status, body: (await r.json()) as Any }
  }
  const seen = async () => (await post('read')).body.seen
  const answer = async () => (await (await app.request(free ? `/api/free-pages/${PAGE}?owner=ceo` : '/api/pages?persona=ceo')).json()) as Any
  const view = async (): Promise<HomeView> => (free ? (await answer()).home : (await answer()).homes[0])
  const show = async () => (await view()).sections.find((s) => s.id === 'one') as HomeCard
  return {
    copy, answer, view, show,
    pic: (name: string, b: Buffer) => writeFileSync(join(pics, name), b),
    lose: (name: string) => rmSync(join(pics, name)),
    rename: (a: string, b: string) => renameSync(join(pics, a), join(pics, b)),
    write: (over: object = {}, more: object = {}) => writeFileSync(file, JSON.stringify({ persona: 'ceo', cards: [card(over)], ...more })),
    save: async (...ops: object[]) => post('save', { seen: await seen(), ops }),
    act: async (action: string, more: object = {}) => post(action, { seen: await seen(), id: 'one', ...more }),
    accept: async (print = printOf(GOOD), more: object = { dots: DOTS }) => post('accept', { seen: await seen(), id: 'one', pictures: [{ print, ...more }] }),
    undo: async () => post('undo', { seen: await seen() }),
    raw: () => JSON.parse(readFileSync(file, 'utf8')).cards[0],
    row: () => (existsSync(copy) ? (JSON.parse(readFileSync(copy, 'utf8')).cards.one as Any) : undefined),
  }
}
const card = (over: object = {}) => ({ id: 'one', title: '봄 화단', source: { kind: 'heading' }, ...over })
const pic = (file = 'a.png', more: object = {}) => ({ look: { background: '#112233', image: { file, ...more } } })
const shown = (b: Buffer, more: object = {}) => ({ background: '#112233', image: { print: printOf(b), ...more } })
const BARE = { background: '#112233' }

describe.each(['홈', '자유 페이지'] as const)('%s: 지문과 확인 (CS12)', (where) => {
  it('받아들이기 전에는 그림이 없고, 받아들이면 지문과 센 색이 사본에 남고 답에 실린다', async () => {
    const t = desk(where)
    t.pic('a.png', GOOD)
    t.write(pic())
    const c = await t.show()
    expect([c.look, c.pendingDress, c.check]).toMatchObject([undefined as Any, { look: shown(GOOD) }, { state: 'waiting', lookOnly: true, changes: expect.arrayContaining(['그림 파일이 바뀜']) }].map((v) => v ?? undefined))
    expect((await t.accept()).status).toBe(200)
    expect([t.row().files, (await t.show()).look, (await t.show()).check]).toEqual([[{ file: 'a.png', print: printOf(GOOD), dots: DOTS }], shown(GOOD, { dots: DOTS }), undefined])
  })
  it('내용이 바뀌면 그림만 빠지고 색은 남고 기다린다. 이름이 바뀐 것과 없어진 것은 말이 다르다. 앞 파일이 돌아오면 저절로 낫는다', async () => {
    const t = desk(where)
    t.pic('a.png', GOOD)
    t.write(pic())
    await t.accept()
    t.pic('a.png', OTHER)
    let c = await t.show()
    expect([c.look, c.pendingDress!.look, c.check]).toMatchObject([BARE, shown(OTHER), { state: 'waiting', lookLost: true, changes: ['그림 파일의 내용이 바뀜 (이름은 그대로다)'] }])
    expect([(await t.act('seen')).status, 'image' in c.look!]).toEqual([409, false])
    t.pic('a.png', GOOD)
    expect([(await t.show()).look, (await t.show()).check]).toEqual([shown(GOOD, { dots: DOTS }), undefined])
    t.rename('a.png', 'b.png')
    t.write(pic('b.png'))
    c = await t.show()
    expect([c.check!.changes, c.check!.lookLost]).toEqual([['그림 파일의 이름이 바뀜 (그림은 같다)'], true])
    t.write(pic())
    c = await t.show()
    expect([c.look, 'image' in (c.pendingDress!.look ?? {}), c.check]).toMatchObject([BARE, false, { lookGone: true, changes: ['그림 파일이 없거나 받지 못할 파일이다'] }])
    const no = await t.act('accept')
    expect([no.status, no.body.detail.includes('그림 파일이 없거나'), no.body.detail.includes('a.png')]).toEqual([409, true, false])
  })
  it('창에서 본 그림이 아니면 받아들이지 않는다: 지문이 없거나, 그사이 바뀌었거나, 까는 법이 다를 때', async () => {
    const t = desk(where)
    t.pic('a.png', GOOD)
    t.write(pic())
    for (const r of [await t.act('accept'), await t.accept(printOf(OTHER)), await t.accept(printOf(GOOD), { fit: 'tile' })]) expect([r.status, r.body.detail.includes('창에서 본 그림이 아니다')]).toEqual([409, true])
    expect(existsSync(t.copy)).toBe(false)
    for (const pictures of ['x', [1], [{ print: 'a.png' }], [{ print: printOf(GOOD), fit: 'x' }], [1, 2, 3]]) expect([pictures, (await t.act('accept', { pictures })).status]).toEqual([pictures, 400])
  })
  it('자료도 함께 기다리면 자료만 확인되고, 없는 파일의 꾸밈은 사본에 오르지 않는다. 남의 지문을 끼워 보내도 그 파일의 것만 적는다', async () => {
    const t = desk(where)
    const link = (to: string, over: object = {}) => ({ source: { kind: 'shortcut', to }, ...over })
    t.write(link('links'))
    await t.act('seen')
    t.write(link('keywords', pic()))
    expect((await t.show()).check).toMatchObject({ state: 'waiting', lookGone: true })
    expect([(await t.act('accept')).status, t.row().card.source.to, t.row().card.look, t.row().files, (await t.show()).check]).toMatchObject([200, 'keywords', undefined as Any, undefined as Any, { lookOnly: true, lookGone: true }])
    t.pic('a.png', GOOD)
    const pictures = [{ print: printOf(OTHER), dots: '0'.repeat(8) }, { print: printOf(GOOD), dots: DOTS }]
    expect([(await t.act('accept', { pictures })).status, t.row().files]).toEqual([200, [{ file: 'a.png', print: printOf(GOOD), dots: DOTS }]])
  })
  it('센 색의 꼴이 틀리면 저장하지 않고 지문만 적는다', async () => {
    for (const dots of [undefined, '', 'zz', 7, [], 'A'.repeat(8), '0'.repeat(7), '0'.repeat((DOTS_MAX + 1) * 8), 'url(x)']) {
      const t = desk(where)
      t.pic('a.png', GOOD)
      t.write(pic())
      expect([dots, (await t.accept(printOf(GOOD), { dots })).status, t.row().files]).toEqual([dots, 200, [{ file: 'a.png', print: printOf(GOOD) }]])
      expect((await t.show()).look).toEqual(shown(GOOD))
    }
  })
  it('저장 · 옮기기 · 감췄다 보이기 · 이름 고치기로는 새 지문이 오르지 않고, 있던 지문은 남는다', async () => {
    const t = desk(where)
    t.pic('a.png', GOOD)
    t.write(pic())
    for (const op of [{ op: 'layout', boxes: { one: [2, 3, 8, 2] } }, { op: 'hide', id: 'one' }, { op: 'show', id: 'one' }]) expect([op, (await t.save(op)).status, t.row()?.files, (await t.view()).sections.find((s) => s.id === 'one')?.look]).toEqual([op, 200, undefined, undefined])
    await t.accept()
    expect((await t.save({ op: 'card-save', card: card({ title: '여름 화단', ...pic() }) })).status).toBe(200)
    expect([t.row().files[0].print, (await t.show()).title, (await t.show()).look]).toEqual([printOf(GOOD), '여름 화단', shown(GOOD, { dots: DOTS })])
    t.pic('b.png', OTHER)
    for (const over of [pic('b.png'), pic('a.png', { fit: 'tile' })]) expect((await t.save({ op: 'card-save', card: card(over) })).status).toBe(409)
    // 확인한 뒤 갈아 끼운 채로 저장해도 사본의 지문은 앞의 것이다
    t.pic('a.png', OTHER)
    await t.save({ op: 'layout', boxes: { one: [0, 0, 6, 2] } })
    expect([t.row().files[0].print, (await t.show()).check!.state]).toEqual([printOf(GOOD), 'waiting'])
  })
  it('되돌리기: 앞 그림이 서 있으면 그것으로, 못 서면 그림 없이 색만. 되돌리기 하나도 새로 확인하지 않는다', async () => {
    const t = desk(where)
    t.pic('a.png', GOOD)
    t.pic('b.png', OTHER)
    t.write(pic())
    await t.accept()
    t.write(pic('b.png'))
    expect([(await t.act('revert')).status, t.raw(), (await t.show()).check]).toEqual([200, card(pic()), undefined])
    expect((await t.undo()).status).toBe(200)
    expect((await t.show()).check!.state).toBe('waiting')
    t.write(pic())
    t.pic('a.png', OTHER)
    expect([(await t.act('revert')).status, t.raw(), (await t.show()).check, (await t.show()).look]).toEqual([200, card({ look: BARE }), undefined, BARE])
  })
  it('사본의 지문 줄이 틀리면 없는 것으로 → 다시 기다린다', async () => {
    const t = desk(where)
    t.pic('a.png', GOOD)
    t.write(pic())
    await t.accept()
    const copy = JSON.parse(readFileSync(t.copy, 'utf8'))
    for (const files of [undefined, 7, [{ file: 'a.png', print: 'x' }], [{ file: 'a.png', print: printOf(GOOD), fit: 'x' }], [{ file: 'b.png', print: printOf(GOOD) }]]) {
      writeFileSync(t.copy, JSON.stringify({ ...copy, cards: { one: { ...copy.cards.one, files } } }))
      const c = await t.show()
      expect([files, c.look, c.check!.state]).toEqual([files, BARE, 'waiting'])
    }
    const good = { file: 'a.png', print: printOf(GOOD), dots: DOTS }
    const parsed = parseConfirmed({ ...copy, cards: { one: { ...copy.cards.one, files: [{ ...good, print: 'x' }, { ...good, file: 7 }, { ...good, dots: 'x', more: 1 }, good] } } }, 'ceo') as Any
    expect(parsed.cards.one.files).toEqual([{ file: 'a.png', print: printOf(GOOD) }, good])
  })
  it('홈의 답에 이름도 폴더도 없다: 기다릴 때 · 확인한 뒤 · 바뀐 뒤 · 없어진 뒤 (CS18)', async () => {
    const t = desk(where)
    const name = `${SECRET}.png`
    const clean = async (what: string) => {
      const text = JSON.stringify(await t.answer())
      expect([what, text.includes(SECRET), text.includes(TMP)]).toEqual([what, false, false])
    }
    t.pic(name, GOOD)
    t.write(pic(name))
    await clean('기다림')
    expect((await t.show()).check!.lines.join('\n')).toContain('"file": "…"')
    await t.accept()
    await clean('확인')
    t.pic(name, OTHER)
    await clean('바뀜')
    t.lose(name)
    await clean('없음')
    t.write(pic(name), { hidden: ['one'] })
    await clean('감춤')
    for (const r of [await t.accept(printOf(OTHER)), await t.act('seen')]) expect(JSON.stringify(r.body).includes(SECRET)).toBe(false)
  })
})
it('사본이 한도를 넘으면 센 색부터 뺀다. 지문은 남는다', () => {
  const dir = room()
  const files = [{ file: 'a.png', print: printOf(GOOD), dots: '0'.repeat(DOTS_MAX * 8) }]
  const n = Math.ceil(CONFIRMED_MAX / (DOTS_MAX * 8))
  const cards = Object.fromEntries(Array.from({ length: n }, (_, i) => [`c${i}`, { card: {}, base: null, files }]))
  writeConfirmed(dir, 'ceo', { v: 1, persona: 'ceo', cards, hidden: [] } as Any, new Set(Object.keys(cards).slice(1)) as Any) // c0은 없어진 카드
  const kept = JSON.parse(readFileSync(join(dir, '.confirmed', 'ceo.json'), 'utf8')).cards
  expect([Object.keys(kept).length, kept.c0.files]).toEqual([n, [{ file: 'a.png', print: printOf(GOOD) }]])
})

// ── 화면 ──
describe('색 (CS11 · CS17)', () => {
  it('센 색의 글: 적었다 읽으면 같고, 개수는 256까지', () => {
    const dots: Dots = [[1, 2, 3, 1], [255, 0, 128, 0]]
    expect([readDots(packDots(dots)), readDots('0'.repeat(DOTS_MAX * 8))!.length, readDots('0'.repeat(DOTS_MAX * 8 + 8))]).toEqual([dots, DOTS_MAX, null])
    // 온갖 색의 사진이어도 넘지 않는다
    let n = 7
    const noise = Array.from({ length: 4 * 40_000 }, (_, i) => (i % 4 === 3 ? 255 : (n = (n * 16807) % 2147483647) % 256))
    const hundred = Array.from({ length: 100 }, (_, i) => [[14, 2, 2], [1, 1, 1], [2, 14, 2], [2, 2, 14]].flatMap(([r, g, b]) => [(i % 10) * 16 + r, Math.floor(i / 10) * 16 + g, b, 255])).flat()
    for (const picture of [noise, hundred]) expect([dotsIn(picture, true).length > 4, dotsIn(picture, true).length <= DOTS_MAX]).toEqual([true, true])
  })
  it('색을 모르는 그림: 어떤 색이 와도 4.5 이상이고, 뜨기 전의 색 위에서도 읽힌다', () => {
    const looks: CardLook[] = [{ image: { print: 'a'.repeat(64) } }, { background: '#112233', text: '#ffffff', image: { print: 'a'.repeat(64) } }, { background: '#fff8e1', title: '#884400', image: { print: 'a'.repeat(64), fit: 'tile' } }]
    const mix = (over: number[], under: number[], a: number) => over.map((v, i) => v * a + under[i] * (1 - a)) as [number, number, number]
    for (const look of looks)
      for (const dark of [false, true]) {
        const p = paintLook(look, dark, ANY_DOTS)
        const sheet = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(p.image!)!
        expect(p.hold).toBeTruthy()
        for (const under of [[0, 0, 0], [255, 255, 255], [128, 128, 128], [255, 0, 0], [0, 0, 255], [0, 255, 0], p.hold!.match(/\d+/g)!.slice(0, 3).map(Number)] as [number, number, number][]) {
          const at = mix(sheet.slice(1, 4).map(Number), under, Number(sheet[4]))
          for (const ink of [p.text, p.title, p.muted, p.red, p.link]) expect([look, dark, under, ink, contrast(rgbOf(ink), at) >= 4.45]).toEqual([look, dark, under, ink, true])
        }
      }
  })
  it('면에 끼울 것은 지문뿐이고 카드에는 주소가 없다. 이름만 있는 그림은 그리지 않는다. 갈무리 보기에는 지문도 없다', () => {
    const look: CardLook = { background: '#112233', image: { print: 'a'.repeat(64) } }
    const on = wear(look, false, () => ANY_DOTS)!
    expect([on.photo?.print, JSON.stringify(on.style).includes('--look-image'), JSON.stringify(on.style).includes('a'.repeat(64))]).toEqual(['a'.repeat(64), false, false])
    for (const off of [wear(look, false, () => null), wear({ background: '#112233', image: { file: 'a.jpg' } }, false, () => ANY_DOTS)]) expect([off!.photo, 'data-look-face' in off!.attrs]).toEqual([undefined, true])
    expect(JSON.stringify(coverMine({ ...card({ look }), weight: 'normal', empty: '', mine: true, pendingDress: { look } } as Any))).not.toContain('a'.repeat(64))
  })
})

describe('받기 (CS15 ~ CS17)', () => {
  const lab = (more: object = {}) => {
    const log: string[] = []
    const jobs: (() => void)[] = []
    const store = createPhotos({ get: async (p: string) => (log.push(`get ${p}`), p as Any), url: (b: Any) => `blob:${b}`, drop: (u: string) => log.push(`drop ${u}`), decode: async () => {}, later: (job: () => void) => jobs.push(job), ...more } as Any)
    return { store, log, tick: () => jobs.splice(0).forEach((j) => j()) }
  }
  it('같은 그림은 한 번만 받고, 마지막 카드가 떠나고 조금 뒤에 놓는다. 그 사이 돌아오면 다시 받지 않는다', async () => {
    const { store, log, tick } = lab()
    const [a, b] = [store.take('p'), store.take('p')]
    expect([await a.ready, await b.ready, store.urlOf('p')]).toEqual(['blob:p', 'blob:p', 'blob:p'])
    a.leave()
    a.leave()
    tick()
    expect(store.urlOf('p')).toBe('blob:p')
    b.leave()
    const c = store.take('p')
    tick()
    expect([store.urlOf('p'), log]).toEqual(['blob:p', ['get p']])
    c.leave()
    tick()
    expect([store.urlOf('p'), log]).toEqual([undefined, ['get p', 'drop blob:p']])
  })
  it('한 번에 셋까지. 못 받거나 못 푼 것은 다시 읽을 때까지 묻지 않게 기억한다', async () => {
    let now = 0
    let most = 0
    const { store } = lab({ get: async (p: string) => (most = Math.max(most, ++now), await new Promise((r) => setTimeout(r, 2)), now--, p) })
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map((p) => store.take(p).ready))
    expect(most).toBe(3)
    const bad = lab({ decode: async () => Promise.reject(new Error('x')) })
    await expect(bad.store.take('p').ready).rejects.toThrow()
    expect([bad.store.failed('p'), bad.store.urlOf('p'), bad.log]).toEqual([true, undefined, ['get p', 'drop blob:p']])
    bad.store.forgive()
    expect(bad.store.failed('p')).toBe(false)
  })
  it('갈무리 보기를 켜면 받은 것을 바로 놓고, 받던 것도 뜨지 않는다', async () => {
    let go = () => {}
    const { store, log } = lab({ get: (p: string) => (p === 'slow' ? new Promise((r) => (go = () => r(p))) : Promise.resolve(p)) })
    await store.take('p').ready
    const slow = store.take('slow').ready
    await new Promise((r) => setTimeout(r, 1))
    store.clear()
    go()
    await expect(slow).rejects.toThrow()
    expect([store.urlOf('p'), store.urlOf('slow'), store.failed('slow'), log]).toEqual([undefined, undefined, false, ['drop blob:p', 'drop blob:slow']])
  })

  let seen: (near: boolean) => void
  const margins: string[] = []
  beforeEach(() => {
    margins.length = 0
    photos.clear()
    G.IntersectionObserver = class {
      constructor(f: Any, o: Any) {
        margins.push(o.rootMargin)
        seen = (isIntersecting) => f([{ isIntersecting }])
      }
      observe() {}
      disconnect() {}
    }
  })
  const PHOTO = { print: 'b'.repeat(64), image: 'linear-gradient(red, red), var(--look-photo, none)', hold: 'rgb(1 2 3)' }
  const mount = async (forced: boolean) => {
    G.window.matchMedia = () => ({ matches: forced, addEventListener() {}, removeEventListener() {} })
    const asked: string[] = []
    G.fetch = async (u: string) => (asked.push(u), new Response(new Uint8Array(GOOD), { headers: { 'content-type': 'image/png' } }))
    G.URL.createObjectURL = () => 'blob:made'
    G.URL.revokeObjectURL = () => {}
    G.Image = class { async decode() {} }
    const box = document.createElement('div')
    const root = createRoot(box)
    await act(async () => root.render(h(LookFace, { photo: PHOTO })))
    return { asked, face: () => box.querySelector('.home-card__face') as HTMLElement, root }
  }
  it('화면 밖에서는 묻지 않고 읽히는 색을 깔아 둔다. 가까이 오면 받아 면에만 끼운다', async () => {
    const { asked, face, root } = await mount(false)
    expect([asked, face().dataset.photo, face().style.getPropertyValue('--look-back'), margins]).toEqual([[], 'wait', PHOTO.hold, ['600px 0px']])
    await act(async () => seen(false))
    expect(asked).toEqual([])
    await act(async () => seen(true))
    expect([asked, face().dataset.photo, face().style.getPropertyValue('--look-image'), face().style.getPropertyValue('--look-back')]).toEqual([[`/api/card-images/${PHOTO.print}`], 'on', 'linear-gradient(red, red), url("blob:made")', ''])
    await act(async () => root.unmount())
  })
  it('강제 색에서는 가까이 와도 묻지 않는다', async () => {
    const { asked, root } = await mount(true)
    expect(margins).toEqual([]) // 지켜보지도 않는다
    expect(asked).toEqual([])
    await act(async () => root.unmount())
  })
})

describe('확인 창', () => {
  const html = (check: object, over: object = {}) =>
    renderToStaticMarkup(h(CheckDialog, { item: { kind: 'card', id: 'one', title: '봄 화단', card: { ...card(), weight: 'normal', empty: '', mine: true, check: { state: 'waiting', lookOnly: true, changes: [], lines: [], ...check }, ...over } }, error: '', busy: false, screenName: String, sizeOf: () => null, lenderOf: String, onAnswer: () => {}, onClose: () => {} } as Any))
  const names = (s: string) => [...s.matchAll(/data-answer="(\w+)"/g)].map((m) => m[1])
  it('파일이 없으면 받아들이기가 없고 까닭을 말한다. 앞 그림을 못 보이면 되돌린 뒤의 모습을 말한다', () => {
    const gone = html({ lookGone: true })
    expect([names(gone), gone.includes('data-look-gone'), gone.includes('data-look-lost')]).toEqual([['revert'], true, false])
    const lost = html({ lookLost: true }, { pendingDress: { look: { image: { print: 'a'.repeat(64) } } } })
    expect([names(lost), lost.includes('data-look-lost'), lost.includes('data-look-gone')]).toEqual([['accept', 'revert'], true, false])
  })
})
