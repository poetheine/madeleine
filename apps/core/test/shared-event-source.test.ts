// 탭들이 나눠 쓰는 알림 연결 (docs/spec/spec-voice-visual.md 3-4절): 잠금 얻음 → 연결 · 나눔 / 못 얻음 → 채널만 / 놓음 → 이어받음 / 물러서기.
// 가짜 locks · BroadcastChannel · EventSource로 탭 여럿을 흉내 낸다. 사건 글은 지어낸 것
import { createSharedStreams, type StreamEnv } from '../../../packages/foundry/src/shared/api/sharedEventSource'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (v: unknown) => {
  toBe: (x: unknown) => void
  toEqual: (x: unknown) => void
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

// 같은 브라우저 (탭들이 함께 쓰는 잠금 · 채널)
function makeBrowser() {
  type Waiter = { tab: number; cb: () => Promise<unknown>; done: (v?: unknown) => void; fail: (e: unknown) => void }
  const held = new Map<string, Waiter | undefined>()
  const queue = new Map<string, Waiter[]>()
  const grant = (name: string) => {
    if (held.get(name)) return
    const next = (queue.get(name) ?? []).shift()
    if (!next) return
    held.set(name, next)
    queueMicrotask(() => {
      next.cb().then(() => {
        if (held.get(name) !== next) return
        held.set(name, undefined)
        next.done()
        grant(name)
      })
    })
  }
  const locksFor = (tab: number): NonNullable<StreamEnv['locks']> => ({
    request: (name, { signal }, cb) =>
      new Promise((done, fail) => {
        const w: Waiter = { tab, cb, done, fail }
        queue.set(name, [...(queue.get(name) ?? []), w])
        signal?.addEventListener('abort', () => {
          const q = queue.get(name) ?? []
          if (q.includes(w)) {
            queue.set(name, q.filter((x) => x !== w))
            fail(new Error('AbortError'))
          }
        })
        grant(name)
      }),
  })
  // 탭이 닫힘: 브라우저가 그 탭의 잠금을 풀고 채널을 닫는다 (탭 안의 정리 코드는 돌지 않음)
  const killTab = (tab: number) => {
    for (const [name, w] of held) {
      if (w?.tab === tab) {
        held.set(name, undefined)
        grant(name)
      }
    }
    for (const [name, q] of queue) queue.set(name, q.filter((w) => w.tab !== tab))
    for (const c of channels) if (c.tab === tab) c.closed = true
    for (const s of sources) if (s.tab === tab) s.readyState = 2
  }

  type Chan = { tab: number; name: string; closed: boolean; onmessage: ((e: { data: unknown }) => void) | null }
  const channels: Chan[] = []
  const channelFor = (tab: number) =>
    class {
      c: Chan
      constructor(name: string) {
        this.c = { tab, name, closed: false, onmessage: null }
        channels.push(this.c)
      }
      set onmessage(fn: ((e: { data: unknown }) => void) | null) {
        this.c.onmessage = fn
      }
      get onmessage() {
        return this.c.onmessage
      }
      postMessage(m: unknown) {
        const from = this.c
        if (from.closed) return
        const data = structuredClone(m)
        queueMicrotask(() => {
          for (const c of channels) if (c !== from && !c.closed && c.name === from.name) c.onmessage?.({ data })
        })
      }
      close() {
        this.c.closed = true
      }
    }

  type Src = {
    tab: number
    url: string
    readyState: number
    listeners: Map<string, ((e: { data?: unknown }) => void)[]>
    onerror: ((e: unknown) => void) | null
    emit: (name: string, data?: string) => void
    fail: (closed: boolean) => void
    close: () => void
    addEventListener: (name: string, fn: (e: { data?: unknown }) => void) => void
  }
  const sources: Src[] = []
  const sourceFor = (tab: number) => {
    const ES = function (this: Src, url: string) {
      const s: Src = {
        tab,
        url,
        readyState: 0,
        listeners: new Map(),
        onerror: null,
        emit(name, data) {
          if (name === 'open') s.readyState = 1
          for (const fn of s.listeners.get(name) ?? []) fn({ data })
        },
        fail(closed) {
          s.readyState = closed ? 2 : 0
          s.onerror?.({})
        },
        close() {
          s.readyState = 2
        },
        addEventListener(name, fn) {
          s.listeners.set(name, [...(s.listeners.get(name) ?? []), fn])
        },
      }
      sources.push(s)
      return s
    } as unknown as NonNullable<StreamEnv['EventSource']>
    Object.defineProperty(ES, 'CLOSED', { value: 2 })
    return ES
  }

  const timers: { fn: () => void; ms: number; id: number }[] = []
  let tid = 0
  const tab = (n: number, { shared = true } = {}) =>
    createSharedStreams({
      locks: shared ? locksFor(n) : undefined,
      BroadcastChannel: shared ? (channelFor(n) as unknown as StreamEnv['BroadcastChannel']) : undefined,
      EventSource: sourceFor(n),
      setTimeout: (fn, ms) => {
        timers.push({ fn, ms, id: ++tid })
        return tid
      },
      clearTimeout: (id) => {
        const i = timers.findIndex((t) => t.id === id)
        if (i >= 0) timers.splice(i, 1)
      },
    })
  const live = () => sources.filter((s) => s.readyState !== 2)
  return { tab, sources, live, killTab, timers }
}

const OPTS = { channel: 'voice.shell', events: ['cue'] } as const
const URL = '/api/voice/stream'

function recorder() {
  const got: string[] = []
  return {
    got,
    h: {
      onEvent: (name: string, data: string) => got.push(`${name}:${data}`),
      onOpen: () => got.push('open'),
      onError: () => got.push('error'),
    },
  }
}

describe('sharedEventSource: 탭들이 연결 하나를 나눠 씀', () => {
  it('잠금을 얻은 탭만 연결을 열고, 받은 사건을 모든 탭에 나눔', async () => {
    const b = makeBrowser()
    const tabs = [1, 2, 3, 4, 5].map((n) => b.tab(n))
    const recs = tabs.map(() => recorder())
    tabs.forEach((t, i) => t(URL, OPTS, recs[i].h))
    await flush()
    expect(b.sources.length).toBe(1)
    expect(b.sources[0].tab).toBe(1)
    expect(b.sources[0].url).toBe(URL)
    b.sources[0].emit('open')
    b.sources[0].emit('cue', '{"n":1}')
    b.sources[0].emit('ping', 'x') // events에 없는 이름은 나누지 않음
    await flush()
    for (const r of recs) expect(r.got).toEqual(['open', 'cue:{"n":1}'])
  })

  it('잠금을 못 얻은 탭은 채널만 듣고, 나중에 들어와도 붙어 있음을 한 번 알림', async () => {
    const b = makeBrowser()
    const r1 = recorder()
    b.tab(1)(URL, OPTS, r1.h)
    await flush()
    b.sources[0].emit('open')
    await flush()
    const r2 = recorder()
    b.tab(2)(URL, OPTS, r2.h)
    await flush()
    expect(b.sources.length).toBe(1)
    expect(r2.got).toEqual(['open']) // ask → state 답
    b.sources[0].emit('cue', 'a')
    await flush()
    expect(r2.got).toEqual(['open', 'cue:a'])
  })

  it('같은 탭 안의 두 번째 구독자는 연결을 더 열지 않음', async () => {
    const b = makeBrowser()
    const t = b.tab(1)
    const r1 = recorder()
    const r2 = recorder()
    t(URL, OPTS, r1.h)
    await flush()
    b.sources[0].emit('open')
    t(URL, OPTS, r2.h)
    b.sources[0].emit('cue', 'z')
    expect(b.sources.length).toBe(1)
    expect(r2.got).toEqual(['open', 'cue:z'])
  })

  it('듣는 탭의 구독자가 0이 되면 잠금을 놓고, 기다리던 탭이 이어받아 다시 엶', async () => {
    const b = makeBrowser()
    const r1 = recorder()
    const r2 = recorder()
    const quit1 = b.tab(1)(URL, OPTS, r1.h)
    b.tab(2)(URL, OPTS, r2.h)
    await flush()
    b.sources[0].emit('open')
    await flush()
    quit1()
    await flush()
    expect(b.sources[0].readyState).toBe(2)
    expect(b.sources.length).toBe(2)
    expect(b.sources[1].tab).toBe(2)
    b.sources[1].emit('open')
    b.sources[1].emit('cue', 'next')
    await flush()
    expect(r2.got).toEqual(['open', 'open', 'cue:next']) // 두 번째 open = 이어받음 (놓친 것 다시 읽기의 신호)
    expect(r1.got).toEqual(['open'])
  })

  it('듣는 탭이 닫히면(정리 코드 없이) 남은 탭이 이어받아 다른 탭에도 나눔', async () => {
    const b = makeBrowser()
    const recs = [1, 2, 3].map(() => recorder())
    ;[1, 2, 3].forEach((n, i) => b.tab(n)(URL, OPTS, recs[i].h))
    await flush()
    b.sources[0].emit('open')
    await flush()
    b.killTab(1)
    await flush()
    expect(b.live().length).toBe(1)
    expect(b.live()[0].tab).toBe(2)
    b.live()[0].emit('open')
    b.live()[0].emit('cue', 'after')
    await flush()
    expect(recs[2].got).toEqual(['open', 'open', 'cue:after'])
  })

  it('잠금을 기다리던 탭이 그만두면 기다림을 거두고 연결을 열지 않음', async () => {
    const b = makeBrowser()
    b.tab(1)(URL, OPTS, recorder().h)
    const quit2 = b.tab(2)(URL, OPTS, recorder().h)
    await flush()
    quit2()
    b.killTab(1)
    await flush()
    expect(b.live().length).toBe(0)
  })

  it('다시 붙기: 브라우저가 붙이는 중이면 기다리고, 닫히면 1초 · 2초 … 뒤 다시 엶 (open이면 1초로)', async () => {
    const b = makeBrowser()
    const r1 = recorder()
    const r2 = recorder()
    b.tab(1)(URL, OPTS, r1.h)
    b.tab(2)(URL, OPTS, r2.h)
    await flush()
    b.sources[0].fail(false)
    expect(b.timers.length).toBe(0)
    b.sources[0].fail(true)
    expect(b.timers.map((t) => t.ms)).toEqual([1000])
    b.timers.shift()!.fn()
    expect(b.sources.length).toBe(2)
    b.sources[1].fail(true)
    expect(b.timers.map((t) => t.ms)).toEqual([2000])
    b.timers.shift()!.fn()
    b.sources[2].emit('open')
    b.sources[2].fail(true)
    expect(b.timers.map((t) => t.ms)).toEqual([1000])
    await flush()
    expect(r2.got).toEqual(['error', 'error', 'error', 'open', 'error'])
  })

  it('물러서기: locks나 BroadcastChannel이 없으면 탭마다 직접 연결', async () => {
    const b = makeBrowser()
    const r1 = recorder()
    const r2 = recorder()
    b.tab(1, { shared: false })(URL, OPTS, r1.h)
    b.tab(2, { shared: false })(URL, OPTS, r2.h)
    await flush()
    expect(b.sources.length).toBe(2)
    b.sources[1].emit('cue', 'own')
    expect(r1.got).toEqual([])
    expect(r2.got).toEqual(['cue:own'])
  })

  it('흐름 이름이 다르면 연결도 따로 (음성 · 에이전트 공간)', async () => {
    const b = makeBrowser()
    const t = b.tab(1)
    t(URL, OPTS, recorder().h)
    t('/api/agents/stream', { channel: 'agents', events: ['event'] }, recorder().h)
    await flush()
    expect(b.sources.map((s) => s.url)).toEqual([URL, '/api/agents/stream'])
  })
})
