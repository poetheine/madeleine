// 한 번 쓰는 열쇠의 판정 (docs/security/security-local-key.md 7절). 문지기(server.ts)가 Host 다음에 부르고, 웹 터미널(terminal.ts)이 연결을 받기 전에 부른다.
// 누가 들어오나:
//   자리   = 브라우저 하나. 쿠키 조각 A(HttpOnly) + 머리 조각 B(x-madeleine-key) — 둘이 같은 자리의 것일 때만 (KEY6 · KEY7)
//   에이전트 = Authorization: Bearer <에이전트 열쇠>. 브라우저 머리(Origin · Sec-Fetch-Site)를 함께 실으면 받지 않는다 — 이 화면에서만 여는 문이 열리지 않게 (KEY13)
//   재생기 = Authorization: Bearer <재생기 열쇠>. POST /api/voice/cue와 GET /api/voice/stream만 (정할 것 9)
//   책     = 여기 들어오는 것이 아니다. 자리가 책 쿠키를 받아 가고(book), 보는 것은 화면 서버다 — 이 문지기는 책의 해시를 보지 않는다 (docs/security/security-book-reading.md BK18)
//   표     = ?t=<표> + 쿠키 조각 A. SSE · WebSocket의 길 하나에 30초 · 한 번 (KEY8)
// 열쇠 없이 받는 길은 POST /api/key/enter 하나 (KEYLESS — assemble.ts의 seal이 본다)
import { BOOK_KEEP, bookCookieOf, cookieValues, hashOf, KEY_SHAPE, keyStore, newKey, ONCE_MS, sameHash, SEAT_MS, TOUCH_MS, ensureNamedKeys, type KeyStore, type Seat, type SiteId } from './key-store.ts'

export const KEY_HEADER = 'x-madeleine-key'
export const KEYLESS = ['POST /api/key/enter'] as const
export const TICKET_PATHS = ['/api/term', '/api/voice/stream', '/api/agents/stream', '/api/home/stream'] as const
export const VOICE_ROUTES = ['POST /api/voice/cue', 'GET /api/voice/stream'] as const
export const TICKET_MS = 30_000

// 열쇠가 없거나 틀렸을 때의 답 (KEY11): 늘 같은 한 줄. 길 이름 · 자료 · 무엇이 틀렸는지를 싣지 않는다
export const KEY_REASON = '열쇠가 없거나 맞지 않는다'
export const AGENT_BROWSER_REASON = '에이전트 열쇠는 브라우저 머리(Origin · Sec-Fetch-Site)와 함께 받지 않는다'

export const cookieNameOf = (webPort: number) => `madeleine-${webPort}`

// pnpm api가 부를 수 있는 길: /api/ 아래의 길과 물음만. 다른 집 · 다른 번호로 보낼 수 있는 꼴(//, ://, \, 빈칸)은 받지 않는다 (KEY13)
const CALL_PATH = /^\/api\/[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*$/
export const callPathOk = (path: string) => CALL_PATH.test(path) && !path.includes('//') && !path.includes('/../') && !path.endsWith('/..')

export type KeyAsk = { method: string; path: string; cookie?: string; header?: string; auth?: string; ticket?: string }
export type Who = { who: 'seat'; refresh: string | null } | { who: 'agent' } | { who: 'voice' } | { who: 'ticket'; seat: string } // seat = 그 표를 받은 자리 (조각 A의 해시). 답 · 기록에 싣지 않는다

export type KeyGate = ReturnType<typeof keyGate>

// 판정. store = 이 사이트의 열쇠 책, webPort = 쿠키 이름의 번호, now = 시계 (시험은 지어낸 시계)
export function keyGate({ store, webPort, now = Date.now }: { store: KeyStore; webPort: number; now?: () => number }) {
  const cookie = cookieNameOf(webPort)
  // 켤 때 만든 한 번 주소는 메모리에만 (값은 IPC나 터미널 한 줄로만 나간다). epoch이 바뀌면(pnpm key --reset) 버린다
  const memOnce = new Map<string, { until: number; epoch: string }>()
  const tickets = new Map<string, { path: string; seat: string; until: number; epoch: string }>()

  const liveSeats = () => store.book().seats.filter((s) => now() - s.used <= SEAT_MS)
  const seatOfA = (values: string[]): Seat[] => {
    const hashes = values.filter((v) => KEY_SHAPE.test(v)).map(hashOf)
    return liveSeats().filter((s) => hashes.some((h) => sameHash(h, s.a)))
  }

  const setCookie = (a: string) => `${cookie}=${a}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SEAT_MS / 1000)}`

  // 자리: A와 B가 같은 자리. 한 시간에 한 번 "쓴 때"를 적고 쿠키 수명을 늘린다
  function seatOf(ask: KeyAsk): Who | null {
    const b = ask.header?.trim()
    if (!b || !KEY_SHAPE.test(b)) return null
    const hb = hashOf(b)
    const aValues = cookieValues(ask.cookie, cookie)
    const seat = seatOfA(aValues).find((s) => sameHash(hb, s.b))
    if (!seat) return null
    let refresh: string | null = null
    if (now() - seat.used > TOUCH_MS) {
      const a = aValues.find((v) => KEY_SHAPE.test(v) && sameHash(hashOf(v), seat.a))!
      try {
        store.update((book) => {
          for (const s of book.seats) if (s.a === seat.a) s.used = now()
        })
        refresh = setCookie(a)
      } catch {
        // 적지 못해도 들인다 — 다음 요청이 다시 적어 본다
      }
    }
    return { who: 'seat', refresh }
  }

  function bearerOf(ask: KeyAsk): Who | null {
    const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(ask.auth?.trim() ?? '')
    if (!m) return null
    const h = hashOf(m[1])
    const book = store.book()
    if (book.agent && sameHash(h, book.agent)) return { who: 'agent' }
    if (book.voice && sameHash(h, book.voice) && (VOICE_ROUTES as readonly string[]).includes(`${ask.method} ${ask.path}`)) return { who: 'voice' }
    return null
  }

  // 이 요청의 자리. A와 B가 다 맞을 때만
  const seatIn = (ask: KeyAsk): string | null => {
    if (seatOf(ask)?.who !== 'seat') return null
    return seatOfA(cookieValues(ask.cookie, cookie)).find((s) => sameHash(hashOf(ask.header!.trim()), s.b))?.a ?? null
  }

  function ticketOf(ask: KeyAsk): Who | null {
    if (ask.method !== 'GET' || !ask.ticket || !KEY_SHAPE.test(ask.ticket) || !(TICKET_PATHS as readonly string[]).includes(ask.path)) return null
    const h = hashOf(ask.ticket)
    const t = tickets.get(h)
    if (!t) return null
    tickets.delete(h) // 한 번 — 길이 틀려도 그 표는 끝난다
    if (t.path !== ask.path || t.until < now() || t.epoch !== store.book().epoch) return null
    return seatOfA(cookieValues(ask.cookie, cookie)).some((s) => s.a === t.seat) ? { who: 'ticket', seat: t.seat } : null
  }

  return {
    cookie,
    seatIn,
    // 들일 수 있으면 누구인지, 아니면 null. 틀린 값을 세거나 잠그지 않는다 (KEY17)
    check(ask: KeyAsk): Who | null {
      if (ask.auth !== undefined) return bearerOf(ask)
      return seatOf(ask) ?? ticketOf(ask)
    },

    // 켤 때 한 번: 에이전트 · 재생기 열쇠 파일을 맞추고, 한 번 주소 하나를 메모리에 만든다. 돌려주는 값 = 그 주소의 #k= 뒤
    boot({ agent, voice }: { agent: boolean; voice: boolean }): string {
      ensureNamedKeys(store, { agent, voice })
      const value = newKey()
      memOnce.set(hashOf(value), { until: now() + ONCE_MS, epoch: store.book().epoch })
      return value
    },

    // 한 번 주소를 자리 열쇠로 바꾼다 (KEY4). 맞는 값은 쓰는 순간 지우고, 틀린 값은 아무것도 지우지 않는다. 돌려주는 것: 쿠키 머리와 조각 B
    enter(value: unknown): { setCookie: string; b: string } | null {
      if (typeof value !== 'string' || !KEY_SHAPE.test(value)) return null
      const h = hashOf(value)
      const t = now()
      const epoch = store.book().epoch
      let hit = false
      for (const [k, o] of memOnce) {
        if (o.until < t || o.epoch !== epoch) memOnce.delete(k)
        else if (sameHash(k, h)) {
          memOnce.delete(k)
          hit = true
        }
      }
      const inFile = !hit && store.book().once.some((o) => o.until >= t && sameHash(o.h, h))
      if (!hit && !inFile) return null
      const a = newKey()
      const b = newKey()
      store.update((book) => {
        if (inFile) book.once = book.once.filter((o) => !sameHash(o.h, h))
        book.seats.push({ a: hashOf(a), b: hashOf(b), made: t, used: t })
      })
      return { setCookie: setCookie(a), b }
    },

    // 책 쿠키 (BK18-1 ~ 3): 자리만 받는다. 새 값이고, 파일에는 그 자리의 줄에 해시만. 돌려주는 것 = 쿠키 머리
    book(ask: KeyAsk): string | null {
      const seat = seatIn(ask)
      if (seat === null) return null
      const value = newKey()
      let kept = false // 그 사이에 물렀으면 자리가 없다
      store.update((book) => {
        for (const s of book.seats)
          if (s.a === seat) {
            s.books = [...(s.books ?? []), { h: hashOf(value), made: now() }].slice(-BOOK_KEEP)
            kept = true
          }
      })
      return kept ? `${bookCookieOf(webPort)}=${value}; Path=/docs/books; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SEAT_MS / 1000)}` : null
    },

    // 자리를 가진 요청만 표를 받는다 (에이전트 · 재생기는 받지 않는다)
    ticket(ask: KeyAsk, path: unknown): string | null {
      if (typeof path !== 'string' || !(TICKET_PATHS as readonly string[]).includes(path)) return null
      const seat = seatIn(ask)
      if (seat === null) return null
      const t = now()
      for (const [k, v] of tickets) if (v.until < t) tickets.delete(k)
      const value = newKey()
      tickets.set(hashOf(value), { path, seat, until: t + TICKET_MS, epoch: store.book().epoch })
      return value
    },
  }
}

export { keyStore, type SiteId }
