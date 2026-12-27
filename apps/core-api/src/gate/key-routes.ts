// 열쇠의 길 (한 번 주소 · 표는 docs/security/security-local-key.md 4-1 · 4-3). 그 둘의 문은 길 안에 있다 (assemble.ts INSIDE_ROUTES) — DB에 쓰지 않으므로 개발 사이트의 읽기 전용 막이를 건너뛴다.
//   POST /api/key/enter   한 번 주소의 값 → 자리 열쇠(쿠키 조각 A + 조각 B). 열쇠 없이 받는 단 하나의 길. 이 화면에서 보낸 것만 (Sec-Fetch-Site: same-origin + 목록 안의 Origin)
//   POST /api/key/ticket  자리 열쇠를 다 실은 요청 → SSE · WebSocket 길 하나의 30초 표
//   POST /api/key/book    자리 열쇠를 다 실은 요청 → 책 쿠키 (docs/security/security-book-reading.md BK18-1). 이 화면에서만, 개발 사이트는 닫힘, 책이 없는 공개판에는 걸지 않는다
import { PUBLIC } from '@madeleine/db/user-folder'
import type { Context } from 'hono'
import { readCapped, type Ask, type OpenPart, type Part, type Road } from '@madeleine/gate'
import { KEY_REASON, TICKET_PATHS, type KeyGate } from './key.ts'
import { strictDenyReason } from './same-screen.ts'

export const TICKET_SEAT_REASON = '표는 브라우저의 자리 열쇠로만 받는다'
export const BOOK_SEAT_REASON = '책은 브라우저의 자리 열쇠로만 연다'
export const BOOK_TEAM_REASON = '책의 열쇠는 쓰는 사이트에서만 준다 — 개발 사이트에는 책이 없다'
export const TICKET_PATH_REASON = `표는 ${TICKET_PATHS.join(' · ')}에만 준다`

const noStore = (c: Context) => c.header('Cache-Control', 'no-store')
// 본문은 작은 JSON 하나 — 열쇠 없이 받는 길이라 한도까지만 읽는다
const BODY_MAX = 1024
async function field(c: Context, name: string): Promise<unknown> {
  const text = await readCapped(c.req.raw, BODY_MAX)
  try {
    const body: unknown = text ? JSON.parse(text) : null
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>)[name] : undefined
  } catch {
    return undefined
  }
}

export function keyPart(gate: KeyGate, origins: Set<string>, books = !PUBLIC): Part {
  const mount = (road: Road) => {
    road.post('/key/enter', async (c) => {
      noStore(c)
      const denied = strictDenyReason(c.req.header('sec-fetch-site'), c.req.header('origin'), origins)
      if (denied) return c.json({ detail: denied }, 403)
      const got = gate.enter(await field(c, 'k'))
      if (!got) return c.json({ detail: KEY_REASON }, 401)
      c.header('Set-Cookie', got.setCookie)
      return c.json({ b: got.b })
    })
    road.post('/key/ticket', async (c) => {
      noStore(c)
      const ask = { method: 'POST', path: c.req.path, cookie: c.req.header('cookie'), header: c.req.header('x-madeleine-key') }
      const path = await field(c, 'path')
      if (typeof path !== 'string' || !(TICKET_PATHS as readonly string[]).includes(path)) return c.json({ detail: TICKET_PATH_REASON }, 400)
      const t = gate.ticket(ask, path)
      return t ? c.json({ t }) : c.json({ detail: TICKET_SEAT_REASON }, 403)
    })
    if (books)
      road.post('/key/book', (c) => {
        noStore(c)
        const cookie = gate.book({ method: 'POST', path: c.req.path, cookie: c.req.header('cookie'), header: c.req.header('x-madeleine-key') })
        if (!cookie) return c.json({ detail: BOOK_SEAT_REASON }, 403)
        c.header('Set-Cookie', cookie, { append: true }) // 문지기가 자리 쿠키의 수명을 늘렸으면 그것도 함께
        return c.body(null, 204)
      })
  }
  return {
    prefixes: ['/key'],
    env: [], // MADELEINE_KEYS_DIR는 공통 이름 (env-check.ts COMMON_ENV)
    open: (_db, site): OpenPart => ({
      routes: {
        'POST /key/enter': { kind: 'inside', what: '한 번 주소 (이 화면에서 보낸 것만)' },
        'POST /key/ticket': { kind: 'inside', what: '자리 열쇠 (문지기가 먼저 본다)' },
        ...(books && { 'POST /key/book': { kind: 'pressed', shape: (m: string, p: string) => m === 'POST' && p === '/api/key/book', deny: ({ secFetchSite, origin }: Ask) => strictDenyReason(secFetchSite, origin, origins) ?? (site.id === 'author' ? null : BOOK_TEAM_REASON), team: 'never' } as const }),
      },
      mount,
    }),
  }
}
