// 이 브라우저의 열쇠 조각 (docs/security/security-local-key.md KEY5 · KEY7 · KEY8 · KEY12 · KEY18).
// 한 번 주소(#k=)를 다른 요청보다 먼저 읽고 주소창에서 지운 뒤 POST /api/key/enter로 바꾼다. 받은 조각 B는 이 출처의 localStorage에, 조각 A는 API가 준 HttpOnly 쿠키에.
// 그 뒤 이 화면의 /api 요청(fetch)에는 머리 하나(KEY_HEADER)를 더한다. 머리를 못 붙이는 SSE · WebSocket은 30초 표(?t=)를 받아 싣는다.
// 열쇠가 없거나 401을 한 번 받으면 막힌다: 그 뒤의 /api 요청은 나가지 않고 같은 401을 돌려준다 — 끝없이 다시 묻지 않게, 나간 요청은 둘까지.
// 조각이 없으면 첫 /api 요청 하나만 머리 없이 내보내고 나머지는 그 답을 기다린다: 401이면 막고, 아니면(지어낸 응답으로 /api를 가로채는 화면 시험) 그대로 둔다.
// 조각이 있어도 아직 맞는다는 답을 받지 못한 조각이면 같다: 첫 요청 하나만 머리를 붙여 내보내고(401이면 다른 탭의 새 조각으로 한 번 더) 나머지는 그 끝을 기다린다 — 무른 열쇠에 요청이 몰려 나가지 않게
// 로그인 (이슈 #18, docs/security/security-login.md LG19 ~ LG25): 막힌 조각은 버리지 않고 KEY_OLD로 옮겨 두었다가 로그인할 때 함께 낸다 — 같은 브라우저임을 보여 있던 자리를 되살린다.
// 다른 자료 폴더의 앱이 거절해 치워진 조각은 아직 살아 있을 수 있다 (LG28 ~ LG30): 켤 때 쓸 조각이 없으면 KEY_OLD를 이 탭의 조각으로 두고 위의 "첫 요청 하나만"에 맡긴다. 성공한 답을 받은 뒤에만 제자리로 돌린다.
// 되살린 자리면 새로 읽지 않고 막힘만 푼다. 그 탭에 치던 글이 그대로 남는다. 멈춘 요청을 저절로 다시 보내지 않는다 (다시 읽는 것은 읽기뿐 — useFetch.ts reachAgain)
import { browserKey } from '@madeleine/browser-keys'

export const KEY_HEADER = 'x-madeleine-key' // 서버의 gate/key.ts와 같은 이름
export const LEFT_HEADER = 'x-madeleine-left' // 짧은 자리의 답에만: 남은 초
export const KEY_STORE = browserKey('key')
export const KEY_OLD = browserKey('key-old') // 막힌 조각. 여는 것은 늘 서버의 열쇠 책이다 — 거기 살아 있으면 다시 쓰고, 끝났으면 401이다
export const KEY_SAME = browserKey('key-same') // KEY_STORE보다 먼저 적는다: 새 조각이 있던 자리의 것인가 — 다른 탭이 새로 읽을지 고른다
export const KEY_OUT = browserKey('key-out') // 로그아웃했다. 다른 탭에 알리는 것이고, 다음에 들어올 때까지 판의 까닭이 된다
const OUT_LOGIN = ':login' // KEY_OUT의 끝에: 비밀번호를 정한 앱이다
const SHAPE = /^[A-Za-z0-9_-]{43}$/
const NO_KEY = JSON.stringify({ detail: '열쇠가 없거나 맞지 않는다' })

// none = 조각이 없다 · used = 한 번 주소를 이미 썼거나 지났다 · host = 127.0.0.1이 아닌 이름으로 열었다 · revoked = 열쇠가 맞지 않는다(무름 · 오래 안 씀 · 짧은 로그인이 끝남) · out = 로그아웃했다
export type KeyMissing = 'none' | 'used' | 'host' | 'revoked' | 'out'
// 로그인의 답. in = 들어왔다 (판을 걷거나 새로 읽는 일은 이미 했다) · ask = 들어왔지만 새 자리라 새로 읽어야 하는데 치던 글이 있다 · away = 앱 서버에 닿지 못했다
export type LoginAnswer = { is: 'in' | 'ask' | 'wrong' | 'busy' | 'away' | 'none' } | { is: 'rest'; wait: number }

type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export type KeyEnv = {
  fetch: typeof fetch
  storage: StorageLike | null
  location: { hash: string; pathname: string; search: string; hostname: string; origin: string }
  replace: (url: string) => void // 주소창을 바꾼다 (history.replaceState — 기록에 새 줄을 더하지 않는다)
  onMissing: (why: KeyMissing, login: boolean) => void // login = 비밀번호를 정해 두었다 → 폼을 보인다
  onFree?: () => void // 새로 읽지 않고 막힘이 풀렸다 → 판을 걷는다
  onFirst?: () => void // 첫 브라우저가 한 번 주소로 들어왔고 비밀번호가 없다 → 정해 둘지 한 번 묻는다
  unsaved?: () => boolean // 이 탭에 치던 글이 있나
  now?: () => number
  reload?: () => void // 막혀 있던 탭이 새 한 번 주소로 들어왔을 때 화면을 새로 읽는다
}

export type KeyClient = ReturnType<typeof createKeyClient>

export function createKeyClient(env: KeyEnv) {
  let piece: string | null = null
  let tried: string | null = null // 치워 둔 조각으로 켰고 아직 성공한 답을 받지 못했다 (LG28)
  let blocked = false
  let entering: Promise<void> = Promise.resolve()
  let worked = false // 이 탭이 맞는다는 답을 받은 적이 있다 = 그려 둔 화면이 있다
  let until: number | null = null // 짧은 자리가 끝나는 때 (이 컴퓨터의 시계로). 아니면 null
  const now = env.now ?? Date.now
  const watchers = new Set<() => void>()
  const tell = () => [...watchers].forEach((f) => f())
  const setLeft = (left: unknown) => {
    const next = typeof left === 'number' && Number.isFinite(left) ? now() + left * 1000 : null
    // 답마다 1초쯤 흔들리는 것은 같은 때로 본다
    if (next === until || (next !== null && until !== null && Math.abs(next - until) < 5000)) return
    until = next
    tell()
  }
  const read = (key: string): string | null => {
    try {
      return env.storage?.getItem(key) ?? null
    } catch {
      return null
    }
  }
  const write = (key: string, value: string | null) => {
    try {
      if (value === null) env.storage?.removeItem(key)
      else env.storage?.setItem(key, value)
    } catch {
      // 저장소를 못 쓰면 이 탭에서만
    }
  }
  const shaped = (v: string | null) => (v && SHAPE.test(v) ? v : null)

  // 저장소의 조각 (꼴이 맞을 때만). 다른 탭이 새 한 번 주소로 들어오면 여기가 바뀐다
  const stored = (): string | null => {
    return shaped(read(KEY_STORE))
  }
  // 같은 브라우저임을 보일 조각 (LG20)
  const was = () => piece ?? stored() ?? shaped(read(KEY_OLD))
  // 이 탭이 쓴 조각(mine)이 막혔을 때: 메모리에서 지우고, 저장소의 것은 그것이 mine과 같을 때만 옮긴다 — 다른 탭이 방금 둔 새 조각을 지우지 않게
  const forget = (mine: string | null) => {
    piece = null
    if (!mine || read(KEY_STORE) !== mine) return
    write(KEY_OLD, mine)
    write(KEY_STORE, null)
  }
  const block = (why: KeyMissing, mine: string | null = null, login = false) => {
    if (blocked) return
    blocked = true
    setLeft(null)
    if (why === 'revoked') forget(mine)
    env.onMissing((why === 'none' || why === 'revoked') && read(KEY_OUT) ? 'out' : why, login)
  }
  // 401의 답에 있는 한 칸: 비밀번호를 정해 두었나 (LG7)
  const hasLogin = async (r: Response) => ((await r.clone().json().catch(() => null)) as { login?: unknown } | null)?.login === true

  // 새 조각을 쓴다. same을 먼저 적어 다른 탭이 KEY_STORE의 사건을 받을 때 읽을 수 있게
  function keep(b: string, same: boolean) {
    if (piece !== b) confirmed = null
    piece = b
    if (read(KEY_STORE) !== b) {
      write(KEY_SAME, same ? '1' : null)
      write(KEY_STORE, b)
    }
    write(KEY_OLD, null)
    write(KEY_OUT, null)
  }
  // 치워 둔 조각이 살아 있었다: 제자리로 돌린다 (LG29). 답을 기다리는 사이 다른 탭이 로그아웃했거나 새 조각을 두었으면 손대지 않는다
  function restore(mine: string) {
    tried = null
    if (blocked || piece !== mine || read(KEY_OUT) || stored()) return
    write(KEY_SAME, '1')
    write(KEY_STORE, mine)
    if (read(KEY_OLD) === mine) write(KEY_OLD, null)
  }
  function free() {
    blocked = false
    probe = null
    confirmed = null
    env.onFree?.()
    tell()
  }
  // 막혀 있던 탭이 들어왔다. 그려 둔 화면이 있고 있던 자리면 막힘만 푼다. 아니면 새로 읽는데, 치던 글이 있으면 묻는다 (LG24)
  function arrive(same: boolean): 'in' | 'ask' {
    if (!blocked) return 'in'
    if (worked && same) free()
    else if (worked && env.unsaved?.()) return 'ask'
    else env.reload?.()
    return 'in'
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

  let came = false // 마지막으로 들어온 것이 있던 자리인가
  async function enter(value: string) {
    let login = false
    try {
      const r = await env.fetch('/api/key/enter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: value, ...(was() && { was: was() }) }), credentials: 'same-origin', cache: 'no-store' })
      const j = r.ok ? ((await r.json().catch(() => null)) as { b?: unknown; same?: unknown; left?: unknown; first?: unknown } | null) : null
      if (typeof j?.b === 'string' && SHAPE.test(j.b)) {
        came = j.same === true
        keep(j.b, came)
        setLeft(j.left)
        if (j.first === true) env.onFirst?.()
        return
      }
      login = r.status === 401 && (await hasLogin(r))
    } catch {
      // 닿지 않음 — 아래에서 조각이 있는지로 가른다
    }
    if (!piece) block('used', null, login) // 이미 들어와 있던 브라우저는 조각만 지우고 그대로 연다 (4-4)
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
    else if (!piece && !read(KEY_OUT)) piece = tried = shaped(read(KEY_OLD)) // 켤 때 한 번만. 로그아웃한 브라우저에서는 쓰지 않는다
  }

  // 이미 열린 탭에 한 번 주소를 붙여 넣었을 때 (같은 길이라 다시 읽지 않고 조각만 바뀐다): 같은 차례로 지우고 들어온다.
  // 막혀 있던 탭이 들어오면 화면을 새로 읽는다 — 막힌 채 그린 판 · 멈춘 요청을 처음부터
  async function hashChanged() {
    const value = takeHash()
    if (!value || env.location.hostname !== '127.0.0.1') return
    const before = entering
    entering = before.then(() => enter(value))
    await entering
    if (piece && arrive(came) === 'ask') env.reload?.() // 그 탭의 beforeunload가 묻는다
  }

  // 비밀번호로 들어온다. 이미 들어와 있으면 늘리기다 (LG25) — 같은 길 · 같은 셈
  async function login(password: string, keepIn: boolean): Promise<LoginAnswer> {
    let r: Response
    try {
      r = await env.fetch('/api/key/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, keep: keepIn, ...(was() && { was: was() }) }), credentials: 'same-origin', cache: 'no-store' })
    } catch {
      return { is: 'away' }
    }
    const j = (await r.json().catch(() => null)) as { b?: unknown; same?: unknown; left?: unknown; no?: unknown; wait?: unknown } | null
    if (r.ok && typeof j?.b === 'string' && SHAPE.test(j.b)) {
      keep(j.b, j.same === true)
      setLeft(j.left)
      return { is: arrive(j.same === true) }
    }
    if (j?.no === 'rest') return { is: 'rest', wait: typeof j.wait === 'number' ? j.wait : 30 }
    if (j?.no === 'wrong' || j?.no === 'busy' || j?.no === 'none') return { is: j.no }
    return { is: 'away' }
  }

  // 이 브라우저를 내보낸다 (LG12). leave = 터미널을 두고 나간다: 조각을 옮겨 두어 다시 로그인하면 이어진다.
  // 서버가 됐다고 한 뒤에만 이 브라우저의 조각을 지운다. 판이 먼저 덮고, 자료를 지우려고 쪽을 새로 읽는다
  async function logout(leave: boolean): Promise<void> {
    const mine = piece
    const r = await keyedFetch('/api/key/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leave }), cache: 'no-store' })
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { detail?: string } | null)?.detail ?? `로그아웃하지 못했습니다 (${r.status})`)
    forget(mine)
    if (!leave) write(KEY_OLD, null)
    // 비밀번호를 정한 앱이면 판에 폼을 세운다 — 새로 읽기를 취소해도 들어올 길이 있게. 다른 탭에도 함께 알린다
    const login = ((await r.json().catch(() => null)) as { login?: unknown } | null)?.login === true
    write(KEY_OUT, `${now()}${login ? OUT_LOGIN : ''}`)
    block('out', null, login)
    env.reload?.()
  }
  // 다른 탭이 로그아웃했다 (storage 사건)
  function leftElsewhere(value: string | null) {
    if (!value) return
    piece = null
    block('out', null, value.endsWith(OUT_LOGIN))
    env.reload?.()
  }

  // 다른 탭이 저장소의 조각을 바꿨다 (storage 사건): 새 값이면 이 탭도 그것을 쓰고, 막혀 있었으면 스스로 풀린다 (LG24). 지운 것은 따르지 않는다 — 이 탭의 조각이 막히면 다음 401에서 가른다
  function adopt(value: string | null) {
    if (!value || !SHAPE.test(value)) return
    piece = value
    if (arrive(read(KEY_SAME) === '1') === 'ask') env.reload?.() // 치던 글이 있으면 브라우저가 묻는다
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
        if (r.status === 401) block('none', null, await hasLogin(r))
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

  // 열쇠가 맞은 답: 짧은 자리면 남은 때를 싣고 온다
  function heard(r: Response) {
    worked = true
    const left = r.headers.get(LEFT_HEADER)
    if (r.status < 500) setLeft(left === null ? null : Number(left))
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
      // 403 · 500은 열쇠를 본 답이 아닐 수 있다 → 치워 둔 조각은 성공한 답을 받을 때까지 맞은 것으로 치지 않는다
      if (used === tried) {
        if (!r.ok) return r
        restore(used)
      }
      if (piece === used) confirmed = used
      heard(r)
      return r
    }
    // 다른 탭이 새 한 번 주소로 들어와 쿠키 조각 A를 바꿨으면 이 탭의 B는 맞지 않는다 → 저장소(또는 그사이 바뀐 메모리)의 새 B로 한 번만 다시
    const next = stored() ?? piece
    const again = next && next !== used && !(input instanceof Request && input.body) && !(init?.body instanceof ReadableStream)
    if (!again) {
      block('revoked', used, await hasLogin(r))
      return r
    }
    piece = next
    const r2 = await send(next)
    if (r2.status === 401) block('revoked', next, await hasLogin(r2))
    else {
      if (piece === next) confirmed = next
      heard(r2)
    }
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

  return {
    boot,
    hashChanged,
    adopt,
    leftElsewhere,
    login,
    logout,
    // 새 자리로 들어왔는데 치던 글이 있던 탭: 새로 읽지 않고 이어 간다
    stay: free,
    fetch: keyedFetch,
    ticketUrl,
    blocked: () => blocked,
    leftUntil: () => until,
    watch: (f: () => void) => {
      watchers.add(f)
      return () => void watchers.delete(f)
    },
  }
}

// 이 탭에 저장하지 않은 글이 있나: 닫을 때 묻는 손잡이들(ui/leave.ts · shared/draft)에게 닫는 척 묻는다. 진짜로 닫지는 않는다
export function unsavedHere(): boolean {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e.defaultPrevented
}

// ── 이 창의 것 ── 앱의 맨 처음(apps/core app/key-boot.ts)이 한 번 건다. 걸지 않은 자리(시험 · 시안의 따로 된 틀)에서는 표를 붙이지 않고 주소 그대로
let installed: KeyClient | null = null
export function installKey(on: Pick<KeyEnv, 'onMissing' | 'onFree' | 'onFirst'>): KeyClient {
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
    ...on,
    unsaved: unsavedHere,
    reload: () => window.location.reload(),
  })
  client.boot()
  window.fetch = client.fetch
  window.addEventListener('hashchange', () => void client.hashChanged())
  window.addEventListener('storage', (e) => {
    if (e.key === KEY_STORE) client.adopt(e.newValue)
    if (e.key === KEY_OUT) client.leftElsewhere(e.newValue)
  })
  installed = client
  return client
}

// 이 창의 열쇠가 막혔나 (401을 받았다). 참이면 열쇠 판이 화면을 덮고 있다 — 화면 조각은 실패 글을 보이지 않는다 (docs/plan/plan-notice-pages.md 정할 것 9)
export const keyBlocked = (): boolean => installed?.blocked() ?? false

// 짧은 로그인이 끝나는 때 (LG25). 아니면 null
export const keyLeftUntil = (): number | null => installed?.leftUntil() ?? null
export const watchKey = (f: () => void): (() => void) => installed?.watch(f) ?? (() => undefined)
export const keyLogin = (password: string, keep: boolean): Promise<LoginAnswer> => installed?.login(password, keep) ?? Promise.resolve({ is: 'away' })
export const keyLogout = (leave: boolean): Promise<void> => installed?.logout(leave) ?? Promise.resolve()

export async function keyTicketUrl(url: string): Promise<string | null> {
  return installed ? installed.ticketUrl(url) : url
}
