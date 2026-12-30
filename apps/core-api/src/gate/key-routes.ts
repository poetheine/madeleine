// 열쇠의 길 (한 번 주소 · 표는 docs/security/security-local-key.md 4-1 · 4-3, 로그인은 docs/security/security-login.md). 문이 길 안에 있는 셋은 assemble.ts INSIDE_ROUTES에 박혀 있다 — DB에 쓰지 않으므로 개발 사이트의 읽기 전용 막이를 건너뛴다.
//   POST /api/key/enter   한 번 주소의 값 → 자리 열쇠(쿠키 조각 A + 조각 B). 이 화면에서 보낸 것만 (Sec-Fetch-Site: same-origin + 목록 안의 Origin)
//   POST /api/key/login   비밀번호 → 자리 열쇠. 열쇠 없이 받는 길은 enter와 이것 둘뿐이고 문도 같다. 늘리기도 이 길이다 (LG25)
//   POST /api/key/ticket  자리 열쇠를 다 실은 요청 → SSE · WebSocket 길 하나의 30초 표
//   POST /api/key/book    자리 열쇠를 다 실은 요청 → 책 쿠키 (docs/security/security-book-reading.md BK18-1). 이 화면에서만, 개발 사이트는 닫힘, 책이 없는 공개판에는 걸지 않는다
//   GET  /api/key/login   `로그인` 화면이 보일 것. 에이전트 · 재생기 열쇠에는 닫힌다
//   POST /api/key/login/set · remove   비밀번호 정하기 · 바꾸기 · 지우기 (LG8)
//   POST /api/key/logout · /api/key/logout/others   이 브라우저 · 다른 브라우저 모두
// 비밀번호와 본문은 답 · 오류 · 기록에 싣지 않는다 (LG15)
import { PUBLIC } from '@madeleine/db/user-folder'
import type { Context } from 'hono'
import { readCapped, type Ask, type OpenPart, type Part, type Road } from '@madeleine/gate'
import { KEY_HEADER, KEY_REASON, TICKET_PATHS, type KeyGate, type LetIn } from './key.ts'
import type { LoginGate, No } from './login.ts'
import { strictDenyReason } from './same-screen.ts'

export const TICKET_SEAT_REASON = '표는 브라우저의 자리 열쇠로만 받는다'
export const BOOK_SEAT_REASON = '책은 브라우저의 자리 열쇠로만 연다'
export const BOOK_TEAM_REASON = '책의 열쇠는 쓰는 사이트에서만 준다 — 개발 사이트에는 책이 없다'
export const TICKET_PATH_REASON = `표는 ${TICKET_PATHS.join(' · ')}에만 준다`
export const LOGIN_SEAT_REASON = '로그인은 들어와 있는 브라우저에서만 다룬다'
export const LOGIN_TEAM_REASON = '개발 사이트에서는 비밀번호를 정하지 않는다 — 시험은 MADELEINE_KEYS_DIR를 준 사이트에서만'

const noStore = (c: Context) => c.header('Cache-Control', 'no-store')
// 본문은 작은 JSON 하나 — 열쇠 없이 받는 길이라 한도까지만 읽는다
const BODY_MAX = 1024
const CHANGE_MAX = 4096 // 옛것과 새것이 함께 온다 (한글 128자 둘)
async function fields(c: Context, max = BODY_MAX): Promise<Record<string, unknown>> {
  const text = await readCapped(c.req.raw, max)
  try {
    const body: unknown = text ? JSON.parse(text) : null
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

// 열쇠가 없거나 맞지 않을 때의 답 (KEY11). 비밀번호를 정했을 때만 한 칸이 더 있다 (LG7) — 틀린 수 · 정한 때는 싣지 않는다
export const noKeyBody = (login: Pick<LoginGate, 'isSet'>) => ({ detail: KEY_REASON, ...(login.isSet() && { login: true }) })

const seconds = (ms: number) => Math.max(0, Math.floor(ms / 1000))
const STATUS = { wrong: 401, none: 401, ask: 409, rest: 429, busy: 429, weak: 400, gone: 403 } as const
// 들어와 있는 자리의 바꾸기 · 지우기에는 401을 쓰지 않는다 — 화면은 열쇠를 붙인 요청의 401을 "열쇠가 끝났다"로 읽고 그 탭을 막는다
const INSIDE = { ...STATUS, wrong: 403, none: 409 } as const
const WHY = {
  wrong: '비밀번호가 맞지 않습니다',
  none: '비밀번호를 정하지 않았습니다',
  ask: '정해 둔 비밀번호가 있습니다. 지금 비밀번호도 함께 칩니다',
  rest: '잠시 쉬었다가 다시 할 수 있습니다',
  busy: '다른 로그인을 확인하는 중입니다. 다시 누릅니다',
  gone: '그사이 바뀌었습니다. 다시 엽니다',
} as const
function refuse(c: Context, no: No, status: typeof STATUS | typeof INSIDE = STATUS) {
  return c.json({ detail: no.no === 'weak' ? no.why : WHY[no.no], no: no.no, ...(no.no === 'rest' && { wait: no.wait }) }, status[no.no])
}

// teamOpen = 개발 사이트에서도 비밀번호를 정할 수 있나 (MADELEINE_KEYS_DIR를 준 때만 — LG18)
export function keyPart(gate: KeyGate, login: LoginGate, origins: Set<string>, { books = !PUBLIC, teamOpen = false } = {}): Part {
  const askOf = (c: Context) => ({ method: c.req.method, path: c.req.path, cookie: c.req.header('cookie'), header: c.req.header(KEY_HEADER) })
  const strict = (c: Context) => strictDenyReason(c.req.header('sec-fetch-site'), c.req.header('origin'), origins)

  const open = (_db: unknown, site: { readonly id: 'author' | 'team' }): OpenPart => {
    const allowed = site.id === 'author' || teamOpen
    const answer = (c: Context, got: LetIn, first = false) => {
      for (const one of [got.setCookie, ...got.more]) c.header('Set-Cookie', one, { append: true })
      // same = 있던 자리 그대로다. 화면은 새로 읽지 않고 판만 걷는다 (LG24)
      return c.json({ b: got.b, ...(got.same && { same: true }), ...(got.left !== undefined && { left: seconds(got.left) }), ...(first && { first }) })
    }
    const mount = (road: Road) => {
      road.post('/key/enter', async (c) => {
        noStore(c)
        const denied = strict(c)
        if (denied) return c.json({ detail: denied }, 403)
        const { k, was } = await fields(c)
        const got = gate.enter(k, { cookie: c.req.header('cookie'), was })
        if (!got) return c.json(noKeyBody(login), 401)
        // first = 첫 브라우저이고 비밀번호가 없다 → 화면이 정해 둘지 한 번 묻는다 (plan-login.md A5)
        return answer(c, got, allowed && got.alone && !login.isSet())
      })
      road.post('/key/login', async (c) => {
        noStore(c)
        const denied = strict(c)
        if (denied) return c.json({ detail: denied }, 403)
        const { password, was, keep } = await fields(c, CHANGE_MAX)
        const got = await login.enter(password, { cookie: c.req.header('cookie'), was, keep: keep !== false })
        return 'no' in got ? refuse(c, got) : answer(c, got)
      })
      road.post('/key/ticket', async (c) => {
        noStore(c)
        const { path } = await fields(c)
        if (typeof path !== 'string' || !(TICKET_PATHS as readonly string[]).includes(path)) return c.json({ detail: TICKET_PATH_REASON }, 400)
        const t = gate.ticket(askOf(c), path)
        return t ? c.json({ t }) : c.json({ detail: TICKET_SEAT_REASON }, 403)
      })
      road.get('/key/login', (c) => {
        noStore(c)
        const seats = gate.seats(askOf(c))
        if (!seats) return c.json({ detail: LOGIN_SEAT_REASON }, 403)
        const missed = login.before()
        const { left, ...rest } = seats
        return c.json({ set: login.isSet(), allowed, byLink: gate.byLink(gate.seatIn(askOf(c)) ?? ''), ...rest, ...(left !== undefined && { left: seconds(left) }), ...(missed && { missed }) })
      })
      const changed = (c: Context, got: No | { cut: number }) => ('no' in got ? refuse(c, got, INSIDE) : c.json(got))
      road.post('/key/login/set', async (c) => {
        noStore(c)
        const { old, password, others } = await fields(c, CHANGE_MAX)
        return changed(c, await login.set(askOf(c), old, password, others !== false))
      })
      road.post('/key/login/remove', async (c) => {
        noStore(c)
        const { old, others } = await fields(c, CHANGE_MAX)
        return changed(c, await login.remove(askOf(c), old, others !== false))
      })
      road.post('/key/logout', async (c) => {
        noStore(c)
        const { leave } = await fields(c)
        const clear = gate.logout(askOf(c), leave === true)
        if (!clear) return c.json({ detail: LOGIN_SEAT_REASON }, 403)
        c.header('Set-Cookie', undefined) // 문지기가 먼저 실은 수명 늘리기가 남지 않게
        for (const one of clear) c.header('Set-Cookie', one, { append: true })
        return c.json({ ok: true, ...(login.isSet() && { login: true }) }) // 화면이 폼을 세울지 고른다
      })
      road.post('/key/logout/others', (c) => {
        noStore(c)
        const mine = gate.seatIn(askOf(c))
        const cut = mine === null ? null : gate.dropOthers(mine, true)
        return cut === null ? c.json({ detail: LOGIN_SEAT_REASON }, 403) : c.json({ cut })
      })
      if (books)
        road.post('/key/book', (c) => {
          noStore(c)
          const cookie = gate.book(askOf(c))
          if (!cookie) return c.json({ detail: BOOK_SEAT_REASON }, 403)
          c.header('Set-Cookie', cookie, { append: true }) // 문지기가 자리 쿠키의 수명을 늘렸으면 그것도 함께
          return c.body(null, 204)
        })
    }
    // 이 화면에서 누른 것만. 에이전트 · 재생기 열쇠는 브라우저 머리를 실을 수 없어 여기를 지나지 못한다 (KEY13)
    const pressed = (at: string) =>
      ({
        kind: 'pressed',
        shape: (m: string, p: string) => m === 'POST' && p === `/api${at}`,
        deny: ({ secFetchSite, origin }: Ask) => strictDenyReason(secFetchSite, origin, origins) ?? (allowed ? null : LOGIN_TEAM_REASON),
        team: 'KEYS_DIR',
      }) as const
    return {
      routes: {
        'POST /key/enter': { kind: 'inside', what: '한 번 주소 (이 화면에서 보낸 것만)' },
        'POST /key/login': { kind: 'inside', what: '비밀번호 (이 화면에서 보낸 것만)' },
        'POST /key/ticket': { kind: 'inside', what: '자리 열쇠 (문지기가 먼저 본다)' },
        'GET /key/login': { kind: 'opened', shape: (m: string, p: string) => m === 'GET' && p === '/api/key/login', deny: ({ secFetchSite }: Ask) => (secFetchSite === 'same-origin' ? null : LOGIN_SEAT_REASON), team: 'always' },
        'POST /key/login/set': pressed('/key/login/set'),
        'POST /key/login/remove': pressed('/key/login/remove'),
        'POST /key/logout': pressed('/key/logout'),
        'POST /key/logout/others': pressed('/key/logout/others'),
        ...(books && { 'POST /key/book': { kind: 'pressed', shape: (m: string, p: string) => m === 'POST' && p === '/api/key/book', deny: ({ secFetchSite, origin }: Ask) => strictDenyReason(secFetchSite, origin, origins) ?? (site.id === 'author' ? null : BOOK_TEAM_REASON), team: 'never' } as const }),
      },
      mount,
    }
  }
  return { prefixes: ['/key'], env: [], teamEnv: ['KEYS_DIR'], open }
}
