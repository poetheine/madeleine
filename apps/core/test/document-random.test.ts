// @vitest-environment jsdom
// 친 글은 사람이 버리거나 이어 고치기 전까지 파일 · 브라우저 · 화면 가운데 한 곳에 늘 있다 (docs/security/security-documents.md DC6 · DC17 ~ DC19). 글은 지어낸 것이다.
// 탭 둘(저장소는 하나, 문서의 기억은 따로) · 저장소의 세 처지(됨 · 꽉 참 · 막힘) · 늦은 답 · 잃은 답 · 409 · 밖에서 고침 · 사라짐 · 읽을 수 없음 · 다시 읽기 · 나가기 · 덮개를 섞는다.
// 화면은 그리지 않고 상태(useDocument)만 돌린다. 씨앗은 고정이다
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
G.__MADELEINE_SITE__ = 'author'
G.IS_REACT_ACT_ENVIRONMENT = true
const PREFIX = 'madeleine.document.draft.mock.'
const MEMORY = ['document:mock', 'document:mock:beside']

// ── 저장소의 처지 ──
let mode: 'ok' | 'full' | 'blocked' = 'ok'
const real = { get: Storage.prototype.getItem, set: Storage.prototype.setItem }
Storage.prototype.getItem = function (k) {
  if (mode === 'blocked') throw new DOMException('막힘', 'SecurityError')
  return real.get.call(this, k)
}
Storage.prototype.setItem = function (k, v) {
  if (mode !== 'ok') throw new DOMException('안 됨', mode === 'full' ? 'QuotaExceededError' : 'SecurityError')
  real.set.call(this, k, v)
}
afterAll(() => Object.assign(Storage.prototype, { getItem: real.get, setItem: real.set }))
const stored = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) => k.startsWith(PREFIX)).map((k) => JSON.parse(real.get.call(localStorage, k)!).text as string)

// ── 탭 ── 모듈을 따로 읽어 기억을 나눈다
type Tab = { hook: Any; draft: Any; ui: Any; api: Any }
const tabs: Tab[] = []
let act: Any, render: Any, h: Any
beforeAll(async () => {
  ;({ act, render } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any)
  ;({ createElement: h } = (await import('../node_modules/react/index.js')) as Any)
  for (let i = 0; i < 2; i++) {
    vi.resetModules()
    tabs.push({ hook: ((await import('../src/pages/document/model/useDocument')) as Any).useDocument, draft: await import('../src/shared/draft'), ui: null, api: null })
  }
})

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
type Disk = string | null | false // false = 읽을 수 없음
const printOf = (t: string) => `p:${t}`
const seen = new Map<string, number>()

async function play(seed: number, steps: number) {
  const r = random(seed)
  const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)]
  const trail: string[] = []
  let disk: Disk = pick(['열 때', null])
  let n = 0
  const owed = new Set<string>() // 친 글 가운데 아직 파일에 간 적이 없는 것
  const written = (t: string) => ((disk = t), owed.delete(t))
  const view = () => (disk === null ? { state: 'none' } : disk === false ? { state: 'unreadable', why: 'place' } : { state: 'ready', text: disk, print: printOf(disk), editedAt: '2026-12-01T00:00:00.000Z' })
  const wait: { go: () => void; what: string; born: number }[] = []
  let clock = 0
  const savedAt = new Map<Tab, number>()
  G.fetch = (_url: string, init: Any = {}) =>
    new Promise<Response>((done, fail) => {
      const put = init.method === 'PUT' ? JSON.parse(init.body) : null
      const run = (): [number, object] => {
        if (!put) return [200, view()]
        const now = disk
        if (now === false || (now === null ? put.base !== null : put.base !== printOf(now))) return [409, { detail: 'x', now: view() }]
        written(put.text)
        return [200, { print: printOf(put.text), editedAt: '2026-12-02T00:00:00.000Z' }]
      }
      const early = r() < 0.5 ? run() : null // 서버가 일한 때와 답이 닿는 때는 다르다
      const fate = r()
      wait.push({
        what: put ? 'PUT' : 'GET',
        born: clock,
        go: () => {
          if (init.signal?.aborted) return fail(new DOMException('끊음', 'AbortError'))
          const [status, body] = early ?? (fate < 0.07 && put ? [500, {}] : run())
          if (fate > 0.92) return fail(new TypeError('답을 잃음'))
          done(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
        },
      })
    })
  const boxes = () => tabs.filter((t) => t.ui && t.api?.doc)
  const shown = () => boxes().flatMap((t) => [t.api.doc.text, ...t.api.doc.asides.map((a: Any) => a.text)])
  const held = () => tabs.flatMap((t) => MEMORY.flatMap((k) => [t.draft.heldAt(k) ?? []].flat().map((x: Any) => x.text)))
  // 사람이 버리거나 이어 고친 글. 되살린 글 하나를 두 탭이 함께 보고 있으면 어느 화면에도 없을 때 세기를 그친다 — 한 탭이 이어 고쳐 버리면 같은 열쇠의 앞 글도 걷힌다
  const replaced = new Set<string>()
  const settle = () => {
    const now = shown()
    for (const text of replaced) if (!now.includes(text)) owed.delete(text)
  }
  const drop = (text: string) => (replaced.add(text), settle())
  const open = (t: Tab) => act(async () => {
    const View = () => ((t.api = t.hook('mock')), null)
    t.ui = render(h(View))
  })
  const close = (t: Tab) => act(async () => {
    t.ui.unmount()
    savedAt.delete(t)
    t.ui = t.api = null
  })
  const answer = async () => {
    const at = Math.floor(r() * wait.length)
    const [one] = wait.splice(at, 1)
    const before = boxes().map((t) => [t, t.api.doc.text, t.api.changed, t.api.note] as const)
    await act(async () => {
      one.go()
      for (let i = 0; i < 8; i++) await Promise.resolve()
    })
    for (const [t, text, changed, note] of before) {
      if (t.api && one.what === 'PUT' && t.api.note === '저장했다' && note !== '저장했다') savedAt.set(t, clock)
      if (t.api && one.what === 'GET' && one.born < (savedAt.get(t) ?? -1)) expect([seed, '저장보다 먼저 물은 답이 글을 되돌렸다', t.api.doc.text]).toEqual([seed, '저장보다 먼저 물은 답이 글을 되돌렸다', text])
      if (changed && t.api) expect([seed, '답이 칸의 글을 바꿨다', one.what, t.api.doc.text]).toEqual([seed, '답이 칸의 글을 바꿨다', one.what, text])
      if (t.api?.note === '저장했다') expect([seed, '저장했다는데 더 친 글이 있다', t.api.changed]).toEqual([seed, '저장했다는데 더 친 글이 있다', false])
    }
  }

  const step = async (): Promise<string> => {
    const t = pick(tabs)
    const x = r()
    if (x < 0.05) return (mode = pick(['ok', 'ok', 'full', 'blocked'])), `저장소 ${mode}`
    if (x < 0.1) return (disk = pick([`밖 ${++n}`, `밖 ${++n}`, null, false])), `밖에서 ${disk}`
    if (x < 0.3 && wait.length) return await answer(), '답'
    if (x < 0.4) return await act(async () => void vi.advanceTimersByTime(pick([100, 500]))), '때가 감'
    if (!t.ui) return await open(t), '열기'
    if (!t.api.doc) return 'ㅡ'
    const { doc } = t.api
    if (x < 0.62) {
      const [was, next] = [doc.text, `글 ${++n}`]
      await act(async () => t.api.onText(next))
      drop(was)
      owed.add(next)
      return '치기'
    }
    if (x < 0.74) return await act(async () => void t.api.save(t.api.doc.text, r() < 0.4)), '저장'
    if (x < 0.8 && doc.conflict && doc.conflict.state !== 'unreadable') return await act(async () => t.api.openFile()), '파일의 글을 열기'
    if (x < 0.83) return await act(async () => t.api.reload()), '다시 읽기'
    if (x < 0.85 && !t.api.busy && doc.file.state !== 'unreadable') return await act(async () => t.api.discard()), drop(doc.text), '버리기'
    if (x < 0.87 && doc.asides.length) {
      const a = pick(doc.asides) as Any
      await act(async () => t.api.dropAside(a))
      return drop(a.text), '옆의 글 버리기'
    }
    if (x < 0.94) {
      // 두고 나가기: 남겼다고 할 때만 나간다. 나간 뒤에는 기억이 아니라 정말 저장소에 있어야 한다
      let left = false
      const mine = [doc.text, ...doc.asides.map((a: Any) => a.text)].filter((text) => owed.has(text))
      await act(async () => void (left = t.api.keep()))
      if (!left) return '못 나감'
      await close(t)
      for (const text of mine) expect([seed, '두고 나갔는데 없다', text, stored().includes(text) || !owed.has(text)]).toEqual([seed, '두고 나갔는데 없다', text, true])
      return '두고 나가기'
    }
    if (x < 0.96) return await close(t), '덮개'
    return 'ㅡ'
  }
  for (let i = 0; i < steps; i++) {
    clock = i
    const what = await step()
    trail.push(what)
    settle()
    seen.set(what.split(' ')[0], (seen.get(what.split(' ')[0]) ?? 0) + 1)
    const there = new Set([...stored(), ...shown(), ...held()])
    const lost = [...owed].filter((text) => !there.has(text) && disk !== text)
    if (lost.length) throw new Error(`씨앗 ${seed}, ${i}째: ${lost.join()}이 사라졌다 ← ${trail.slice(-14).join(' · ')}`)
  }
  mode = 'ok'
  for (const t of tabs) if (t.ui) await close(t)
  for (const t of tabs) for (const k of MEMORY) t.draft.release(k)
  localStorage.clear()
}

describe('친 글은 한 곳에 늘 있다', () => {
  it('씨앗 500개', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      for (let seed = 1; seed <= 500; seed++) await play(seed, 90)
    } finally {
      vi.useRealTimers()
    }
    // 섞은 일이 정말 일어났나
    for (const what of ['치기', '저장', '답', '파일의', '다시', '버리기', '옆의', '두고', '못', '덮개', '저장소', '밖에서']) expect([what, (seen.get(what) ?? 0) > 20]).toEqual([what, true])
  }, 60_000)
})
