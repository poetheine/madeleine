// 사람이 친 글을 이 브라우저에 쓰는 한 길 (docs/plan/plan-memo-pruning.md 2절 규칙 1 · 3, 이슈 #170 걸음 1).
// 쓰고 다시 읽어 같을 때만 남은 것으로 친다. 글은 기록 · 콘솔 · 서버 어디에도 보내지 않는다
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export type Area<K extends keyof Store = keyof Store> = () => Pick<Store, K> // 저장소를 부르는 것부터 던질 수 있어 함수로
export const local: Area = () => window.localStorage
export const session: Area = () => window.sessionStorage

// blocked = 브라우저가 저장을 막음 · full = 꽉 참 · lost = 썼는데 다시 읽으니 다름
export type Why = 'blocked' | 'full' | 'lost'
export const WHY: Record<Why, string> = {
  blocked: '이 브라우저가 저장을 막았다',
  full: '이 브라우저의 저장 자리가 꽉 찼다',
  lost: '썼지만 다시 읽히지 않는다',
}

const whyOf = (e: unknown): Why => (/quota/i.test((e as { name?: string } | null)?.name ?? '') ? 'full' : 'blocked')

// 자리가 모자랄 때 걷어도 되는 것을 하나 걷는다 (걷었으면 참). 무엇을 걷어도 되는지는 그 자료의 임자가 안다
let spare: (() => boolean) | null = null
export const whenFull = (free: () => boolean) => void (spare = free)

// 남았으면 null, 아니면 까닭. 꽉 찼으면 걷어도 되는 것을 걷으며 다시 해 본다
export function put(key: string, raw: string, area: Area<'getItem' | 'setItem'> = local): Why | null {
  for (;;) {
    const why = write(key, raw, area)
    if (why !== 'full' || area !== local || !spare?.()) return why
  }
}
function write(key: string, raw: string, area: Area<'getItem' | 'setItem'>): Why | null {
  try {
    const store = area()
    store.setItem(key, raw)
    return store.getItem(key) === raw ? null : 'lost'
  } catch (e) {
    return whyOf(e)
  }
}

export function readRaw(key: string, area: Area<'getItem'> = local): string | null {
  try {
    return area().getItem(key)
  } catch {
    return null
  }
}

export function drop(key: string, area: Area<'removeItem'> = local): Why | null {
  try {
    area().removeItem(key)
    return null
  } catch (e) {
    return whyOf(e)
  }
}

export function keysOf(prefix: string, area: Area<'key' | 'length'> = local): string[] {
  try {
    const store = area()
    return Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => k !== null && k.startsWith(prefix))
  } catch {
    return []
  }
}

// 저장하지 못한 글은 여기(이 문서의 기억)에 — 화면이 내려갔다 돌아와도 남는다. 하나라도 있으면 새로 고치거나 닫을 때 브라우저가 한 번 묻는다
const held = new Map<string, unknown>()
const ask = (e: BeforeUnloadEvent) => e.preventDefault()
export function hold(key: string, value: unknown) {
  held.set(key, value)
  window.addEventListener('beforeunload', ask)
}
export function release(key: string) {
  if (held.delete(key) && held.size === 0) window.removeEventListener('beforeunload', ask)
}
export const heldAt = <T>(key: string) => held.get(key) as T | undefined
export const heldKeys = (prefix: string) => [...held.keys()].filter((k) => k.startsWith(prefix))

// 겹치지 않는 이름 (UUID). randomUUID는 127.0.0.1 · https에서만 있다
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 15) | 64
  b[8] = (b[8] & 63) | 128
  const h = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('')
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-')
}

// 다른 탭과 겹치지 않게 한 번에 하나씩 (Web Locks). 없거나 막혔으면 바로 한다 — 다시 읽어 견주는 일은 fn 안에 있다
export async function withLock<T>(key: string, fn: () => T): Promise<T> {
  let ran: { value: T } | undefined
  const run = () => (ran ??= { value: fn() }).value
  try {
    if (typeof navigator === 'undefined' || !navigator.locks) return run()
    return await navigator.locks.request(key, async () => run())
  } catch {
    return run()
  }
}
