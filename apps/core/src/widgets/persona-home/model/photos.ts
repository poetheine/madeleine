// 카드 배경의 그림 파일을 받아 두기 (이슈 #264, docs/security/security-card-style.md CS15 ~ CS17). 열쇠 머리가 붙어야 해서 CSS의 주소로 바로 부르지 않고, fetch로 받아 blob: 주소로 그린다.
// 같은 그림은 카드가 몇이든 한 번만 받고, 쓰는 카드가 없으면 놓는다. 이름은 알지 못한다 — 지문으로만 묻는다
export type PhotoTools = {
  get: (print: string, signal: AbortSignal) => Promise<Blob>
  url: (blob: Blob) => string
  drop: (url: string) => void
  decode: (url: string) => Promise<unknown>
  later: (job: () => void, ms: number) => number
}
// blob:은 우리 출처로 열리므로 글 파일이 섞이면 안 된다
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const TIMEOUT = 20_000
const TOOLS: PhotoTools = {
  get: async (print, signal) => {
    const r = await fetch(`/api/card-images/${print}`, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]) })
    if (!r.ok || !TYPES.includes(r.headers.get('content-type') ?? '')) throw new Error('picture')
    return r.blob()
  },
  url: (blob) => URL.createObjectURL(blob),
  drop: (url) => URL.revokeObjectURL(url),
  decode: async (url) => {
    const img = new Image()
    img.src = url
    await img.decode()
  },
  later: (job, ms) => window.setTimeout(job, ms),
}
const AT_ONCE = 3 // 한 번에 받고 푸는 그림의 수
const LINGER = 5000 // ms. 화면 가까이를 살짝 드나드는 카드가 되풀이해 받지 않게

type One = { users: number; stop: AbortController; url?: string; ready: Promise<string>; idle: number }
export function createPhotos(tools: PhotoTools = TOOLS) {
  const all = new Map<string, One>()
  const bad = new Set<string>() // 못 받았거나 못 푼 것: 다시 읽을 때까지 묻지 않는다
  const heard = new Set<() => void>()
  let failures = 0 // 못 받은 그림이 달라질 때만 오른다: 홈 전체는 이때만 다시 그린다
  const tell = (failed = false) => {
    if (failed) failures++
    heard.forEach((f) => f())
  }
  let busy = 0
  const line: (() => void)[] = []
  const turn = () => (busy < AT_ONCE ? (busy++, Promise.resolve()) : new Promise<void>((go) => line.push(go)))
  const next = () => {
    const go = line.shift()
    if (go) go()
    else busy--
  }

  const fetchOne = async (print: string, stop: AbortController): Promise<string> => {
    await turn()
    let url: string | undefined
    try {
      stop.signal.throwIfAborted()
      url = tools.url(await tools.get(print, stop.signal))
      await tools.decode(url)
      stop.signal.throwIfAborted()
      all.get(print)!.url = url
      tell()
      return url
    } catch (e) {
      if (url) tools.drop(url)
      if (!stop.signal.aborted) {
        all.delete(print)
        bad.add(print)
        tell(true)
      }
      throw e
    } finally {
      next()
    }
  }
  const letGo = (print: string) => {
    const one = all.get(print)
    if (!one) return
    all.delete(print)
    one.stop.abort()
    if (one.url) tools.drop(one.url)
    tell()
  }
  // 쓰는 동안 붙든다. 돌려주는 함수로 놓는다
  const take = (print: string): { ready: Promise<string>; leave: () => void } => {
    let one = all.get(print)
    if (!one) {
      const stop = new AbortController()
      one = { users: 0, stop, ready: Promise.resolve(''), idle: 0 }
      all.set(print, one)
      one.ready = fetchOne(print, stop)
      one.ready.catch(() => undefined)
    }
    const mine = one
    mine.users++
    let left = false
    return {
      ready: mine.ready,
      leave: () => {
        if (left) return
        left = true
        if (--mine.users) return
        const idle = ++mine.idle
        tools.later(() => mine.users === 0 && mine.idle === idle && all.get(print) === mine && letGo(print), LINGER)
      },
    }
  }
  return {
    take,
    urlOf: (print: string) => all.get(print)?.url,
    failed: (print: string) => bad.has(print),
    failures: () => failures,
    subscribe: (f: () => void) => {
      heard.add(f)
      return () => void heard.delete(f)
    },
    // 홈을 다시 읽었다 → 못 받던 것을 한 번 더
    forgive: () => {
      if (!bad.size) return
      bad.clear()
      tell(true)
    },
    // 갈무리 보기를 켰다 → 받은 것을 모두 바로 놓는다 (CS16)
    clear: () => [...all.keys()].forEach(letGo),
  }
}
export type Photos = ReturnType<typeof createPhotos>
export const photos = createPhotos()
