// 한 번 쓰는 열쇠의 판정 (docs/security/security-local-key.md 7절). 문지기(server.ts)가 Host 다음에 부르고, 웹 터미널(terminal.ts)이 연결을 받기 전에 부른다.
// 누가 들어오나:
//   자리   = 브라우저 하나. 쿠키 조각 A(HttpOnly) + 머리 조각 B(x-madeleine-key) — 둘이 같은 자리의 것일 때만 (KEY6 · KEY7)
//   에이전트 = Authorization: Bearer <에이전트 열쇠>. 브라우저 머리(Origin · Sec-Fetch-Site)를 함께 실으면 받지 않는다 — 이 화면에서만 여는 문이 열리지 않게 (KEY13)
//   재생기 = Authorization: Bearer <재생기 열쇠>. POST /api/voice/cue와 GET /api/voice/stream만 (정할 것 9)
//   책     = 여기 들어오는 것이 아니다. 자리가 책 쿠키를 받아 가고(book), 보는 것은 화면 서버다 — 이 문지기는 책의 해시를 보지 않는다 (docs/security/security-book-reading.md BK18)
//   표     = ?t=<표> + 쿠키 조각 A. SSE · WebSocket의 길 하나에 30초 · 한 번 (KEY8)
// 열쇠 없이 받는 길은 POST /api/key/enter와 /api/key/login 둘 (KEYLESS — assemble.ts의 seal이 본다)
// 자리는 셋 가운데 하나에 있다 (docs/security/security-login.md 10절):
//   seats = 계속 로그인. 30일 안 쓰면 끝난다
//   brief = `계속 로그인`을 끄고 들어온 자리. 로그인한 지 12시간이면 끝나고, 브라우저를 닫으면 사라지는 쿠키(madeleine-<번호>-open)가 함께 있어야 열린다
//   ended = 저절로 끝났거나 두고 나간 자리. 아무것도 열지 못한다. 같은 브라우저(A와 B)가 돌아오면 같은 A로 되살린다 → 그 브라우저가 연 터미널에 다시 붙는다
import { BOOK_KEEP, BRIEF_MS, bookCookieOf, briefLive, cookieValues, hashOf, KEY_SHAPE, keyStore, newKey, ONCE_MS, sameHash, SEAT_MS, seatLive, settle, TOUCH_MS, ensureNamedKeys, type Brief, type KeyBook, type KeyStore, type Seat, type SiteId } from './key-store.ts'

export const KEY_HEADER = 'x-madeleine-key'
export const KEYLESS = ['POST /api/key/enter', 'POST /api/key/login'] as const
export const TICKET_PATHS = ['/api/term', '/api/voice/stream', '/api/agents/stream', '/api/home/stream'] as const
export const VOICE_ROUTES = ['POST /api/voice/cue', 'GET /api/voice/stream'] as const
export const TICKET_MS = 30_000
export const LINK_MS = 10 * 60 * 1000 // 한 번 주소로 들어온 자리가 옛 비밀번호 없이 새로 정할 수 있는 때 (한 번 — security-login.md 3절 7)
export const SWEEP_MS = 5000 // 끝난 자리의 열린 연결을 닫으러 도는 사이 (LG12: 10초 안)
export const LEFT_HEADER = 'x-madeleine-left' // 짧은 자리의 답에만: 끝날 때까지 남은 초. 때를 주지 않는 까닭: 두 시계가 어긋날 수 있다 (LG25)

// 열쇠가 없거나 틀렸을 때의 답 (KEY11): 늘 같은 한 줄. 길 이름 · 자료 · 무엇이 틀렸는지를 싣지 않는다
export const KEY_REASON = '열쇠가 없거나 맞지 않는다'
export const AGENT_BROWSER_REASON = '에이전트 열쇠는 브라우저 머리(Origin · Sec-Fetch-Site)와 함께 받지 않는다'

export const cookieNameOf = (webPort: number) => `madeleine-${webPort}`
export const openCookieOf = (webPort: number) => `madeleine-${webPort}-open`

// pnpm api가 부를 수 있는 길: /api/ 아래의 길과 물음만. 다른 집 · 다른 번호로 보낼 수 있는 꼴(//, ://, \, 빈칸)은 받지 않는다 (KEY13)
const CALL_PATH = /^\/api\/[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*$/
export const callPathOk = (path: string) => CALL_PATH.test(path) && !path.includes('//') && !path.includes('/../') && !path.endsWith('/..')

export type KeyAsk = { method: string; path: string; cookie?: string; header?: string; auth?: string; ticket?: string }
export type Who = { who: 'seat'; refresh: string | null; left?: number } | { who: 'agent' } | { who: 'voice' } | { who: 'ticket'; seat: string } // seat = 그 표를 받은 자리 (조각 A의 해시). 답 · 기록에 싣지 않는다

// 들어오려는 브라우저가 가진 것. was = 화면이 갖고 있던 조각 B(끝난 자리의 것이어도). keep = 계속 로그인 (없으면 있던 그대로, 새 자리면 켠 것)
export type Came = { cookie?: string; was?: unknown; keep?: boolean }
// b = 조각 B. same = 있던 자리 그대로다(터미널이 이어진다). alone = 이 자리 하나뿐이고 지금 새로 생겼다. left = 짧은 자리의 남은 때(ms)
export type LetIn = { setCookie: string; more: string[]; b: string; same: boolean; alone: boolean; left?: number }

export type KeyGate = ReturnType<typeof keyGate>

// 판정. store = 이 사이트의 열쇠 책, webPort = 쿠키 이름의 번호, now = 시계 (시험은 지어낸 시계)
export function keyGate({ store, webPort, now = Date.now }: { store: KeyStore; webPort: number; now?: () => number }) {
  const cookie = cookieNameOf(webPort)
  // 켤 때 만든 한 번 주소는 메모리에만 (값은 IPC나 터미널 한 줄로만 나간다). epoch이 바뀌면(pnpm key --reset) 버린다
  const memOnce = new Map<string, { until: number; epoch: string }>()
  const tickets = new Map<string, { path: string; seat: string; until: number; epoch: string }>()

  const openCookie = openCookieOf(webPort)
  const links = new Map<string, number>() // 한 번 주소로 들어온 자리(A의 해시) → 언제까지 (메모리에만)
  const held = new Map<string, Set<() => void>>() // 자리마다 열린 연결을 닫는 일
  let sweeping: NodeJS.Timeout | undefined // 열린 연결이 있는 동안만 돈다

  const hashesIn = (cookies: string | undefined, name: string) => cookieValues(cookies, name).filter((v) => KEY_SHAPE.test(v)).map(hashOf)
  const among = (h: string, all: string[]) => all.some((x) => sameHash(x, h))
  const liveIn = (book: KeyBook, t: number): (Seat | Brief)[] => [...book.seats.filter((s) => seatLive(s, t)), ...book.brief.filter((s) => briefLive(s, t))]
  // 이 쿠키로 열려 있는 자리. 짧은 자리는 브라우저를 닫으면 사라지는 쿠키까지 있어야 한다 (LG21)
  const seatOfA = (cookies: string | undefined): (Seat | Brief)[] => {
    const a = hashesIn(cookies, cookie)
    if (!a.length) return []
    const c = hashesIn(cookies, openCookie)
    return liveIn(store.book(), now()).filter((s) => among(s.a, a) && (!('c' in s) || among(s.c, c)))
  }

  const setCookie = (a: string) => `${cookie}=${a}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SEAT_MS / 1000)}`
  const setOpen = (c: string) => `${openCookie}=${c}; Path=/api; HttpOnly; SameSite=Strict` // 수명을 적지 않는다
  const gone = (name: string, path: string) => `${name}=; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=0`

  // 끊는다: 그 자리의 표와 연결. 닫는 일 하나가 던져도 나머지는 닫는다
  function cut(seats: Iterable<string>) {
    for (const seat of seats) {
      links.delete(seat)
      for (const [k, t] of tickets) if (t.seat === seat) tickets.delete(k)
      const all = [...(held.get(seat) ?? [])]
      held.delete(seat)
      for (const close of all)
        try {
          close()
        } catch {
          // 이미 닫힌 연결
        }
    }
  }
  // 저절로 끝났거나(12시간 · 30일) 물린 자리의 연결을 닫는다
  function sweep() {
    if (!held.size) {
      clearInterval(sweeping)
      sweeping = undefined
      return
    }
    let live: Set<string>
    try {
      live = new Set(liveIn(store.book(), now()).map((s) => s.a))
    } catch {
      return // 책을 읽지 못했다 — 다음에 다시
    }
    cut([...held.keys()].filter((a) => !live.has(a)))
  }

  // 자리: A와 B가 같은 자리. 한 시간에 한 번 "쓴 때"를 적고 쿠키 수명을 늘린다
  function seatOf(ask: KeyAsk): Who | null {
    const b = ask.header?.trim()
    if (!b || !KEY_SHAPE.test(b)) return null
    const hb = hashOf(b)
    const seat = seatOfA(ask.cookie).find((s) => sameHash(hb, s.b))
    if (!seat) return null
    const left = 'c' in seat ? { left: seat.made + BRIEF_MS - now() } : null
    let refresh: string | null = null
    if (now() - seat.used > TOUCH_MS) {
      const a = cookieValues(ask.cookie, cookie).find((v) => KEY_SHAPE.test(v) && sameHash(hashOf(v), seat.a))!
      try {
        store.update((book) => {
          for (const s of [...book.seats, ...book.brief]) if (s.a === seat.a) s.used = now()
        })
        refresh = setCookie(a)
      } catch {
        // 적지 못해도 들인다 — 다음 요청이 다시 적어 본다
      }
    }
    return { who: 'seat', refresh, ...left }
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
    return seatOfA(ask.cookie).find((s) => sameHash(hashOf(ask.header!.trim()), s.b))?.a ?? null
  }

  function ticketOf(ask: KeyAsk): Who | null {
    if (ask.method !== 'GET' || !ask.ticket || !KEY_SHAPE.test(ask.ticket) || !(TICKET_PATHS as readonly string[]).includes(ask.path)) return null
    const h = hashOf(ask.ticket)
    const t = tickets.get(h)
    if (!t) return null
    tickets.delete(h) // 한 번 — 길이 틀려도 그 표는 끝난다
    if (t.path !== ask.path || t.until < now() || t.epoch !== store.book().epoch) return null
    return seatOfA(ask.cookie).some((s) => s.a === t.seat) ? { who: 'ticket', seat: t.seat } : null
  }

  // 한 번 주소나 비밀번호가 맞은 브라우저를 들인다 (LG19 ~ LG22). ok = 잠금 안에서 한 번 더 보는 것 (그사이 바뀌었으면 아무것도 하지 않고 null)
  //   A와 B가 살아 있는 자리의 것 → 그 자리 그대로. 짧은 자리면 시작 때를 새로 적는다(늘리기)
  //   A와 B가 끝난 자리의 것, 또는 브라우저를 닫았다 연 짧은 자리의 것 → 같은 A, 새 B
  //   나머지 → 새 자리. 까닭은 말하지 않는다. 쿠키를 덮으므로 그 쿠키로 들어와 있던 옛 줄은 지운다
  function letIn(came: Came, ok: (book: KeyBook) => boolean = () => true): LetIn | null {
    const was = typeof came.was === 'string' && KEY_SHAPE.test(came.was) ? came.was : null
    const aValues = cookieValues(came.cookie, cookie).filter((v) => KEY_SHAPE.test(v))
    const cHashes = hashesIn(came.cookie, openCookie)
    let got: LetIn | null = null
    const lost: string[] = []
    store.update((book) => {
      if (!ok(book)) return
      const t = now()
      Object.assign(book, settle(book, t))
      const hb = was && hashOf(was)
      const pair = (s: { a: string; b: string }) => hb !== null && sameHash(hb, s.b) && aValues.some((v) => sameHash(hashOf(v), s.a))
      const old = [...book.seats, ...book.brief].find(pair) ?? null
      const back = old ? null : (book.ended.find(pair) ?? null)
      const short = old !== null && 'c' in old
      const open = !old || !short || among((old as Brief).c, cHashes) // 그 자리가 지금 열려 있나
      const a = old || back ? aValues.find((v) => sameHash(hashOf(v), (old ?? back)!.a))! : newKey()
      const b = old && open ? was! : newKey()
      const brief = came.keep === undefined ? short : !came.keep
      const c = brief && !(short && open) ? newKey() : null
      const ha = hashOf(a)
      // 긴 자리가 짧은 자리로 바뀌면 앞서 준 30일짜리 책 쿠키를 버린다 (LG11 · LG21)
      const row: Seat = { a: ha, b: hashOf(b), made: brief ? t : (old?.made ?? t), used: t, ...(old && open && old.books && (short || !brief) && { books: old.books }) }
      const mine = (s: { a: string }) => s.a === ha
      const over = (s: { a: string }) => aValues.some((v) => sameHash(hashOf(v), s.a)) // 이 답의 쿠키가 덮는다
      lost.push(...[...book.seats, ...book.brief].filter((s) => over(s) && !mine(s)).map((s) => s.a))
      const rest = (s: { a: string }) => !mine(s) && !over(s)
      book.seats = book.seats.filter(rest)
      book.brief = book.brief.filter(rest)
      book.ended = book.ended.filter(rest)
      if (brief) book.brief.push({ ...row, c: c ? hashOf(c) : (old as Brief).c })
      else book.seats.push(row)
      got = {
        setCookie: setCookie(a),
        more: c ? [setOpen(c)] : [],
        b,
        same: Boolean(old || back),
        alone: !old && !back && book.seats.length + book.brief.length === 1,
        ...(brief && { left: BRIEF_MS }),
      }
    })
    cut(lost)
    return got
  }

  return {
    cookie,
    seatIn,
    letIn,
    // 들일 수 있으면 누구인지, 아니면 null. 틀린 값을 세거나 잠그지 않는다 (KEY17)
    check(ask: KeyAsk): Who | null {
      if (ask.auth !== undefined) return bearerOf(ask)
      return seatOf(ask) ?? ticketOf(ask)
    },

    // 켤 때 한 번: 에이전트 · 재생기 열쇠 파일을 맞추고, 한 번 주소 하나를 메모리에 만든다. 돌려주는 값 = 그 주소의 #k= 뒤
    // once = 거짓이면 만들지 않는다 (비밀번호를 정했을 때 — LG17)
    boot({ agent, voice }: { agent: boolean; voice: boolean }, once = true): string {
      ensureNamedKeys(store, { agent, voice })
      if (!once) return ''
      const value = newKey()
      memOnce.set(hashOf(value), { until: now() + ONCE_MS, epoch: store.book().epoch })
      return value
    },

    // 한 번 주소를 자리 열쇠로 바꾼다 (KEY4). 맞는 값은 쓰는 순간 지우고, 틀린 값은 아무것도 지우지 않는다. 돌려주는 것: 쿠키 머리와 조각 B
    // 끝난 자리는 비밀번호와 같게 되살린다 (LG22). 이 자리는 10분 동안 한 번, 옛 비밀번호 없이 새로 정할 수 있다
    enter(value: unknown, came: Came = {}): LetIn | null {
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
      const got = letIn(came, (book) => {
        if (!inFile) return true
        const left = book.once.filter((o) => !sameHash(o.h, h))
        const there = left.length < book.once.length // 두 창이 함께 냈으면 하나만
        book.once = left
        return there
      })
      if (got) links.set(hashOf(/=([^;]*)/.exec(got.setCookie)![1]), t + LINK_MS)
      return got
    },

    // 한 번 주소로 들어온 지 10분 안인 자리인가. use = 그 한 번을 쓴다
    byLink(seat: string, use = false): boolean {
      const until = links.get(seat)
      if (use || (until !== undefined && until < now())) links.delete(seat)
      return until !== undefined && until >= now()
    },

    // 자리에 묶인 연결을 적는다. 자리가 끝나면 close를 한 번 부른다. 돌려주는 것 = 연결이 스스로 닫혔을 때 부를 것
    hold(seat: string, close: () => void): () => void {
      const all = held.get(seat) ?? new Set()
      held.set(seat, all.add(close))
      sweeping ??= setInterval(sweep, SWEEP_MS).unref()
      return () => {
        all.delete(close)
        if (!all.size && held.get(seat) === all) held.delete(seat)
      }
    },
    sweep,

    // 이 브라우저만 나간다 (LG12). leave = 터미널을 두고 나간다: 끝난 자리로 옮겨 두어 이 브라우저로 다시 로그인하면 이어진다.
    // 파일에 쓰지 못하면 던진다 — 나갔다고 하지 않는다. 돌려주는 것 = 쿠키를 지우는 머리들
    logout(ask: KeyAsk, leave: boolean): string[] | null {
      const seat = seatIn(ask)
      if (seat === null) return null
      store.update((book) => {
        const row = [...book.seats, ...book.brief].find((s) => s.a === seat)
        book.seats = book.seats.filter((s) => s.a !== seat)
        book.brief = book.brief.filter((s) => s.a !== seat)
        if (leave && row) book.ended.push({ a: row.a, b: row.b, at: now() })
      })
      cut([seat])
      return [...(leave ? [] : [gone(cookie, '/api')]), gone(openCookie, '/api'), gone(bookCookieOf(webPort), '/docs/books')]
    },

    // 다른 자리를 모두 끊는다. 끝난 자리도 지워 되살아나지 않게 한다 (LG23). epoch은 그대로 — 바꾸면 이 브라우저의 터미널까지 끝난다.
    // act = 같은 잠금 안에서 함께 할 일(비밀번호 고치기). 거짓이면 그만둔다. 돌려주는 것 = 끊은 수, 이 자리가 그사이 끝났거나 그만뒀으면 null
    dropOthers(mine: string, others: boolean, act: (book: KeyBook) => boolean = () => true): number | null {
      let lost: string[] | null = null
      store.update((book) => {
        const all = liveIn(book, now())
        if (!all.some((s) => s.a === mine) || !act(book)) return
        lost = others ? all.filter((s) => s.a !== mine).map((s) => s.a) : []
        if (!others) return
        book.seats = book.seats.filter((s) => s.a === mine)
        book.brief = book.brief.filter((s) => s.a === mine)
        book.ended = []
      })
      if (lost === null) return null
      cut(lost)
      return (lost as string[]).length
    },

    // 지금 로그인해 있는 자리인가를 한 번에 볼 것 (열린 터미널의 목록)
    liveSeats: (): Set<string> => new Set(liveIn(store.book(), now()).map((s) => s.a)),

    // `로그인` 화면이 보일 것. 다른 자리는 수와 때만 — 해시를 주지 않는다 (LG9)
    seats(ask: KeyAsk): { keep: boolean; left?: number; others: { made: number; used: number }[] } | null {
      const mine = seatIn(ask)
      if (mine === null) return null
      const all = liveIn(store.book(), now())
      const me = all.find((s) => s.a === mine)!
      const others = all.filter((s) => s.a !== mine).sort((x, y) => y.used - x.used)
      return { keep: !('c' in me), ...('c' in me && { left: me.made + BRIEF_MS - now() }), others: others.map(({ made, used }) => ({ made, used })) }
    },

    // 책 쿠키 (BK18-1 ~ 3): 자리만 받는다. 새 값이고, 파일에는 그 자리의 줄에 해시만. 돌려주는 것 = 쿠키 머리
    book(ask: KeyAsk): string | null {
      const seat = seatIn(ask)
      if (seat === null) return null
      const value = newKey()
      let kept: Seat | null = null // 그 사이에 물렀으면 자리가 없다
      store.update((book) => {
        for (const s of [...book.seats, ...book.brief])
          if (s.a === seat) {
            s.books = [...(s.books ?? []), { h: hashOf(value), made: now() }].slice(-BOOK_KEEP)
            kept = s
          }
      })
      // 짧은 자리의 책 쿠키에는 수명을 적지 않는다 (LG11)
      return kept ? `${bookCookieOf(webPort)}=${value}; Path=/docs/books; HttpOnly; SameSite=Strict${'c' in kept ? '' : `; Max-Age=${Math.floor(SEAT_MS / 1000)}`}` : null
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
