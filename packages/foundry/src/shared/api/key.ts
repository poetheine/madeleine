// 이 브라우저의 열쇠 조각 (docs/security/security-local-key.md KEY5 · KEY7 · KEY8 · KEY12 · KEY18).
// 한 번 주소(#k=)를 다른 요청보다 먼저 읽고 주소창에서 지운 뒤 POST /api/key/enter로 바꾼다. 받은 조각 B는 이 출처의 localStorage에, 조각 A는 API가 준 HttpOnly 쿠키에.
// 그 뒤 이 화면의 /api 요청(fetch)에는 머리 하나(KEY_HEADER)를 더한다. 머리를 못 붙이는 SSE · WebSocket은 30초 표(?t=)를 받아 싣는다.
// 열쇠가 없거나 401을 한 번 받으면 막힌다: 그 뒤의 /api 요청은 나가지 않고 같은 401을 돌려준다 — 끝없이 다시 묻지 않게, 나간 요청은 둘까지.
// 조각이 없으면 첫 /api 요청 하나만 머리 없이 내보내고 나머지는 그 답을 기다린다: 401이면 막고, 아니면(지어낸 응답으로 /api를 가로채는 화면 시험) 그대로 둔다.
// 조각이 있어도 아직 맞는다는 답을 받지 못한 조각이면 같다: 첫 요청 하나만 머리를 붙여 내보내고(401이면 다른 탭의 새 조각으로 한 번 더) 나머지는 그 끝을 기다린다 — 무른 열쇠에 요청이 몰려 나가지 않게
import { browserKey } from '@madeleine/browser-keys'

export const KEY_HEADER = 'x-madeleine-key' // 서버의 gate/key.ts와 같은 이름
export const KEY_STORE = browserKey('key')
const SHAPE = /^[A-Za-z0-9_-]{43}$/
const NO_KEY = JSON.stringify({ detail: '열쇠가 없거나 맞지 않는다' })

// none = 조각이 없다 · used = 한 번 주소를 이미 썼거나 지났다 · host = 127.0.0.1이 아닌 이름으로 열었다 · revoked = 열쇠가 맞지 않는다(무름 · 오래 안 씀)
export type KeyMissing = 'none' | 'used' | 'host' | 'revoked'

type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export type KeyEnv = {
  fetch: typeof fetch
  storage: StorageLike | null
  location: { hash: string; pathname: string; search: string; hostname: string; origin: string }
  replace: (url: string) => void // 주소창을 바꾼다 (history.replaceState — 기록에 새 줄을 더하지 않는다)
  onMissing: (why: KeyMissing) => void
  reload?: () => void // 막혀 있던 탭이 새 한 번 주소로 들어왔을 때 화면을 새로 읽는다
}

export type KeyClient = ReturnType<typeof createKeyClient>

export function createKeyClient(env: KeyEnv) {
  let piece: string | null = null
  let blocked = false
  let entering: Promise<void> = Promise.resolve()

  // 저장소의 조각 (꼴이 맞을 때만). 다른 탭이 새 한 번 주소로 들어오면 여기가 바뀐다
  const stored = (): string | null => {
    try {
      const v = env.storage?.getItem(KEY_STORE) ?? null
      return v && SHAPE.test(v) ? v : null
    } catch {
      return null
    }
  }
  // 이 탭이 쓴 조각(mine)이 막혔을 때: 메모리에서 지우고, 저장소의 것은 그것이 mine과 같을 때만 지운다 — 다른 탭이 방금 둔 새 조각을 지우지 않게
  const forget = (mine: string | null) => {
    piece = null
    try {
      if (mine && env.storage?.getItem(KEY_STORE) === mine) env.storage.removeItem(KEY_STORE)
    } catch {
      // 저장소를 못 쓰는 브라우저 — 메모리에서만 지운다
    }
  }
  const block = (why: KeyMissing, mine: string | null = null) => {
    if (blocked) return
    blocked = true
    if (why === 'revoked') forget(mine)
    env.onMissing(why)
  }
  const urlOf = (input: RequestInfo | URL) => new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, env.location.origin)
  const isApi = (input: RequestInfo | URL) => {
    try {
      const url = urlOf(input)
      return url.origin === env.location.origin && url.pathname.startsWith('/api/')
    } catch {
      return false
    }
  }

  async function enter(value: string) {
    try {
      const r = await env.fetch('/api/key/enter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: value }), credentials: 'same-origin', cache: 'no-store' })
      const j = r.ok ? ((await r.json().catch(() => null)) as { b?: unknown } | null) : null
      if (typeof j?.b === 'string' && SHAPE.test(j.b)) {
        piece = j.b
        try {
          env.storage?.setItem(KEY_STORE, piece)
        } catch {
          // 저장소를 못 쓰면 이 탭에서만 들어와 있다
        }
        return
      }
    } catch {
      // 닿지 않음 — 아래에서 조각이 있는지로 가른다
    }
    if (!piece) block('used') // 이미 들어와 있던 브라우저는 조각만 지우고 그대로 연다 (4-4)
  }

  // 주소의 한 번 주소를 읽고 주소창에서 지운다. 값이 틀린 꼴이어도 주소창에 남기지 않는다. 돌려주는 것 = 꼴이 맞는 값
  function takeHash(): string | null {
    const hash = env.location.hash
    const m = /^#k=([A-Za-z0-9_-]{43})$/.exec(hash)
    if (hash.startsWith('#k=')) env.replace(env.location.pathname + env.location.search)
    return m ? m[1] : null
  }

  // 화면이 뜨면 한 번, 다른 요청보다 먼저
  function boot() {
    const value = takeHash()
    piece = stored()
    if (env.location.hostname !== '127.0.0.1') return block('host') // localhost는 출처가 달라 저장소가 갈린다 (KEY18)
    if (value) entering = enter(value)
  }

  // 이미 열린 탭에 한 번 주소를 붙여 넣었을 때 (같은 길이라 다시 읽지 않고 조각만 바뀐다): 같은 차례로 지우고 들어온다.
  // 막혀 있던 탭이 들어오면 화면을 새로 읽는다 — 막힌 채 그린 판 · 멈춘 요청을 처음부터
  async function hashChanged() {
    const value = takeHash()
    if (!value || env.location.hostname !== '127.0.0.1') return
    const wasBlocked = blocked
    const before = entering
    entering = before.then(() => enter(value))
    await entering
    if (wasBlocked && piece) env.reload?.()
  }

  // 다른 탭이 저장소의 조각을 바꿨다 (storage 사건): 새 값이면 이 탭도 그것을 쓴다. 지운 것은 따르지 않는다 — 이 탭의 조각이 막히면 다음 401에서 가른다
  function adopt(value: string | null) {
    if (value && SHAPE.test(value)) piece = value
  }

  const refused = () => new Response(NO_KEY, { status: 401, headers: { 'Content-Type': 'application/json' } })

  // 조각 없이 내보낸 첫 요청의 답: 참이면 막혔다
  let probe: Promise<boolean> | null = null
  // 맞는다는 답(401이 아님)을 받은 조각 · 아직 답을 받지 못한 조각으로 나가 있는 첫 요청
  let confirmed: string | null = null
  let trying: Promise<void> | null = null

  async function keyedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (!isApi(input)) return env.fetch(input, init)
    await entering
    if (blocked) return refused()
    if (!piece) {
      if (probe) return (await probe) ? refused() : env.fetch(input, init)
      let settle: (shut: boolean) => void = () => undefined
      probe = new Promise((done) => (settle = done))
      try {
        const r = await env.fetch(input, init)
        if (r.status === 401) block('none')
        settle(r.status === 401)
        return r
      } catch (e) {
        settle(false)
        throw e
      }
    }
    while (piece !== confirmed && trying) await trying
    if (blocked || !piece) return refused()
    if (piece === confirmed) return sendKeyed(input, init, piece)
    let done: () => void = () => undefined
    trying = new Promise((settle) => (done = settle))
    try {
      return await sendKeyed(input, init, piece)
    } finally {
      trying = null
      done()
    }
  }

  // 머리를 붙여 보낸다. 401이면 다른 탭이 둔 새 조각으로 한 번만 다시, 그래도 401이면 막는다
  async function sendKeyed(input: RequestInfo | URL, init: RequestInit | undefined, used: string): Promise<Response> {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    const send = (p: string) => {
      headers.set(KEY_HEADER, p)
      return env.fetch(input, { ...init, headers })
    }
    const r = await send(used)
    if (r.status !== 401) {
      if (piece === used) confirmed = used
      return r
    }
    // 다른 탭이 새 한 번 주소로 들어와 쿠키 조각 A를 바꿨으면 이 탭의 B는 맞지 않는다 → 저장소(또는 그사이 바뀐 메모리)의 새 B로 한 번만 다시
    const next = stored() ?? piece
    const again = next && next !== used && !(input instanceof Request && input.body) && !(init?.body instanceof ReadableStream)
    if (!again) {
      block('revoked', used)
      return r
    }
    piece = next
    const r2 = await send(next)
    if (r2.status === 401) block('revoked', next)
    else if (piece === next) confirmed = next
    return r2
  }

  // SSE · WebSocket 주소에 30초 표를 붙인다. 못 받으면 null (막혔거나 API가 꺼짐)
  async function ticketUrl(url: string): Promise<string | null> {
    await entering
    if (!piece && !blocked && probe && !(await probe)) return url // 열쇠 없이 도는 화면(지어낸 응답) — 표 없이 그대로
    const path = urlOf(url).pathname
    const r = await keyedFetch('/api/key/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }), cache: 'no-store' }).catch(() => null)
    const j = r?.ok ? ((await r.json().catch(() => null)) as { t?: unknown } | null) : null
    if (typeof j?.t !== 'string' || !SHAPE.test(j.t)) return null
    return `${url}${url.includes('?') ? '&' : '?'}t=${j.t}`
  }

  return { boot, hashChanged, adopt, fetch: keyedFetch, ticketUrl, blocked: () => blocked }
}

// ── 이 창의 것 ── 앱의 맨 처음(apps/core app/key-boot.ts)이 한 번 건다. 걸지 않은 자리(시험 · 시안의 따로 된 틀)에서는 표를 붙이지 않고 주소 그대로
let installed: KeyClient | null = null
export function installKey(onMissing: (why: KeyMissing) => void): KeyClient {
  if (installed) return installed
  const realFetch = window.fetch.bind(window)
  const client = createKeyClient({
    fetch: realFetch,
    storage: (() => {
      try {
        return window.localStorage
      } catch {
        return null
      }
    })(),
    location: window.location,
    replace: (url) => window.history.replaceState(window.history.state, '', url),
    onMissing,
    reload: () => window.location.reload(),
  })
  client.boot()
  window.fetch = client.fetch
  window.addEventListener('hashchange', () => void client.hashChanged())
  window.addEventListener('storage', (e) => {
    if (e.key === KEY_STORE) client.adopt(e.newValue)
  })
  installed = client
  return client
}

// 이 창의 열쇠가 막혔나 (401을 받았다). 참이면 열쇠 판이 화면을 덮고 있다 — 화면 조각은 실패 글을 보이지 않는다 (docs/plan/plan-notice-pages.md 정할 것 9)
export const keyBlocked = (): boolean => installed?.blocked() ?? false

export async function keyTicketUrl(url: string): Promise<string | null> {
  return installed ? installed.ticketUrl(url) : url
}
