// 열쇠의 길 둘 (docs/security/security-local-key.md 4-1 · 4-3). 문은 길 안에 있다 (assemble.ts INSIDE_ROUTES) — DB에 쓰지 않으므로 개발 사이트의 읽기 전용 막이를 건너뛴다.
//   POST /api/key/enter   한 번 주소의 값 → 자리 열쇠(쿠키 조각 A + 조각 B). 열쇠 없이 받는 단 하나의 길. 이 화면에서 보낸 것만 (Sec-Fetch-Site: same-origin + 목록 안의 Origin)
//   POST /api/key/ticket  자리 열쇠를 다 실은 요청 → SSE · WebSocket 길 하나의 30초 표
import type { Context } from 'hono'
import { readCapped, type OpenPart, type Part, type Road } from '@madeleine/gate'
import { KEY_REASON, TICKET_PATHS, type KeyGate } from './key.ts'
import { strictDenyReason } from './same-screen.ts'

export const TICKET_SEAT_REASON = '표는 브라우저의 자리 열쇠로만 받는다'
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

export function keyPart(gate: KeyGate, origins: Set<string>): Part {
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
  }
  return {
    prefixes: ['/key'],
    env: [], // MADELEINE_KEYS_DIR는 공통 이름 (env-check.ts COMMON_ENV)
    open: (): OpenPart => ({
      routes: {
        'POST /key/enter': { kind: 'inside', what: '한 번 주소 (이 화면에서 보낸 것만)' },
        'POST /key/ticket': { kind: 'inside', what: '자리 열쇠 (문지기가 먼저 본다)' },
      },
      mount,
    }),
  }
}
