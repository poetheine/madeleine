import type { PictureAnswer, PictureFacts, PicturePlace, ThreadPicture } from '@/entities/session'

// 스레드의 그림을 언제 받고 언제 놓나 (#227, docs/plan/plan-thread-media.md 5절 10 · 6-1절 1 · 4 · 10). 화면 요소를 모르는 순수한 살림 — 시험: apps/core/test/session-pictures.test.ts
// - 화면에 가까운 것부터 한 번에 둘까지 받는다. 들고 있는 것은 열두 장, 모두 더해 약 6,700만 화소까지. 넘으면 먼 것부터 놓는다
// - 멈춰 있으면 같은 답이 나온다: 가까운 차례로 자리를 채우고, 자리에 못 든 것은 받지 않는다 → 받고 놓기를 되풀이하지 않는다
// - 새 줄이 붙거나 창으로 돌아오면(recheck) 보이는 것만 판이 그대로인지 다시 묻는다

export const MAX_HELD = 12
export const MAX_PIXELS_ONE = 32 * 1024 * 1024 // 서버의 한도와 같다
export const MAX_PIXELS_HELD = 2 * MAX_PIXELS_ONE
export const AT_ONCE = 2

export type Phase = 'empty' | 'shown' | 'gone' | 'broken' | 'big' | 'moved' | 'failed'
export interface Shot {
  phase: Phase
  busy: boolean
  url?: string // shown일 때만
  blob?: Blob
  facts?: Partial<PictureFacts>
}
export const EMPTY: Shot = { phase: 'empty', busy: false }

interface Entry {
  place: PicturePlace
  shot: Shot
  users: number
  near: boolean
  seen: number // 마지막으로 가까웠던 차례
  stale: boolean
  going: AbortController | null
}

export interface PictureEnv {
  read: (place: PicturePlace, have: string | null, signal: AbortSignal) => Promise<PictureAnswer>
  distance: (key: string) => number // 화면 가운데까지
  makeUrl: (blob: Blob) => string
  dropUrl: (url: string) => void
}

export const keyOf = (p: PicturePlace) => `${p.line}:${p.part}:${p.n}:${p.mark}`

export type Pictures = ReturnType<typeof createPictures>
export function createPictures(env: PictureEnv) {
  const all = new Map<string, Entry>()
  const ears = new Map<string, Set<() => void>>()
  let front: string | null = null // 크게 보는 것
  let clock = 0
  let running = 0

  const tell = (key: string, e: Entry, shot: Shot) => {
    e.shot = shot
    for (const fn of ears.get(key) ?? []) fn()
  }
  const drop = (key: string, e: Entry) => {
    e.going?.abort()
    e.going = null
    const { url, facts, busy } = e.shot
    if (url) env.dropUrl(url)
    if (url || busy) tell(key, e, { phase: 'empty', busy: false, facts })
  }

  async function load(key: string, e: Entry) {
    const going = new AbortController()
    e.going = going
    e.stale = false
    running++
    tell(key, e, { ...e.shot, busy: true })
    let got: PictureAnswer
    try {
      got = await env.read(e.place, e.shot.url ? (e.shot.facts?.v ?? null) : null, going.signal)
    } catch {
      got = { state: 'failed' }
    }
    running--
    if (e.going === going) {
      e.going = null
      const { url, facts } = e.shot
      if (got.state === 'same') tell(key, e, { ...e.shot, busy: false })
      else {
        if (got.state === 'ok') tell(key, e, { phase: 'shown', busy: false, url: env.makeUrl(got.blob), blob: got.blob, facts: got.facts })
        else tell(key, e, { phase: got.state, busy: false, facts: got.state === 'big' ? { size: got.size, w: got.w, h: got.h } : facts })
        if (url) env.dropUrl(url)
      }
    }
    arrange()
  }

  function arrange() {
    const wanted = (key: string, e: Entry) => e.near || key === front
    const rows = [...all].filter(([key, e]) => e.shot.url || e.going || (wanted(key, e) && (e.shot.phase === 'empty' || e.stale)))
    const rank = new Map(rows.map(([key, e]) => [key, key === front ? -1 : e.near ? env.distance(key) : Number.MAX_VALUE]))
    rows.sort(([a, x], [b, y]) => rank.get(a)! - rank.get(b)! || (x.near ? 0 : y.seen - x.seen))
    let count = 0
    let pixels = 0
    const next: [string, Entry][] = []
    for (const [key, e] of rows) {
      const { w, h } = e.shot.facts ?? {}
      const px = w && h ? w * h : MAX_PIXELS_ONE
      if (count >= MAX_HELD || pixels + px > MAX_PIXELS_HELD) {
        drop(key, e)
        continue
      }
      count++
      pixels += px
      if (!e.going && wanted(key, e) && (e.shot.phase === 'empty' || e.stale)) next.push([key, e])
    }
    for (const [key, e] of next) if (running < AT_ONCE) void load(key, e)
  }

  return {
    arrange,
    get: (key: string): Shot => all.get(key)?.shot ?? EMPTY,
    subscribe(key: string, fn: () => void) {
      const set = ears.get(key) ?? new Set()
      ears.set(key, set.add(fn))
      return () => {
        set.delete(fn)
        if (!set.size) ears.delete(key)
      }
    },
    // 그 그림을 그리는 곳이 생겼다. 돌려준 것을 부르면 떠난 것이고, 마지막이 떠나면 놓는다
    add(place: PicturePlace, facts: Partial<PictureFacts>) {
      const key = keyOf(place)
      const e = all.get(key) ?? { place, shot: { ...EMPTY, facts }, users: 0, near: false, seen: 0, stale: false, going: null }
      e.users++
      all.set(key, e)
      return () => {
        if (--e.users) return
        drop(key, e)
        all.delete(key)
        arrange()
      }
    },
    near(key: string, near: boolean) {
      const e = all.get(key)
      if (!e || e.near === near) return
      e.near = near
      e.seen = ++clock
    },
    // 누른 것: 아직 보지 않은 것을 보거나, 안 된 것을 다시 읽는다
    ask(key: string) {
      const e = all.get(key)
      if (!e) return
      e.near = true
      e.seen = ++clock
      if (!e.going && !e.shot.url) tell(key, e, { phase: 'empty', busy: false, facts: e.shot.facts })
      arrange()
    },
    front(key: string | null) {
      front = key
      arrange()
    },
    // 브라우저가 풀지 못했다
    unreadable(key: string, url: string) {
      const e = all.get(key)
      if (!e || e.shot.url !== url) return
      env.dropUrl(url)
      tell(key, e, { phase: 'broken', busy: false, facts: e.shot.facts })
    },
    recheck() {
      for (const e of all.values()) if (e.shot.phase !== 'empty' && e.shot.phase !== 'moved') e.stale = true
      arrange()
    },
    // 다른 세션으로 가거나 갈무리 보기를 켰다: 받던 것을 끊고 받은 것을 거둔다
    clear() {
      front = null
      for (const [key, e] of all) {
        e.near = false
        drop(key, e)
      }
    },
  }
}

// 상자로 그릴 수 있나. 상자의 크기는 이것의 수로만 정한다 — 그림을 받은 뒤에 바뀌지 않게
export const boxable = (p: ThreadPicture) => p.state === 'ok' || p.state === 'ask' || p.state === 'broken'

// 긴 이름은 가운데를 줄인다: 끝의 판 번호가 보이게 뒤 조각을 남긴다
const TAIL = 12
export function splitName(name: string): [string, string] {
  const chars = Array.from(name.normalize('NFC'))
  return chars.length <= TAIL ? ['', chars.join('')] : [chars.slice(0, -TAIL).join(''), chars.slice(-TAIL).join('')]
}
