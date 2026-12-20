// 무작위로 섞은 두 브라우저에서도 사용자가 남긴 마지막 글은 브라우저나 표(휴지통 포함) 어딘가에 늘 있다 (이슈 #170, docs/plan/plan-memo-cue.md 9절). 글은 지어낸 것이다.
// 화면 없이 남긴 메모의 저장(kept.ts)과 옮기기(move.ts)만 돌린다. 서버는 지어낸 것이고, 진짜 표와 같은 답을 내는지 아래에서 견준다.
// 섞는 것: 남기기 · 고치기(연 지 오래된 것 포함) · 지우기 · 되돌리기 · 옛 코드 탭의 고침 · 브라우저 바꾸기 · 요청이 오가는 사이의 이 모든 일 ·
//   닿지 않음 · 답을 잃음 · 늦게 처리됨 · 500 · DB 백업과 되돌리기
// 뺀 것 하나: 되돌린 DB에서 다른 글이 앞서 쓴 (이름, rev)에 우연히 다시 이른 메모. 가리지 못한다고 아는 자리라 그 이름의 글은 세지 않고, 뺀 수를 시험이 잰다.
//   짝수 씨앗은 DB를 되돌리지 않고 하나도 빼지 않는다 — 뺀 것이 다른 흠을 가리지 않게
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import { parseMemoPut, type MemoView } from '../../../packages/db/src/memo-rules'
import { listMemos as listRows, putMemo, restoreMemo, trashMemo } from '../../../packages/db/src/memos'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
G.document = dom.window.document
G.__MADELEINE_SITE__ = 'author'
const { addMemo, keptAt, listMemos, putBack, removeMemo, saveMemo } = await import('../src/entities/memo')
const { allKept, isMoved } = await import('../src/entities/memo/model/kept')
const { moveNow, moveSoon, openMove } = await import('../src/entities/memo/model/move')
type Memo = ReturnType<typeof listMemos>[number]

// ── 지어낸 서버 ── 답의 차례는 packages/db/src/memos.ts와 같다
type Row = { uid: string; persona: string | null; text: string; rev: number; gone: boolean; at: string }
const AT = '2026-12-01T00:00:00.000Z'
const view = (r: Row): MemoView => ({ uid: r.uid, persona: r.persona, text: r.text, rev: r.rev, createdAt: AT, updatedAt: r.at, deletedAt: r.gone ? AT : null })
class Server {
  rows = new Map<string, Row>()
  wrote = (_uid: string, _rev: number, _text: string): void => undefined
  put(uid: string, b: { persona: string | null; text: string; updatedAt: string; base: number | null }): [number, unknown] {
    const r = this.rows.get(uid)
    if (!r) {
      this.rows.set(uid, { uid, persona: b.persona, text: b.text, rev: 1, gone: false, at: b.updatedAt })
      this.wrote(uid, 1, b.text)
      return [200, { uid, rev: 1 }]
    }
    if (r.persona !== b.persona || r.gone) return [409, { row: view(r) }]
    if (r.text === b.text) return [200, { uid, rev: r.rev }]
    if (r.rev !== b.base) return [409, { row: view(r) }]
    Object.assign(r, { text: b.text, rev: r.rev + 1, at: b.updatedAt })
    this.wrote(uid, r.rev, r.text)
    return [200, { uid, rev: r.rev }]
  }
  move(uid: string, base: number | null, gone: boolean): [number, unknown] {
    const r = this.rows.get(uid)
    if (!r) return [404, { uid, gone: true }]
    if (r.rev !== base) return [409, { row: view(r) }]
    r.gone = gone
    if (!gone) this.wrote(uid, ++r.rev, r.text)
    return [200, { uid, rev: r.rev }]
  }
  list(persona: string | null, max = 200) {
    const all = [...this.rows.values()].filter((r) => r.persona === persona).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    const live = all.filter((r) => !r.gone)
    const marks = (rows: Row[]) => rows.map(({ uid, rev }) => ({ uid, rev }))
    return { items: live.slice(0, max).map(view), more: live.length > max, live: marks(live), trash: marks(all.filter((r) => r.gone)) }
  }
  ask(method: string, path: string, body: Any): [number, unknown] {
    if (method === 'GET') return [200, this.list(decodeURIComponent(path.split('persona=')[1]) || null, 3)] // 다 싣지 못하는 때도 섞이게 셋만
    const [uid, op] = path.replace('/api/memos/', '').split('/')
    return method === 'PUT' ? this.put(uid, body) : this.move(uid, body.base, op === 'trash')
  }
}

// 같은 씨앗이면 같은 차례
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const store = () => {
  const data = new Map<string, string>()
  return { data, get length() { return data.size }, key: (i: number) => [...data.keys()][i] ?? null, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
}
const turn = () => new Promise<void>((r) => setImmediate(r))
const realTimer = G.setTimeout
const realFetch = G.fetch
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'] }))
afterAll(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Object.assign(G, { setTimeout: realTimer, fetch: realFetch })
})

type Count = { steps: number; requests: number; lost: number; late: number; failed: number; restored: number; undone: number; split: number; left: number; texts: number } // left = 지켜야 할 글 가운데 뺀 것
async function play(seed: number, steps: number, count: Count): Promise<string | null> {
  const rand = rng(seed)
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]
  // 이름과 때도 씨앗에서 — 같은 씨앗이 같은 일을 되풀이하게
  const name = rng(seed ^ 0x5bd1e995)
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `${Array.from({ length: 8 }, () => Math.floor(name() * 16).toString(16)).join('')}-0000-4000-8000-000000000000`)
  let clock = Date.parse('2026-12-20T00:00:00Z')
  const server = new Server()
  const browsers = [store(), store()]
  let on = 0
  let close: (() => void) | null = null
  const history: string[] = []
  const sets = [['ceo'], ['ceo', '@widget-bar'], ['@widget-bar']]
  Object.defineProperty(dom.window, 'localStorage', { configurable: true, get: () => browsers[on] })

  // 지켜야 할 글 → 그 글이 산 이름들. 고치거나 지우면 앞의 글은 놓는다
  const must = new Map<string, string>()
  const outside = new Set<string>()
  const replaced = new Set<string>() // 누군가 보고 고쳐 바꾼 글. 되돌려도 그 고침에 다시 덮일 수 있다
  const seen = new Map<string, string>()
  server.wrote = (uid, rev, text) => {
    const was = seen.get(`${uid} ${rev}`)
    if (was !== undefined && was !== text) outside.add(uid)
    else seen.set(`${uid} ${rev}`, text)
  }
  const missing = () => {
    const there = new Set([...server.rows.values()].map((r) => r.text))
    for (const b of browsers) for (const [k, v] of b.data) if (k.startsWith('madeleine.memo.kept.')) there.add(JSON.parse(v).text)
    return [...must].filter(([text, uid]) => !there.has(text) && !outside.has(uid)).map(([text]) => text)
  }

  let n = 0
  const fresh = () => `글 ${seed}-${++n}`
  const opened: (Memo | null)[] = [null, null] // 고치는 칸을 열어 둔 메모. 그사이 옮겨지거나 바뀔 수 있다
  const taken: Memo[][] = [[], []] // 되돌리기를 누를 수 있는 것
  function user() {
    vi.setSystemTime((clock += 1000))
    const people = ['ceo', '@widget-bar']
    const all = people.flatMap((p) => listMemos(p))
    const r = rand()
    const m = all.length ? pick(all) : null
    if (r < 0.2 || !m) {
      const text = fresh()
      const made = addMemo(pick(people), text) as Any
      must.set(text, made.memo.id)
      history.push(`${on} 남김 ${text}`)
    } else if (r < 0.35) opened[on] = m
    else if (r < 0.65) {
      const from = rand() < 0.5 && opened[on] ? opened[on]! : m
      const text = fresh()
      const saved = saveMemo(from, text) as Any
      must.set(text, saved.memo.id)
      if (!saved.split) {
        must.delete(from.text)
        replaced.add(from.text)
      }
      history.push(`${on} 고침 ${from.text} → ${text}${saved.split ? ' (새 줄)' : ''}`)
      opened[on] = null
    } else if (r < 0.8) {
      const from = rand() < 0.5 && opened[on] ? opened[on]! : m
      const now = keptAt(from) ?? from
      const out = removeMemo(from)
      if (out === 'removed') {
        must.delete(from.text)
        taken[on].push(rand() < 0.5 ? now : from)
      }
      history.push(`${on} 지움 ${from.text} ${out}`)
      opened[on] = null
    } else if (r < 0.94) {
      const back = taken[on].pop()
      if (!back) return
      const saved = putBack(back) as Any
      if (!replaced.has(back.text)) must.set(back.text, saved.memo.id)
      count.undone++
      history.push(`${on} 되돌림 ${back.text}`)
    } else {
      // 옛 코드의 탭: 새 표시를 모른 채 글만 바꾼다
      const at = [...browsers[on].data.keys()].filter((k) => k.startsWith('madeleine.memo.kept.'))
      if (!at.length) return
      const k = pick(at)
      const was = JSON.parse(browsers[on].data.get(k)!) as Memo
      const text = fresh()
      browsers[on].data.set(k, JSON.stringify({ ...was, text }))
      must.delete(was.text)
      replaced.add(was.text)
      must.set(text, was.id)
      history.push(`${on} 옛 탭이 고침 ${was.text} → ${text}`)
    }
  }

  let calm = false // 끝: 모두 닿고 아무 일도 겹치지 않는다
  let busy = 0
  let late: (() => void)[] = []
  G.setTimeout = (f: () => void, ms?: number, ...a: Any[]) => ((ms ?? 0) >= 5000 ? 0 : realTimer(f, ms, ...a)) // 다시 해 보기 · 요청 한도의 때는 여기서 정한다
  G.fetch = async (path: string, init: Any = {}) => {
    const method = init.method ?? 'GET'
    const body = init.body === undefined ? undefined : JSON.parse(init.body)
    count.requests++
    busy++
    try {
      if (!calm) {
        if (rand() < 0.25) user() // 가는 사이
        await turn()
        const r = rand()
        if (r < 0.06) return count.failed++, reply([500, { detail: '탈' }])
        if (r < 0.12) return count.failed++, await Promise.reject(new TypeError('닿지 않음'))
        if (r < 0.2 && method !== 'GET') {
          count.late++
          late.push(() => void server.ask(method, path, body)) // 답은 없고 한참 뒤에 처리된다
          throw new TypeError('끊김')
        }
        const out = server.ask(method, path, body)
        const answer = reply(out) // 이때의 답이다 — 오는 사이 바뀌어도 그대로
        if (out[0] === 409) count.split++
        if (rand() < 0.25) user() // 오는 사이
        await turn()
        if (rand() < 0.12) return count.lost++, await Promise.reject(new TypeError('답을 잃음'))
        return answer
      }
      return reply(server.ask(method, path, body))
    } finally {
      busy--
    }
  }
  const reply = ([status, body]: [number, unknown]) => new Response(JSON.stringify(body), { status })
  const settle = async (most = 400) => {
    for (let i = 0, still = 0; i < most && still < 6; i++) {
      await turn()
      still = busy ? 0 : still + 1
    }
  }
  const screen = (to: number) => {
    close?.()
    on = to
    close = openMove(pick(sets))
  }
  const come = () => dom.window.dispatchEvent(new dom.window.Event('focus'))

  let backup: string | null = null
  screen(0)
  for (let i = 0; i < steps; i++) {
    count.steps++
    const r = rand()
    if (r < 0.55) {
      user()
      moveSoon()
    } else if (r < 0.7) come()
    else if (r < 0.82) screen(rand() < 0.7 ? 1 - on : on)
    else if (r < 0.9 && late.length) late.splice(Math.floor(rand() * late.length), 1)[0]()
    else if (r < 0.95) backup = JSON.stringify([...server.rows])
    else if (r < 0.98 && backup && seed % 2) {
      server.rows = new Map(JSON.parse(backup))
      count.restored++
      history.push('DB를 되돌림')
    }
    if (rand() < 0.6) await settle(1 + Math.floor(rand() * 60))
    const gone = missing()
    if (gone.length) return `씨앗 ${seed} 걸음 ${i}: 사라짐 ${gone.join(', ')}\n${history.slice(-25).join('\n')}`
  }
  // 가라앉힌다: 밀린 것을 처리하고 두 브라우저를 번갈아 연다
  late.forEach((f) => f())
  late = []
  calm = true
  for (const b of [0, 1, 0, 1, 0, 1]) {
    close!()
    await settle()
    on = b
    close = openMove(['ceo', '@widget-bar'])
    await settle()
    const gone = missing()
    if (gone.length) return `씨앗 ${seed} 끝: 사라짐 ${gone.join(', ')}\n${history.slice(-25).join('\n')}`
    if (moveNow().reach !== 'ok' || !allKept().every(isMoved)) return `씨앗 ${seed} 끝: 다 옮기지 못함 ${moveNow().reach} ${JSON.stringify(allKept().filter((m) => !isMoved(m)))}`
  }
  close!()
  const table = new Set([...server.rows.values()].map((r) => r.text))
  const only = [...must].filter(([text, uid]) => !table.has(text) && !outside.has(uid)).map(([text]) => text)
  if (seed % 2 === 0 && outside.size) return `씨앗 ${seed}: 되돌리지 않았는데 (이름, rev)가 겹쳤다`
  count.left += [...must.values()].filter((uid) => outside.has(uid)).length
  count.texts += must.size
  return only.length ? `씨앗 ${seed} 끝: 표에 없음 ${only.join(', ')}\n${history.slice(-25).join('\n')}` : null
}

describe('무작위로 섞기', () => {
  const runs = Number(process.env.MEMO_RUNS ?? 150) // 손으로 더 돌릴 때: MEMO_RUNS=3000 MEMO_SEED=1
  it('남긴 마지막 글은 늘 어딘가에 있고, 가라앉으면 모두 표에 있다', async () => {
    const count: Count = { steps: 0, requests: 0, lost: 0, late: 0, failed: 0, restored: 0, undone: 0, split: 0, left: 0, texts: 0 }
    const first = Number(process.env.MEMO_SEED ?? 1)
    for (let seed = first; seed < first + runs; seed++) expect(await play(seed, 40, count)).toBe(null)
    if (process.env.MEMO_RUNS) console.log(JSON.stringify(count))
    // 섞이지 않은 채 지나가지 않게
    for (const k of ['lost', 'late', 'failed', 'restored', 'undone', 'split'] as const) expect([k, count[k] > runs / 4]).toEqual([k, true])
    expect(count.left).toBeLessThan(count.texts / 10) // 뺀 것이 많으면 이 시험이 보는 것이 없다
  }, 60_000 + runs * 100)
})

describe('지어낸 서버는 진짜 표와 같다', () => {
  let db: LabDb
  beforeAll(async () => {
    db = await openLab(LABS[0], 'memo_random')
    await db.apply(TAGS)
  }, 60_000)
  afterAll(() => db?.drop())
  it('같은 요청에 같은 답', async () => {
    const rand = rng(7)
    const server = new Server()
    const D = db.owner.db
    const plain = (r: Any) => (r.state === 'saved' ? [200, r.rev] : r.state === 'none' ? [404] : [409, r.row.uid, r.row.persona, r.row.text, r.row.rev, r.row.deletedAt !== null])
    const faked = ([status, b]: [number, Any]) => (status === 200 ? [200, b.rev] : status === 404 ? [404] : [409, b.row.uid, b.row.persona, b.row.text, b.row.rev, b.row.deletedAt !== null])
    const kinds = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const uid = `00000000-0000-4000-8000-00000000000${Math.floor(rand() * 8)}`
      const base = rand() < 0.2 ? null : 1 + Math.floor(rand() * 4)
      const r = rand()
      let [real, fake]: unknown[][] = []
      if (r < 0.65) {
        const sent = { persona: rand() < 0.9 ? 'ceo' : null, text: `글 ${Math.floor(rand() * 3)}`, createdAt: AT, updatedAt: new Date(Date.parse(AT) + i * 1000).toISOString(), base }
        const v = parseMemoPut(sent)
        if (!v.ok) throw new Error(v.why)
        ;[real, fake] = [plain(await putMemo(D, uid, v.value)), faked(server.put(uid, sent))]
      } else {
        const gone = r < 0.8
        ;[real, fake] = [plain(await (gone ? trashMemo : restoreMemo)(D, uid, base)), faked(server.move(uid, base, gone))]
      }
      expect([i, real]).toEqual([i, fake])
      kinds.add(`${r < 0.65 ? 'put' : 'move'} ${real[0]}`)
      if (i % 20 === 0) for (const persona of ['ceo', null]) {
        const [a, b] = [await listRows(D, persona, { rows: 3 }), server.list(persona, 3)]
        const sorted = (l: Any[]) => [...l].sort((x, y) => (x.uid < y.uid ? -1 : 1))
        expect([a.items.map((m) => [m.uid, m.text, m.rev]), a.more, sorted(a.live), sorted(a.trash)]).toEqual([b.items.map((m) => [m.uid, m.text, m.rev]), b.more, sorted(b.live), sorted(b.trash)])
      }
    }
    expect([...kinds].sort()).toEqual(['move 200', 'move 404', 'move 409', 'put 200', 'put 409'])
  }, 30_000)
})
