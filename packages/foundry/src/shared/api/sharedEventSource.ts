// 탭들이 나눠 쓰는 알림 연결 (SSE) — docs/spec/spec-voice-visual.md 3-4절
// 까닭: HTTP/1.1에서 한 주소 · 포트에 연결은 6개까지라, 탭마다 SSE를 늘 열어 두면 JSON 요청이 줄을 선다.
// 방식: Web Locks로 흐름마다 탭 하나가 "듣는 탭"이 되어 EventSource를 열고, 받은 사건을 BroadcastChannel로 다른 탭에 나눠 준다.
//   듣는 탭이 닫히거나 구독자가 0이 되면 잠금이 풀려 기다리던 다음 탭이 이어받아 다시 연다. 탭이 보이는지로 끊고 잇지 않는다.
// 물러서기: navigator.locks나 BroadcastChannel이 없으면 탭마다 직접 연결 (예전 동작).
// 다시 붙기는 예전 코드와 같은 결: 브라우저가 붙이다 닫히면(CLOSED) 1 ~ 30초 간격으로 다시 열고, 어느 탭이든 다시 보이면 바로.
// 열쇠: 여는 때마다 30초 · 한 번 표를 새로 받아 주소에 싣는다(env.ticket — docs/security/security-local-key.md KEY8). 표를 못 받으면 닫힌 것과 같이 기다렸다 다시
// 시험: apps/core/test/shared-event-source.test.ts
import { keyBlocked, keyTicketUrl, watchKey } from './key'

export type SharedStreamHandlers = {
  // 이름 붙은 사건 (events에 적은 것만)
  onEvent: (name: string, data: string) => void
  // 연결이 붙을 때마다 (다시 붙음 · 이어받음 포함). 이미 붙어 있는 흐름에 나중에 들어온 구독자는 들어올 때 한 번
  onOpen?: () => void
  // 연결 오류 (브라우저가 다시 붙는 중이어도)
  onError?: () => void
}

export type SharedStreamOptions = {
  // 흐름 이름 — 잠금 · 채널 이름이 된다 (같은 이름 = 같은 연결)
  channel: string
  // 듣고 나눌 사건 이름
  events: readonly string[]
}

type LockManagerLike = {
  request: (name: string, options: { signal?: AbortSignal }, cb: () => Promise<unknown>) => Promise<unknown>
}
type ChannelLike = {
  postMessage: (m: unknown) => void
  onmessage: ((e: { data: unknown }) => void) | null
  close: () => void
}
type SourceLike = {
  readyState: number
  addEventListener: (name: string, fn: (e: { data?: unknown }) => void) => void
  onerror: ((e: unknown) => void) | null
  close: () => void
}
type DocLike = {
  visibilityState: string
  addEventListener: (name: 'visibilitychange', fn: () => void) => void
  removeEventListener: (name: 'visibilitychange', fn: () => void) => void
}

// 바깥 것들 — 시험은 가짜를 넣는다
export type StreamEnv = {
  locks?: LockManagerLike
  BroadcastChannel?: new (name: string) => ChannelLike
  EventSource?: { new (url: string): SourceLike; readonly CLOSED: number }
  doc?: DocLike
  setTimeout: (fn: () => void, ms: number) => number
  clearTimeout: (id: number | undefined) => void
  onFree?: (fn: () => void) => () => void // 로그인해 막힘이 풀리면 바로 다시 연다
  ticket?: (url: string) => Promise<string | null> // 열 주소에 표를 붙인다. 없으면 주소 그대로
}

// 탭 사이 글
type Msg =
  | { t: 'ev'; name: string; data: string }
  | { t: 'open' }
  | { t: 'error' }
  | { t: 'ask' } // 새로 들어온 탭: 지금 붙어 있나?
  | { t: 'state'; open: boolean } // 듣는 탭의 답
  | { t: 'poke' } // 어느 탭이 다시 보임: 닫혀 있으면 바로 다시 열어 줘

const NAME = (channel: string) => `madeleine.stream.${channel}`

type Hub = {
  subs: Set<SharedStreamHandlers>
  open: boolean
  stop: () => void
}

// 탭 하나(창 하나)의 흐름 모음. 앱은 아래 sharedEventSource(전역 것)를 쓴다
export function createSharedStreams(env: StreamEnv) {
  const hubs = new Map<string, Hub>()

  const makeHub = (url: string, { channel, events }: SharedStreamOptions): Hub => {
    const ES = env.EventSource
    const shared = !!env.locks && !!env.BroadcastChannel
    const subs = new Set<SharedStreamHandlers>()
    let stopped = false
    let leading = false
    let es: SourceLike | undefined
    let asking = false // 표를 받는 중 (그 사이에 두 번 열지 않게)
    let retry: number | undefined
    let wait = 1000
    let release: (() => void) | undefined
    const abort = typeof AbortController === 'undefined' ? undefined : new AbortController()
    const bc = shared ? new env.BroadcastChannel!(NAME(channel)) : undefined

    const hub: Hub = { subs, open: false, stop: () => undefined }
    const each = (fn: (h: SharedStreamHandlers) => void) => [...subs].forEach(fn)
    // 받은 글을 이 탭의 구독자에게
    const take = (m: Msg) => {
      if (m.t === 'ev') each((h) => h.onEvent(m.name, m.data))
      else if (m.t === 'open') {
        hub.open = true
        each((h) => h.onOpen?.())
      } else if (m.t === 'error') {
        hub.open = false
        each((h) => h.onError?.())
      } else if (m.t === 'state') {
        if (m.open && !hub.open) {
          hub.open = true
          each((h) => h.onOpen?.())
        }
      }
    }
    // 듣는 탭: 이 탭에 넘기고 다른 탭에 나눔
    const spread = (m: Msg) => {
      take(m)
      bc?.postMessage(m)
    }

    const later = () => {
      retry = env.setTimeout(connect, wait)
      wait = Math.min(wait * 2, 30_000)
    }
    const connect = () => {
      if (stopped || !leading || !ES || asking) return
      if (!env.ticket) return open(url)
      asking = true
      env.ticket(url).then(
        (u) => {
          asking = false
          if (stopped || !leading || es) return
          if (u) open(u)
          else later()
        },
        () => {
          asking = false
          if (!stopped && leading && !es) later()
        },
      )
    }
    const open = (at: string) => {
      if (!ES) return
      const src = new ES(at)
      es = src
      src.addEventListener('open', () => {
        wait = 1000
        spread({ t: 'open' })
      })
      for (const name of events) {
        src.addEventListener(name, (e) => spread({ t: 'ev', name, data: String(e.data ?? '') }))
      }
      src.onerror = () => {
        spread({ t: 'error' })
        if (src.readyState !== ES.CLOSED) return // 브라우저가 다시 붙는 중
        src.close()
        if (es === src) es = undefined
        later()
      }
    }
    // 닫혀서 기다리는 중이면 바로 다시 연다
    const kick = () => {
      if (stopped || !leading || es || asking) return
      env.clearTimeout(retry)
      wait = 1000
      connect()
    }
    const lead = () => {
      leading = true
      connect()
    }

    if (bc) {
      bc.onmessage = (e) => {
        const m = e.data as Msg
        if (!m || typeof m !== 'object') return
        if (leading) {
          if (m.t === 'ask') bc.postMessage({ t: 'state', open: hub.open } satisfies Msg)
          else if (m.t === 'poke') kick()
          return
        }
        take(m)
      }
      bc.postMessage({ t: 'ask' } satisfies Msg)
      env.locks!
        .request(NAME(channel), { signal: abort?.signal }, () => {
          if (stopped) return Promise.resolve()
          lead()
          return new Promise<void>((res) => {
            release = res
          })
        })
        .catch(() => undefined) // 놓기 전에 그만둠 (AbortError)
    } else lead()

    const onVisible = () => {
      if (env.doc?.visibilityState !== 'visible' || stopped) return
      if (leading) kick()
      else bc?.postMessage({ t: 'poke' } satisfies Msg)
    }
    env.doc?.addEventListener('visibilitychange', onVisible)
    const unfree = env.onFree?.(kick)

    hub.stop = () => {
      stopped = true
      leading = false
      env.clearTimeout(retry)
      env.doc?.removeEventListener('visibilitychange', onVisible)
      unfree?.()
      es?.close()
      es = undefined
      release?.()
      abort?.abort()
      if (bc) {
        bc.onmessage = null
        bc.close()
      }
    }
    return hub
  }

  // 구독. 돌려준 함수로 그만둔다 — 이 탭의 마지막 구독자가 그만두면 연결 · 잠금을 놓는다
  return function sharedEventSource(url: string, options: SharedStreamOptions, handlers: SharedStreamHandlers): () => void {
    if (!env.EventSource) return () => undefined
    let hub = hubs.get(options.channel)
    if (!hub) {
      hub = makeHub(url, options)
      hubs.set(options.channel, hub)
    }
    const h = hub
    h.subs.add(handlers)
    if (h.open) handlers.onOpen?.()
    let done = false
    return () => {
      if (done) return
      done = true
      h.subs.delete(handlers)
      if (h.subs.size === 0) {
        h.stop()
        if (hubs.get(options.channel) === h) hubs.delete(options.channel)
      }
    }
  }
}

const browserEnv = (): StreamEnv => ({
  locks: typeof navigator !== 'undefined' && navigator.locks ? (navigator.locks as unknown as LockManagerLike) : undefined,
  BroadcastChannel: typeof BroadcastChannel === 'undefined' ? undefined : (BroadcastChannel as unknown as StreamEnv['BroadcastChannel']),
  EventSource: typeof EventSource === 'undefined' ? undefined : (EventSource as unknown as StreamEnv['EventSource']),
  doc: typeof document === 'undefined' ? undefined : document,
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  onFree: (fn) => watchKey(() => !keyBlocked() && fn()),
  ticket: keyTicketUrl,
})

let browser: ReturnType<typeof createSharedStreams> | undefined
// 앱이 쓰는 것 (이 창의 전역 모음)
export function sharedEventSource(url: string, options: SharedStreamOptions, handlers: SharedStreamHandlers): () => void {
  browser ??= createSharedStreams(browserEnv())
  return browser(url, options, handlers)
}

// 탭마다 따로 여는 연결 (맥 앱 겹침 페이지처럼 API가 구독자를 세야 할 때) — 같은 다시 붙기 규칙, 나누지 않음
export function directEventSource(url: string, options: SharedStreamOptions, handlers: SharedStreamHandlers): () => void {
  const env = browserEnv()
  return createSharedStreams({ ...env, locks: undefined, BroadcastChannel: undefined })(url, options, handlers)
}
