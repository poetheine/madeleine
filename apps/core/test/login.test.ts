// 로그인 비밀번호 (이슈 #18, docs/security/security-login.md LG1 ~ LG23). 열쇠 책 · 판정 · 길을 임시 폴더와 지어낸 비밀번호 · 지어낸 시계로 잰다.
// 화면 쪽(LG14 · LG16 · LG24 ~ LG27)은 login-screen.test.ts. 진짜 API의 모든 길은 assembly-api.test.ts, 받은 사람의 판을 켜는 것은 start.test.ts
import { chmodSync, existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { assembler } from '../../core-api/src/gate/assemble.ts'
import { keyPart, LOGIN_TEAM_REASON, noKeyBody } from '../../core-api/src/gate/key-routes.ts'
import { KEY_REASON, keyGate, KEYLESS, LINK_MS, openCookieOf, TICKET_PATHS } from '../../core-api/src/gate/key.ts'
import { addOnce, agentFile, bookFile, BRIEF_MS, ENDED_KEEP, hashOf, keyStore, loginFile, newKey, readBook, resetAll, SEAT_MS, type KeyBook } from '../../core-api/src/gate/key-store.ts'
import { FREE_TRIES, loginGate, restMs } from '../../core-api/src/gate/login.ts'
import { hashPassword, matches, passwordDeny, readPassword } from '../../core-api/src/gate/password.ts'
import { createKeyClient, KEY_OLD, KEY_STORE } from '../../../packages/foundry/src/shared/api/key.ts'
import { bookKey, GRANT_PATH } from '../../docs-server/book-key.ts'

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'login-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
let n = 0
const fresh = () => join(TMP, `k${n++}`)
const WEB = 43922
const ORIGIN = `http://127.0.0.1:${WEB}`
const PW = '파란 우산 셋 grape'
const NEXT = '초록 의자 다섯 plum'
const MIN = 60_000
const H = 60 * MIN

// 빠른 가짜 해시 (진짜는 LG1에서만 돌린다). 도는 수를 센다
const fake = { on: 0, most: 0, ran: 0 }
const slow = async <T,>(v: T) => {
  fake.on++
  fake.ran++
  fake.most = Math.max(fake.most, fake.on)
  await new Promise((r) => setTimeout(r, 1))
  fake.on--
  return v
}
const hash = (text: string) => slow({ salt: 's'.repeat(22), hash: hashOf(text.normalize('NFC')) })
const same = (text: string, kept: { hash: string }) => slow(hashOf(text.normalize('NFC')) === kept.hash)

type Jar = { a?: string; open?: string; b?: string }
function lab({ dir = fresh(), site = 'author' as 'author' | 'team', t = 1_800_000_000_000, real = false } = {}) {
  const clock = { t }
  const now = () => clock.t
  const store = keyStore(dir, site, now)
  const gate = keyGate({ store, webPort: WEB, now })
  gate.boot({ agent: site === 'team', voice: true }, false)
  const login = loginGate({ gate, store, now, ...(!real && { hash, same }) })
  // 브라우저 하나: 쿠키를 답대로 고친다
  const browser = (jar: Jar = {}) => {
    const cookie = () => [jar.a && `madeleine-${WEB}=${jar.a}`, jar.open && `${openCookieOf(WEB)}=${jar.open}`].filter(Boolean).join('; ')
    const eat = (got: { setCookie: string; more: string[]; b: string }) => {
      for (const c of [got.setCookie, ...got.more]) {
        const [, name, value] = /^([^=]+)=([^;]*)/.exec(c)!
        if (name === openCookieOf(WEB)) jar.open = value
        else jar.a = value
      }
      jar.b = got.b
    }
    const me = {
      jar,
      ask: (path = '/api/pages', method = 'GET') => ({ method, path, cookie: cookie(), header: jar.b }),
      in: () => gate.check(me.ask()) !== null,
      seat: () => gate.seatIn(me.ask()),
      link: () => {
        const got = gate.enter(addOnce(store, clock.t), { cookie: cookie(), was: jar.b })!
        eat(got)
        return got
      },
      login: async (pw: string, keep?: boolean) => {
        const got = await login.enter(pw, { cookie: cookie(), was: jar.b, keep })
        if (!('no' in got)) eat(got)
        return got
      },
    }
    return me
  }
  // 비밀번호를 정한 앱과 들어와 있는 브라우저
  const setUp = async (pw = PW) => {
    const me = browser()
    me.link()
    expect(await login.set(me.ask(), null, pw, true)).toEqual({ cut: 0 })
    clock.t += LINK_MS + 1
    return me
  }
  return { dir, site, clock, now, store, gate, login, browser, setUp }
}
type Lab = ReturnType<typeof lab>

// 이 판 앞의 key-store.ts가 책을 읽고 쓰던 꼴 (2026-12-22 ~ 12-29) — 모르는 목록은 버린다
const oldRoundTrip = (l: Lab, change: (b: { epoch: string; seats: object[]; once: object[] }) => void = () => undefined) => {
  const v = JSON.parse(readFileSync(bookFile(l.dir, l.site), 'utf8')) as KeyBook
  const book = { epoch: v.epoch, seats: v.seats.map(({ a, b, made, used, books }) => ({ a, b, made, used, ...(books && { books }) })), once: v.once, agent: v.agent, voice: v.voice }
  change(book)
  writeFileSync(bookFile(l.dir, l.site), `${JSON.stringify(book)}\n`)
}

describe('있던 앱에는 달라지는 것이 없다', () => {
  it('옛 열쇠 파일: 들어와 있던 브라우저가 그대로 들어오고, 그 파일에 새 칸이 생기지 않는다', () => {
    const l = lab()
    const jar = { a: newKey(), b: newKey() }
    l.store.update((b) => void b.seats.push({ a: hashOf(jar.a), b: hashOf(jar.b), made: l.clock.t, used: l.clock.t }))
    oldRoundTrip(l)
    const me = l.browser(jar)
    expect([me.in(), l.gate.check(me.ask()), l.login.isSet()]).toEqual([true, { who: 'seat', refresh: null }, false])
    l.clock.t += 2 * H
    expect(me.in()).toBe(true) // 쓴 때를 적는다
    expect(Object.keys(JSON.parse(readFileSync(bookFile(l.dir, l.site), 'utf8'))).sort()).toEqual(['agent', 'epoch', 'once', 'seats', 'voice'])
    expect(readdirSync(l.dir).filter((f) => f.includes('login'))).toEqual([])
    expect(noKeyBody(l.login)).toEqual({ detail: KEY_REASON }) // 401도 그대로
  })
  it('비밀번호를 정해도 한 번 주소는 늘 된다. 쉬는 동안에도', async () => {
    const l = lab()
    await l.setUp()
    for (let i = 0; i < 20; i++) await l.browser().login('틀린 비밀번호입니다')
    const you = l.browser()
    you.link()
    expect(you.in()).toBe(true)
  })
  it('옛 판을 한 번 켠 뒤: 비밀번호와 30일 자리는 남고, 짧은 자리와 끝난 자리는 사라진다 (LG10 · LG19)', async () => {
    const l = lab()
    const me = await l.setUp()
    const short = l.browser()
    await short.login(PW, false)
    const left = l.browser()
    await left.login(PW)
    l.gate.logout(left.ask(), true)
    oldRoundTrip(l)
    expect([me.in(), short.in(), l.store.book().ended, l.login.isSet()]).toEqual([true, false, [], true])
    const seat = hashOf(left.jar.a!)
    await left.login(PW)
    expect([left.in(), left.seat() === seat]).toEqual([true, false])
  })
  it('옛 판에서 모두 무르면 옛 비밀번호가 듣지 않는다 (LG10)', async () => {
    const l = lab()
    await l.setUp()
    oldRoundTrip(l, (b) => ((b.epoch = newKey()), (b.seats = [])))
    expect([l.login.isSet(), await l.browser().login(PW)]).toEqual([false, { no: 'none' }])
  })
})

describe('LG1 · LG2 저장과 정하기', () => {
  it('scrypt N 32768 · r 8 · p 3 · 비동기. 같은 비밀번호도 해시가 다르고, 도는 동안 다른 일이 돈다. 한글의 두 꼴이 서로 맞는다', async () => {
    let ticks = 0
    const timer = setInterval(() => ticks++, 5)
    const [a, b] = [await hashPassword(PW.normalize('NFD')), await hashPassword(PW)]
    clearInterval(timer)
    expect([a.hash === b.hash, a.salt === b.salt, a.hash.length, ticks > 3]).toEqual([false, false, 43, true])
    expect([await matches(PW, a), await matches(PW.normalize('NFD'), b), await matches(`${PW} `, a)]).toEqual([true, true, false])
    const src = readFileSync(new URL('../../core-api/src/gate/password.ts', import.meta.url), 'utf8')
    expect([src.includes('N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024'), src.includes('scryptSync')]).toEqual([true, false])
  })
  it('10 ~ 128자(코드 포인트), 흔한 것 · 한 글자 되풀이 · 자판 줄 · 제품 이름은 막는다', () => {
    const no = ['', 'short1234', '가'.repeat(9), 'x9!'.repeat(43), 'password123', 'PassWord123', 'aaaaaaaaaaaa', '1234567890', '0987654321', 'qwertyuiop', 'madeleine2026', 'Madeleine!', 'dkssudgktpdy', 12345678901, undefined]
    for (const one of no) expect(passwordDeny(one), String(one)).toBeTruthy()
    for (const one of [PW, '😀'.repeat(4) + ' 여섯 글자를', 'my password123 is long', '마들렌을 먹는 아침', 'x'.repeat(127) + 'y']) expect(passwordDeny(one), one).toBe(null)
  })
  it('파일: 0600 · 비밀번호의 글자 0번 · 깨지거나 표지가 다르면 없는 것 · 고리면 멈춘다', async () => {
    const l = lab({ real: true })
    await l.setUp()
    const file = loginFile(l.dir, l.site)
    if (process.platform !== 'win32') expect(lstatSync(file).mode & 0o777).toBe(0o600)
    for (const f of readdirSync(l.dir)) for (const part of PW.split(' ')) expect(readFileSync(join(l.dir, f), 'utf8')).not.toContain(part)
    expect(readPassword(l.dir, l.site, newKey())).toBe(null)
    const text = readFileSync(file, 'utf8')
    for (const bad of ['', '{', 'null', '[]', text.replace('"v":1', '"v":2'), text.replace(/"hash":"[^"]+"/, '"hash":"x"')]) {
      writeFileSync(file, bad)
      expect(l.login.isSet(), bad).toBe(false)
    }
    rmSync(file)
    symlinkSync('/dev/null', file)
    expect(() => readPassword(l.dir, l.site, l.store.book().epoch)).toThrow()
    expect(l.login.isSet()).toBe(false)
  })
})

describe('LG4 · LG5 · LG6 틀림과 쉬기', () => {
  it('다섯 번까지 바로, 다섯째부터 30초 · 1 · 2 · 4 · 8 · 15분 · 15분. 쉬는 동안에는 맞는 것도 받지 않고 셈이 늘지 않는다', async () => {
    const l = lab()
    const me = await l.setUp()
    const you = l.browser()
    for (let i = 1; i < FREE_TRIES; i++) expect(await you.login('틀린 비밀번호입니다')).toEqual({ no: 'wrong' })
    for (const wait of [30, 60, 120, 240, 480, 900, 900]) {
      expect(await you.login('틀린 비밀번호입니다')).toEqual({ no: 'rest', wait })
      const ran = fake.ran
      for (let i = 0; i < 100; i++) expect(await you.login(PW)).toEqual({ no: 'rest', wait })
      expect(fake.ran).toBe(ran)
      l.clock.t += wait * 1000 - 1
      expect(await you.login(PW)).toEqual({ no: 'rest', wait: 1 })
      l.clock.t += 1
    }
    expect(me.in()).toBe(true) // 들어와 있는 브라우저는 그대로
    expect('no' in (await you.login(PW))).toBe(false)
    expect([l.login.before(), await l.browser().login('틀린 비밀번호입니다')]).toEqual([11, { no: 'wrong' }]) // 맞으면 0으로
  })
  it('비밀번호를 지우면 그 비밀번호에 틀린 수를 더 알리지 않는다: 지우기 폼에서 잘못 친 것도, 지운 뒤 새로 정한 비밀번호로 들어올 때도. 쉬기의 셈은 그대로다', async () => {
    const l = lab()
    const me = await l.setUp()
    l.clock.t += 11 * 60_000 // 한 번 주소의 10분이 지났다
    await l.browser().login('틀린 비밀번호입니다')
    await l.browser().login(PW)
    expect(l.login.before()).toBe(1) // 지우기 앞에 알리던 것
    expect(await l.login.remove(me.ask(), '틀린 비밀번호입니다', false)).toEqual({ no: 'wrong' })
    expect([await l.login.remove(me.ask(), PW, false), l.login.isSet(), l.login.before()]).toEqual([{ cut: 0 }, false, 0])
    // 틀린 것이 남은 채 한 번 주소로 들어와 지운다
    await l.login.set(me.ask(), undefined, PW, false)
    for (let i = 1; i < FREE_TRIES; i++) await l.browser().login('틀린 비밀번호입니다')
    const late = l.browser()
    late.link()
    expect([await l.login.remove(late.ask(), undefined, false), l.login.before()]).toEqual([{ cut: 0 }, 0])
    await l.login.set(late.ask(), '', PW, false)
    expect(await l.browser().login('틀린 비밀번호입니다')).toEqual({ no: 'rest', wait: 30 })
    l.clock.t += 30_000
    expect(['no' in (await l.browser().login(PW)), l.login.before()]).toEqual([false, 1]) // 새 비밀번호에 틀린 하나만
  })
  it('LG32: 바꾸기 폼에서 스스로 틀린 것은 쉬기에만 세고 알리지 않는다. 로그인 길에서 틀린 수는 바꾼 뒤에도 알린다', async () => {
    const l = lab()
    const me = await l.setUp()
    const you = l.browser()
    expect([await l.login.set(me.ask(), '틀린 비밀번호입니다', PW, false), await l.login.set(me.ask(), PW, `${PW}2`, false), l.login.before()]).toEqual([{ no: 'wrong' }, { cut: 0 }, 0])
    await you.login('틀린 비밀번호입니다')
    await l.login.set(me.ask(), '틀린 비밀번호입니다', PW, false)
    expect([await l.login.set(me.ask(), `${PW}2`, PW, false), l.login.before()]).toEqual([{ cut: 0 }, 1])
    await l.login.set(me.ask(), '틀린 비밀번호입니다', PW, false)
    expect([await l.login.set(me.ask(), PW, PW, false), l.login.before()]).toEqual([{ cut: 0 }, 1]) // 앞에서 알리던 것도 남는다
    for (let i = 1; i < FREE_TRIES; i++) await l.login.set(me.ask(), '틀린 비밀번호입니다', PW, false)
    expect(await you.login('틀린 비밀번호입니다')).toEqual({ no: 'rest', wait: 30 }) // 쉬기는 함께 센다
    l.clock.t += 30_000
    await you.login(PW)
    expect(l.login.before()).toBe(1) // 로그인 길에서 틀린 하나만
  })
  it('한꺼번에 20개: 도는 것은 하나, 나머지는 세지 않고 바로 거절', async () => {
    const l = lab()
    await l.setUp()
    Object.assign(fake, { on: 0, most: 0, ran: 0 })
    const got = await Promise.all(Array.from({ length: 20 }, () => l.browser().login('틀린 비밀번호입니다')))
    expect([fake.most, fake.ran, got.filter((g) => 'no' in g && g.no === 'busy').length]).toEqual([1, 1, 19])
    expect(await l.browser().login('틀린 비밀번호입니다')).toEqual({ no: 'wrong' }) // 둘째로 셌다
  })
  it('해시가 던지면 세지 않는다. 표의 값', async () => {
    const l = lab()
    await l.setUp()
    const broken = loginGate({ gate: l.gate, store: l.store, now: l.now, hash, same: () => Promise.reject(new Error('기억이 모자라다')) })
    for (let i = 0; i < 9; i++) await expect(broken.enter(PW, {})).rejects.toThrow('기억이 모자라다')
    expect([4, 5, 6, 10, 99].map(restMs)).toEqual([0, 30_000, 60_000, 900_000, 900_000])
  })
})

describe('LG8 바꾸기와 지우기', () => {
  it('비밀번호로 들어온 자리는 옛것을 묻는다. 틀리면 로그인과 같은 셈', async () => {
    const l = lab()
    await l.setUp()
    const me = l.browser()
    await me.login(PW)
    // 옛것을 치지 않았으면 세지 않는다 — 폼이 그 칸을 보이지 않았던 것이다
    for (let i = 0; i < 10; i++) expect(await l.login.set(me.ask(), undefined, NEXT, true)).toEqual({ no: 'ask' })
    expect(await l.login.remove(me.ask(), '', true)).toEqual({ no: 'ask' })
    expect(await l.login.remove(me.ask(), '틀린 비밀번호입니다', true)).toEqual({ no: 'wrong' })
    expect(await l.login.set(me.ask(), '틀린 비밀번호입니다', NEXT, true)).toEqual({ no: 'wrong' })
    for (let i = 0; i < 2; i++) await l.browser().login('틀린 비밀번호입니다')
    expect(await l.login.set(me.ask(), '틀린 비밀번호입니다', NEXT, true)).toEqual({ no: 'rest', wait: 30 })
    l.clock.t += 30_000
    expect(await l.login.set(me.ask(), PW, 'short', true)).toMatchObject({ no: 'weak' })
    expect(await l.login.set(me.ask(), PW, NEXT, true)).toEqual({ cut: 1 })
    expect([await l.browser().login(PW), 'b' in (await l.browser().login(NEXT))]).toEqual([{ no: 'wrong' }, true])
    expect(await l.login.remove(me.ask(), NEXT, false)).toEqual({ cut: 0 })
    expect([l.login.isSet(), existsSync(loginFile(l.dir, l.site)), await l.login.remove(me.ask(), NEXT, false)]).toEqual([false, false, { no: 'none' }])
  })
  it('한 번 주소로 들어온 그 자리만 10분 안에 한 번', async () => {
    const l = lab()
    await l.setUp()
    const me = l.browser()
    me.link()
    const you = l.browser()
    await you.login(PW)
    expect(await l.login.set(you.ask(), undefined, NEXT, false)).toEqual({ no: 'ask' })
    expect(await l.login.set(me.ask(), undefined, NEXT, false)).toEqual({ cut: 0 })
    expect(await l.login.set(me.ask(), undefined, PW, false)).toEqual({ no: 'ask' }) // 한 번 썼다
    const late = l.browser()
    late.link()
    l.clock.t += LINK_MS + 1000
    expect(await l.login.remove(late.ask(), undefined, false)).toEqual({ no: 'ask' })
  })
  it('처음 정하는 것도 그 한 번이다: 10분 안이어도 다음에는 옛것을 묻는다', async () => {
    const l = lab()
    const me = l.browser()
    me.link()
    expect(await l.login.set(me.ask(), undefined, PW, false)).toEqual({ cut: 0 })
    expect(await l.login.set(me.ask(), undefined, NEXT, false)).toEqual({ no: 'ask' })
    expect(await l.login.set(me.ask(), PW, NEXT, false)).toEqual({ cut: 0 })
  })
  it('해시가 도는 사이 모두 물렀으면 비밀번호가 생기지 않는다', async () => {
    const l = lab()
    const me = l.browser()
    me.link()
    const doing = l.login.set(me.ask(), undefined, PW, true)
    resetAll(l.store)
    expect([await doing, l.login.isSet(), existsSync(loginFile(l.dir, l.site))]).toEqual([{ no: 'gone' }, false, false])
  })
})

describe('LG11 · LG21 · LG25 짧은 자리', () => {
  it('쓰고 있어도 로그인한 지 12시간이면 끝난다. API와 책 모두', async () => {
    const l = lab()
    await l.setUp()
    const me = l.browser()
    const got = await me.login(PW, false)
    expect(got).toMatchObject({ left: BRIEF_MS, same: false })
    expect((got as { more: string[] }).more).toEqual([`${openCookieOf(WEB)}=${me.jar.open}; Path=/api; HttpOnly; SameSite=Strict`]) // 수명이 없다
    const bookCookie = l.gate.book(me.ask(GRANT_PATH, 'POST'))!
    expect(bookCookie).not.toContain('Max-Age')
    const docs = bookKey({ dir: l.dir, site: 'author', webPort: WEB, now: l.now, say: () => undefined })
    const opens = () => !docs.shut({ method: 'GET', url: '/docs/books/', headers: { cookie: bookCookie.split(';')[0] } } as never, { writeHead: () => undefined, end: () => undefined } as never)
    for (let i = 0; i < 12; i++) {
      expect([me.in(), opens()]).toEqual([true, true])
      l.clock.t += H
    }
    expect(l.gate.check(me.ask())).toMatchObject({ left: 0 })
    l.clock.t += 1000
    expect([me.in(), opens(), l.gate.ticket(me.ask(), '/api/term')]).toEqual([false, false, null])
  })
  it('브라우저를 닫으면(수명 없는 쿠키가 사라지면) 닫힌다. 다른 탭의 자리를 끝내지는 않고, 비밀번호를 치면 같은 자리로 이어진다', async () => {
    const l = lab()
    await l.setUp()
    const me = l.browser()
    await me.login(PW, false)
    const seat = me.seat()
    const old = { ...me.jar }
    const ticket = l.gate.ticket(me.ask(), '/api/term')!
    delete me.jar.open
    expect([me.in(), l.gate.ticket(me.ask(), '/api/term'), l.gate.check({ ...me.ask('/api/term'), header: undefined, ticket })]).toEqual([false, null, null])
    expect(l.browser(old).in()).toBe(true)
    expect(await me.login(PW, false)).toMatchObject({ same: true })
    expect([me.seat() === seat, me.jar.b === old.b, l.browser(old).in()]).toEqual([true, false, false])
  })
  it('늘리기: 시작 때만 새로. 자리 · 조각 · 연결 그대로. 틀린 비밀번호는 셈에 든다', async () => {
    const l = lab()
    await l.setUp()
    const me = l.browser()
    await me.login(PW, false)
    const before = { ...me.jar }
    let closed = 0
    l.gate.hold(me.seat()!, () => closed++)
    l.clock.t += 11 * H + 50 * MIN
    expect(l.gate.check(me.ask())).toMatchObject({ left: 10 * MIN })
    expect(await me.login('틀린 비밀번호입니다', false)).toEqual({ no: 'wrong' })
    expect(await me.login(PW, false)).toMatchObject({ same: true, left: BRIEF_MS })
    l.clock.t += 11 * H
    l.gate.sweep()
    expect([me.jar, me.in(), closed]).toEqual([before, true, 0])
  })
})

it('LG11 · LG21 긴 자리를 짧은 자리로 바꾸면 앞서 준 30일짜리 책 쿠키가 듣지 않는다. 늘리기는 책을 끊지 않는다', async () => {
  const l = lab()
  const me = await l.setUp()
  l.gate.book(me.ask('/api/key/book', 'POST'))
  const books = () => [...l.store.book().seats, ...l.store.book().brief].map((s) => s.books?.length ?? 0)
  expect(books()).toEqual([1])
  await me.login(PW, false)
  expect(books()).toEqual([0])
  l.gate.book(me.ask('/api/key/book', 'POST'))
  await me.login(PW, false)
  expect(books()).toEqual([1])
})

describe('LG19 · LG20 · LG22 끝난 자리와 되살리기', () => {
  const ended = async (l: Lab, keep: boolean) => {
    const me = l.browser()
    await me.login(PW, keep)
    const seat = me.seat()!
    l.clock.t += keep ? SEAT_MS + 1 : BRIEF_MS + 1
    expect(me.in()).toBe(false)
    return { me, seat }
  }
  for (const keep of [true, false])
    it(`${keep ? '30일' : '12시간'} 뒤: 끝난 자리로는 아무것도 열리지 않고, 비밀번호나 한 번 주소로 같은 A가 되살아난다`, async () => {
      const l = lab()
      await l.setUp()
      const { me, seat } = await ended(l, keep)
      l.store.update(() => undefined) // 다른 일로 책을 쓴다 → 끝난 자리로 옮겨 간다
      expect(l.store.book().ended.map((e) => e.a)).toContain(seat)
      expect([me.in(), ...TICKET_PATHS.map((p) => l.gate.ticket(me.ask(), p)), l.gate.book(me.ask(GRANT_PATH, 'POST')), l.gate.logout(me.ask(), false)]).toEqual([false, null, null, null, null, null, null])
      const old = { ...me.jar }
      const got = keep ? await me.login(PW) : me.link()
      expect(got).toMatchObject({ same: true })
      expect([me.seat(), me.jar.a === old.a, me.jar.b === old.b, l.browser(old).in()]).toEqual([seat, true, false, false])
      // API를 껐다 켠 뒤에도
      const again = lab({ dir: l.dir, t: l.clock.t })
      expect(again.browser(me.jar).seat()).toBe(seat)
    })
  it('A만 · B만 · 다른 자리의 짝: 비밀번호가 맞아도 새 자리이고 까닭을 말하지 않는다', async () => {
    const l = lab()
    await l.setUp()
    const one = l.browser()
    const two = l.browser()
    await one.login(PW, false)
    await two.login(PW, false)
    l.clock.t += BRIEF_MS + 1
    for (const jar of [{ a: one.jar.a }, { b: one.jar.b }, { a: one.jar.a, b: two.jar.b }, { a: two.jar.a, open: one.jar.open, b: newKey() }]) {
      const me = l.browser({ ...jar })
      const got = await me.login(PW)
      expect(got).toMatchObject({ same: false })
      expect([hashOf(one.jar.a!), hashOf(two.jar.a!)]).not.toContain(me.seat())
    }
  })
  it('살아 있는 자리에서 다시 로그인하거나 한 번 주소를 열면 자리도 자리 수도 그대로', async () => {
    const l = lab()
    const me = await l.setUp()
    const [seat, jar] = [me.seat(), { ...me.jar }]
    expect([me.link(), await me.login(PW)]).toMatchObject([{ same: true, alone: false }, { same: true }])
    expect([me.seat(), me.jar, l.store.book().seats.length]).toEqual([seat, jar, 1])
    await me.login(PW, false) // 계속 로그인을 끈다
    expect([me.seat(), l.store.book().seats.length, l.store.book().brief.length]).toEqual([seat, 0, 1])
    await me.login(PW, true)
    expect([me.seat(), l.store.book().seats.length, l.store.book().brief.length]).toEqual([seat, 1, 0])
  })
  it('쿠키를 덮는 새 자리는 옛 줄을 지운다. 끝난 자리는 여덟까지 · 30일', async () => {
    const l = lab()
    const me = await l.setUp()
    delete me.jar.b // 브라우저의 저장소만 지웠다
    await me.login(PW)
    expect(l.store.book().seats.length).toBe(1)
    for (let i = 0; i < 12; i++) await l.browser().login(PW, false)
    l.clock.t += BRIEF_MS + 1
    l.store.update(() => undefined)
    expect([l.store.book().ended.length, l.store.book().brief.length]).toEqual([ENDED_KEEP, 0])
    l.clock.t += SEAT_MS
    l.store.update(() => undefined)
    expect(l.store.book().ended.map((e) => e.a)).toEqual([hashOf(me.jar.a!)])
  })
})

describe('LG12 · LG23 로그아웃 · 다른 브라우저 모두', () => {
  it('로그아웃: 옛 조각 · 표 · 책이 끝나고, 연결이 닫히고, 쿠키를 지우는 머리를 준다. 두고 나가면 되살아나고 아니면 아니다', async () => {
    const l = lab()
    const other = await l.setUp()
    for (const leave of [true, false]) {
      const me = l.browser()
      await me.login(PW)
      const seat = me.seat()!
      let [mine, theirs] = [0, 0]
      l.gate.hold(seat, () => {
        throw new Error('이미 닫힘')
      })
      for (let i = 0; i < 4; i++) l.gate.hold(seat, () => mine++)
      l.gate.hold(other.seat()!, () => theirs++)
      const ticket = l.gate.ticket(me.ask(), '/api/term')!
      const clear = l.gate.logout(me.ask(), leave)!
      expect(clear.every((c) => c.includes('Max-Age=0'))).toBe(true)
      expect(clear.some((c) => c.startsWith(`madeleine-${WEB}=;`))).toBe(!leave)
      expect([me.in(), l.gate.check({ ...me.ask('/api/term'), header: undefined, ticket }), mine, theirs]).toEqual([false, null, 4, 0])
      if (!leave) expect(l.store.book().ended.filter((e) => e.a === seat)).toEqual([])
      await me.login(PW)
      expect(me.seat() === seat).toBe(leave)
    }
  })
  it('쓰지 못하면 로그아웃했다고 하지 않는다', async () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const l = lab()
    const me = await l.setUp()
    chmodSync(l.dir, 0o500)
    try {
      expect(() => l.gate.logout(me.ask(), false)).toThrow()
    } finally {
      chmodSync(l.dir, 0o700)
    }
    expect(me.in()).toBe(true)
  })
  it('저절로 끝난 자리와 물린 자리의 연결은 도는 일이 닫는다. 닫힌 연결은 잊는다', async () => {
    const l = lab()
    const me = await l.setUp()
    const you = l.browser()
    await you.login(PW, false)
    const closed: string[] = []
    l.gate.hold(you.seat()!, () => closed.push('짧은'))
    l.gate.hold(you.seat()!, () => closed.push('떠난'))()
    l.gate.hold(me.seat()!, () => closed.push('긴'))
    l.gate.sweep()
    l.clock.t += BRIEF_MS + 1
    l.gate.sweep()
    expect(closed).toEqual(['짧은'])
    resetAll(keyStore(l.dir, 'author'))
    l.gate.sweep()
    expect(closed).toEqual(['짧은', '긴'])
  })
  it('다른 브라우저 모두 · 비밀번호 바꾸기: 끝난 자리까지 되살아나지 않고, epoch과 이 자리의 연결은 그대로', async () => {
    const l = lab()
    const me = await l.setUp()
    const epoch = l.store.book().epoch
    let mine = 0
    l.gate.hold(me.seat()!, () => mine++)
    for (const by of ['others', 'set'] as const) {
      const you = l.browser()
      await you.login(l.login.isSet() ? PW : '')
      const gone = l.browser()
      await gone.login(PW, false)
      l.gate.logout(gone.ask(), true)
      const seats = [hashOf(you.jar.a!), hashOf(gone.jar.a!)]
      let theirs = 0
      l.gate.hold(you.seat()!, () => theirs++)
      if (by === 'others') expect(l.gate.dropOthers(me.seat()!, true)).toBe(1)
      else expect(await l.login.set(me.ask(), PW, NEXT, true)).toEqual({ cut: 1 })
      expect([you.in(), theirs, me.in(), l.login.isSet()]).toEqual([false, 1, true, true])
      for (const b of [you, gone]) {
        await b.login(by === 'others' ? PW : NEXT)
        expect(b.in()).toBe(true)
        expect(seats).not.toContain(b.seat())
      }
      l.gate.dropOthers(me.seat()!, true)
    }
    expect([l.store.book().epoch === epoch, mine]).toEqual([true, 0])
  })
  it('LG13 모두 무르기: 비밀번호 파일이 없고 옛 비밀번호가 듣지 않는다', async () => {
    const l = lab()
    const me = await l.setUp()
    await l.browser().login(PW, false)
    expect(resetAll(keyStore(l.dir, 'author', l.now))).toMatchObject({ seats: 2, login: true })
    expect([existsSync(loginFile(l.dir, l.site)), me.in(), await l.browser().login(PW), l.store.book().brief]).toEqual([false, false, { no: 'none' }, []])
  })
})

describe('길 (LG3 · LG7 · LG9 · LG15 · LG18)', () => {
  function api(l: Lab, teamOpen = false) {
    const app = new Hono().basePath('/api')
    const assembly = assembler(app)
    app.use('*', async (c, next) => {
      const { method, path } = c.req
      if (!(KEYLESS as readonly string[]).includes(`${method} ${path}`)) {
        const who = l.gate.check({ method, path, cookie: c.req.header('cookie'), header: c.req.header('x-madeleine-key'), auth: c.req.header('authorization') })
        if (!who) return c.json(noKeyBody(l.login), 401)
        if (who.who === 'seat' && who.refresh) c.header('Set-Cookie', who.refresh)
      }
      const door = assembly.doorOf(c)
      if (!door) return c.notFound()
      const denied = 'deny' in door && door.deny({ method, secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') })
      return denied ? c.json({ detail: denied }, 403) : next()
    })
    const part = keyPart(l.gate, l.login, new Set([ORIGIN]), { books: false, teamOpen })
    assembly.mount('열쇠', part, part.open(undefined as never, { id: l.site } as never))
    assembly.seal(KEYLESS)
    const SCREEN = { origin: ORIGIN, 'sec-fetch-site': 'same-origin' }
    return async (method: string, path: string, body?: object, me?: ReturnType<Lab['browser']>, headers: Record<string, string> = SCREEN) => {
      const res = await app.request(`/api${path}`, { method, headers: { ...headers, ...(me && { cookie: me.ask().cookie, ...(me.jar.b && { 'x-madeleine-key': me.jar.b }) }) }, ...(body && { body: JSON.stringify(body) }) })
      const text = await res.text()
      return { status: res.status, text, json: JSON.parse(text || 'null'), cookies: res.headers.getSetCookie(), store: res.headers.get('cache-control') }
    }
  }
  it('다른 Origin · 머리 없음으로 100번: 403이고 세지 않는다. 열쇠 없이 받는 길은 둘', async () => {
    const l = lab()
    await l.setUp()
    const call = api(l)
    for (let i = 0; i < 100; i++) {
      expect((await call('POST', '/key/login', { password: 'x' }, undefined, { origin: 'http://127.0.0.1:9999', 'sec-fetch-site': 'same-site' })).status).toBe(403)
      expect((await call('POST', '/key/login', { password: 'x' }, undefined, {})).status).toBe(403)
    }
    expect((await call('POST', '/key/login', { password: '틀린 비밀번호입니다' })).json).toMatchObject({ no: 'wrong' })
    expect(KEYLESS).toEqual(['POST /api/key/enter', 'POST /api/key/login'])
  })
  it('401은 두 꼴뿐이고, 답에 비밀번호 · 때 · 틀린 수가 없다', async () => {
    const l = lab()
    const call = api(l)
    expect((await call('GET', '/key/login')).json).toEqual({ detail: KEY_REASON })
    expect((await call('POST', '/key/enter', { k: newKey() })).json).toEqual({ detail: KEY_REASON })
    expect(await call('POST', '/key/login', { password: PW })).toMatchObject({ status: 401, json: { no: 'none' } })
    await l.setUp()
    expect((await call('GET', '/key/login')).json).toEqual({ detail: KEY_REASON, login: true })
    expect((await call('POST', '/key/enter', { k: newKey() })).json).toEqual({ detail: KEY_REASON, login: true })
    const bad = await call('POST', '/key/login', { password: `${PW}!` })
    expect([bad.status, bad.text.includes(PW), bad.store]).toEqual([401, false, 'no-store'])
    expect((await call('POST', '/key/login', { password: PW.repeat(400) })).text).not.toContain('파란')
  })
  it('첫 브라우저에만 first. 둘째 · 비밀번호가 있을 때 · 되살린 때에는 없다', async () => {
    const l = lab()
    const call = api(l)
    const enter = () => call('POST', '/key/enter', { k: addOnce(l.store, l.clock.t) })
    expect([(await enter()).json.first, (await enter()).json.first]).toEqual([true, undefined])
    const t = lab({ site: 'team' })
    expect((await api(t)('POST', '/key/enter', { k: addOnce(t.store, t.clock.t) })).json.first).toBe(undefined) // 정할 수 없는 사이트에서는 묻지 않는다
  })
  it('로그인 → 보기 → 로그아웃: 남은 때는 길이로, 다른 자리는 때만, 수명 늘리기 머리가 남지 않는다', async () => {
    const l = lab()
    const first = await l.setUp()
    const call = api(l)
    await call('POST', '/key/login', { password: '틀린 비밀번호입니다' })
    const got = await call('POST', '/key/login', { password: PW, keep: false })
    expect([got.status, got.json, got.cookies.length]).toEqual([200, { b: expect.any(String), left: 43_200 }, 2])
    const me = l.browser()
    for (const c of got.cookies) c.startsWith(openCookieOf(WEB)) ? (me.jar.open = /=([^;]*)/.exec(c)![1]) : (me.jar.a = /=([^;]*)/.exec(c)![1])
    me.jar.b = got.json.b
    const seen = await call('GET', '/key/login', undefined, me)
    expect(seen.json).toEqual({ set: true, allowed: true, byLink: false, keep: false, left: 43_200, missed: 1, others: [{ made: expect.any(Number), used: expect.any(Number) }] })
    expect(seen.text).not.toContain(hashOf(first.jar.a!))
    l.clock.t += 2 * H // 문지기가 수명을 늘리는 때
    const out = await call('POST', '/key/logout', {}, me)
    expect([out.json, out.cookies.length, out.cookies.every((c) => c.includes('Max-Age=0'))]).toEqual([{ ok: true, login: true }, 3, true])
    expect((await call('POST', '/key/logout', {}, me)).status).toBe(401)
    expect((await call('POST', '/key/logout/others', {}, first)).json).toEqual({ cut: 0 })
  })
  it('에이전트 열쇠로는 어느 것도 열리지 않는다. 다른 사이트의 요청도', async () => {
    const l = lab({ site: 'team' })
    const me = l.browser()
    me.link()
    const call = api(l, true)
    const auth = { authorization: `Bearer ${(JSON.parse(readFileSync(agentFile(l.dir, 'team'), 'utf8')) as { key: string }).key}` }
    for (const [m, p] of [['GET', '/key/login'], ['POST', '/key/login/set'], ['POST', '/key/login/remove'], ['POST', '/key/logout'], ['POST', '/key/logout/others']]) {
      expect((await call(m, p, m === 'POST' ? { password: PW } : undefined, undefined, auth)).status, p).toBe(403)
      expect((await call(m, p, m === 'POST' ? { password: PW } : undefined, me, { origin: 'https://example.com', 'sec-fetch-site': 'cross-site' })).status, p).toBe(403)
    }
    expect(l.login.isSet()).toBe(false)
  })
  it('개발 사이트: MADELEINE_KEYS_DIR를 준 때만 정한다. 보기는 되고 allowed가 거짓', async () => {
    const l = lab({ site: 'team' })
    const me = l.browser()
    me.link()
    const shut = await api(l)('POST', '/key/login/set', { password: PW }, me)
    expect([shut.status, shut.json.detail, l.login.isSet()]).toEqual([403, LOGIN_TEAM_REASON, false])
    expect((await api(l)('GET', '/key/login', undefined, me)).json).toMatchObject({ set: false, allowed: false, byLink: true, keep: true, others: [] })
    expect((await api(l, true)('POST', '/key/login/set', { password: PW }, me)).json).toEqual({ cut: 0 })
  })
  // 진짜 화면의 열쇠 다루기 + 진짜 길: 쿠키만 여기서 나른다
  function screen(l: Lab, me: ReturnType<Lab['browser']>) {
    const call = api(l)
    const store = new Map([[KEY_STORE, me.jar.b!]])
    const did: string[] = []
    const client = createKeyClient({
      fetch: (async (url: string, init?: RequestInit) => {
        const key = new Headers(init?.headers).get('x-madeleine-key')
        const got = await call(init?.method ?? 'GET', String(url).slice(4), init?.body ? JSON.parse(String(init.body)) : undefined, undefined, { origin: ORIGIN, 'sec-fetch-site': 'same-origin', cookie: me.ask().cookie, ...(key && { 'x-madeleine-key': key }) })
        return new Response(got.text, { status: got.status })
      }) as typeof fetch,
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
      location: { hash: '', pathname: '/', search: '', hostname: '127.0.0.1', origin: ORIGIN },
      replace: () => undefined,
      onMissing: (why, login) => did.push(`${why}:${login}`),
      reload: () => did.push('새로 읽음'),
    })
    client.boot()
    const post = async (path: string, body: object) => {
      const r = await client.fetch(`/api/key/${path}`, { method: 'POST', body: JSON.stringify(body) })
      return [r.status, ((await r.json()) as { no?: string }).no]
    }
    return { client, did, store, post }
  }
  it('바꾸기 · 지우기에서 지금 비밀번호를 틀려도 그 탭은 막히지 않는다 (진짜 화면의 열쇠 + 진짜 길)', async () => {
    const l = lab()
    const me = await l.setUp()
    const s = screen(l, me)
    expect([await s.post('login/set', { old: '틀린 비밀번호입니다', password: NEXT }), await s.post('login/remove', { old: '틀린 비밀번호입니다' }), await s.post('login/set', { password: NEXT })]).toEqual([[403, 'wrong'], [403, 'wrong'], [409, 'ask']])
    expect([s.client.blocked(), s.did, s.store.has(KEY_STORE), s.store.has(KEY_OLD)]).toEqual([false, [], true, false])
    expect(await s.post('login/remove', { old: PW, others: false })).toEqual([200, undefined])
    expect([await s.post('login/remove', { old: PW }), s.client.blocked()]).toEqual([[409, 'none'], false])
  })
  it('로그아웃한 탭의 판은 비밀번호를 정한 앱이면 폼이다 — 새로 읽기를 취소해도 들어올 길이 있다', async () => {
    const l = lab()
    const s = screen(l, await l.setUp())
    await s.client.logout(false)
    expect(s.did).toEqual(['out:true', '새로 읽음'])
    const bare = lab()
    const me = bare.browser()
    me.link()
    const t = screen(bare, me)
    await t.client.logout(false)
    expect(t.did).toEqual(['out:false', '새로 읽음'])
  })
  it('한글 128자 둘이 바꾸는 길에 들어간다', async () => {
    const l = lab()
    const long = '가나'.repeat(63) + '다라'
    const me = await l.setUp(long)
    expect((await api(l)('POST', '/key/login/set', { old: long, password: '마바'.repeat(63) + '사아', others: false }, me)).json).toEqual({ cut: 0 })
  })
})
