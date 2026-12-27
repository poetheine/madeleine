// 켜 둔 홈에 새 카드가 저절로 — 서버 (이슈 #234, docs/security/security-home-live.md HL1 ~ HL5). 임시 폴더 · 지어낸 카드와 표만. 문의 표와 쓰는 길의 목록은 assembly-api.test.ts
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { doorDenyReason } from '../../core-api/src/gate/door'
import { keyGate, TICKET_PATHS, type KeyAsk } from '../../core-api/src/gate/key'
import { agentFile, keyStore, voiceFile } from '../../core-api/src/gate/key-store'
import { EARS_MAX, homeLive, ROW_TABLES, streamDoor, TELLS, type LookFs } from '../../core-api/src/home/live'
import { loadPages } from '../../../packages/db/src/data'

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'home-live-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
let n = 0
const fresh = () => {
  const root = join(TMP, String(n++))
  mkdirSync(root)
  return { root, home: join(root, 'home'), copy: join(root, 'home/.confirmed'), situations: join(root, 'situations') }
}
type Box = ReturnType<typeof fresh>
const make = (b: Box) => [b.home, b.copy, b.situations].forEach((d) => mkdirSync(d, { recursive: true }))
const swap = (file: string, text: string) => {
  writeFileSync(`${file}.tmp`, text)
  renameSync(`${file}.tmp`, file)
}
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms))
// 본 횟수를 세는 진짜 파일
const counted = () => {
  const count = { looks: 0 }
  const fs: LookFs = { readdir: (d) => (count.looks++, readdir(d)), lstat: (f) => (count.looks++, lstat(f)) }
  return { count, fs }
}
const liveOf = (b: Box, fs?: LookFs) => homeLive(() => [b.home, b.copy, b.situations], fs)

let said: ReturnType<typeof vi.spyOn>[] = []
beforeEach(() => void (said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))))
afterEach(() => {
  const lines = said.map((s) => s.mock.calls.length)
  said.forEach((s) => s.mockRestore())
  expect(lines).toEqual([0, 0, 0, 0]) // 어떤 때에도 터미널에 남기지 않는다 (HL4 ⑤)
})

// 흐름 하나를 열고 받은 글을 모은다
function listen(live: ReturnType<typeof homeLive>) {
  const app = new Hono().basePath('/api')
  live.mount({ get: (p: string, b: never) => app.get(p, b) } as never)
  return async () => {
    const res = await app.request('/api/home/stream')
    const reader = res.body!.getReader()
    const ear = { status: res.status, text: '', at: [] as number[], close: () => reader.cancel() }
    void (async () => {
      const dec = new TextDecoder()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return
        ear.text += dec.decode(value)
        ear.at.push(Date.now())
      }
    })()
    await vi.waitFor(() => expect(ear.text).toContain('event: hello'))
    return ear
  }
}
const homes = (text: string) => text.split('event: home\n').length - 1

describe('파일 (3-1절 · HL4)', () => {
  it('바꿔 치우면 1.5초 안에 home 하나. 같은 크기로 고쳐도 · 확인 사본 · 상황 파일만 바뀌어도 온다. 여럿이 함께 바뀌면 하나', async () => {
    const b = fresh()
    make(b)
    swap(join(b.home, 'ceo.json'), '{"a":1}')
    const live = liveOf(b)
    const ear = await listen(live)()
    await nap(200)
    const change = async (run: () => void) => {
      const [before, from] = [homes(ear.text), Date.now()]
      run()
      await vi.waitFor(() => expect(homes(ear.text)).toBe(before + 1), { timeout: 3000, interval: 10 })
      const took = Date.now() - from
      await nap(1300)
      expect(homes(ear.text)).toBe(before + 1)
      return took
    }
    const took = [
      await change(() => swap(join(b.home, 'ceo.json'), '{"a":2}')),
      await change(() => writeFileSync(join(b.home, 'ceo.json'), '{"a":3}')),
      await change(() => writeFileSync(join(b.copy, 'ceo.json'), '{}')),
      await change(() => writeFileSync(join(b.situations, 's-aaaaaa.json'), '{}')),
      await change(() => ['writer.json', 's-aaaaaa.json', 'parent.json'].forEach((f) => writeFileSync(join(b.home, f), '{}'))),
    ]
    expect(took.filter((ms) => ms > 1500)).toEqual([])
    await ear.close()
  }, 30_000)

  it('임시 파일 · .backups · 고리 · 폴더 · 모르는 이름에는 오지 않는다. 폴더가 없다가 생기면 오고, 만들지 않는다', async () => {
    const b = fresh()
    const live = liveOf(b)
    const ear = await listen(live)()
    await nap(1200)
    expect([existsSync(b.home), existsSync(b.situations), homes(ear.text)]).toEqual([false, false, 0])
    make(b)
    mkdirSync(join(b.home, '.backups'))
    writeFileSync(join(b.home, '.backups', 'ceo.json'), '{}')
    for (const name of ['.ceo.json.x.tmp', 'ceo.json.tmp', 'notes.json', 'ceo.txt', '.json']) writeFileSync(join(b.home, name), '{}')
    symlinkSync(join(b.home, 'notes.json'), join(b.home, 'writer.json'))
    mkdirSync(join(b.home, 'parent.json'))
    await nap(1500)
    expect(homes(ear.text)).toBe(0)
    writeFileSync(join(b.home, 'ceo.json'), '{}')
    await vi.waitFor(() => expect(homes(ear.text)).toBe(1), { timeout: 3000 })
    await ear.close()
  }, 30_000)

  it('지우고 바로 다시 쓰면 하나, 지운 채면 1초 더 보고 하나 (HL16). 계속 바뀌어도 2초를 크게 넘기지 않는다', async () => {
    const b = fresh()
    make(b)
    const file = join(b.home, 'ceo.json')
    writeFileSync(file, '{}')
    const live = liveOf(b)
    const ear = await listen(live)()
    await nap(200)
    unlinkSync(file)
    await nap(1000)
    writeFileSync(file, '{ }')
    await vi.waitFor(() => expect(homes(ear.text)).toBe(1), { timeout: 3000 })
    await nap(1500)
    expect(homes(ear.text)).toBe(1)
    unlinkSync(file)
    await vi.waitFor(() => expect(homes(ear.text)).toBe(2), { timeout: 3500 })
    let size = 0
    const from = Date.now()
    const busy = setInterval(() => writeFileSync(file, 'x'.repeat(++size)), 40)
    await vi.waitFor(() => expect(homes(ear.text)).toBe(3), { timeout: 5000 })
    clearInterval(busy)
    expect(Date.now() - from).toBeLessThan(3600)
    await ear.close()
  }, 30_000)

  it('듣는 이가 없으면 보는 횟수 0 · 타이머 0. 폴더를 주지 않아도 0', async () => {
    const b = fresh()
    make(b)
    const { count, fs } = counted()
    const live = liveOf(b, fs)
    await nap(1200)
    expect([count.looks, live.state()]).toEqual([0, { ears: 0, timer: false }])
    const ear = await listen(live)()
    await nap(1200)
    expect(count.looks).toBeGreaterThan(3)
    await ear.close()
    await nap(20)
    const then = count.looks
    await nap(1500)
    expect([count.looks - then, live.state()]).toEqual([0, { ears: 0, timer: false }])
    const none = homeLive(() => [null, null], fs)
    const other = none.join()!
    await nap(1200)
    expect(count.looks - then).toBe(0)
    none.leave(other)
  }, 30_000)

  it('던지는 함수 · 지운 폴더 · 권한 없음 · 고리 · 폴더 아님: 살아서 다음 바퀴가 돈다', async () => {
    const b = fresh()
    make(b)
    let boom = true
    let rounds = 0
    const live = homeLive(() => {
      rounds++
      if (boom) throw new Error('목업 오류')
      return [b.home, b.copy, b.situations]
    }, { readdir, lstat: (f) => (f.endsWith('writer.json') ? Promise.reject(new Error('목업 오류')) : lstat(f)) })
    const ear = await listen(live)()
    await vi.waitFor(() => expect(rounds).toBeGreaterThan(1), { timeout: 3000 })
    boom = false
    await nap(1100)
    for (const run of [() => writeFileSync(join(b.home, 'writer.json'), '{}'), () => rmSync(b.home, { recursive: true }), () => symlinkSync(b.copy, b.home), () => (unlinkSync(b.home), writeFileSync(b.home, '')), () => (unlinkSync(b.home), make(b), chmodSync(b.home, 0o000)), () => chmodSync(b.home, 0o700)]) {
      run()
      const was = rounds
      await vi.waitFor(() => expect(rounds).toBeGreaterThan(was + 1), { timeout: 4000 })
    }
    const before = homes(ear.text)
    writeFileSync(join(b.home, 'ceo.json'), '{}')
    await vi.waitFor(() => expect(homes(ear.text)).toBeGreaterThan(before), { timeout: 4000 })
    await ear.close()
  }, 40_000)

  it('답이 오지 않는 폴더: 겹친 바퀴 0. 나갔다가 다시 들어와도 그대로', async () => {
    let asked = 0
    const live = homeLive(() => ['/mock'], { readdir: () => (asked++, new Promise<string[]>(() => undefined)), lstat })
    const one = live.join()!
    await nap(1300)
    live.leave(one)
    const two = live.join()!
    await nap(1300)
    expect(asked).toBe(1)
    live.leave(two)
    expect(live.state()).toEqual({ ears: 0, timer: false })
  }, 30_000)

  it('한 폴더에서 300개까지. 파일을 여는 함수를 부르지 않는다', async () => {
    let stats = 0
    const id = (i: number) => `s-${String(i).padStart(6, '0')}.json`
    const live = homeLive(() => ['/mock'], { readdir: async () => Array.from({ length: 5000 }, (_, i) => id(i)), lstat: async () => (stats++, { isFile: () => true, mtimeMs: 1, size: 1, ino: 1 }) })
    const one = live.join()!
    await nap(300)
    expect(stats).toBe(300)
    live.leave(one)
    const code = readFileSync(new URL('../../core-api/src/home/live.ts', import.meta.url), 'utf8')
    expect(/import \{([^}]*)\} from 'node:fs\/promises'/.exec(code)![1].trim()).toBe('lstat, readdir')
    expect(/from 'node:fs'|console\./.test(code)).toBe(false)
  }, 30_000)
})

describe('알림에 싣는 것 (4절 · HL2 · HL3)', () => {
  it('목록의 표만, 목록의 글로. 닫힌 표 · 책장 · 모르는 이름은 0줄', async () => {
    const live = homeLive(() => [])
    const ear = await listen(live)()
    const MARK = '표식이름'
    for (const t of ['portal.memos', 'portal.received', 'portal.proposals', 'portal.library', 'portal.session_folders', 'portal.local_services', 'portal.place_notes', MARK, '__proto__', '']) live.tellRows([t])
    live.wrote('POST /api/data/:table', `/api/data/${encodeURIComponent(MARK)}`)
    live.wrote('POST /api/data/:table', '/api/data/portal.library')
    live.wrote('POST /api/data/:table', '/api/data/%E0%A4%A')
    for (const route of ['POST /api/memos/:id', 'POST /api/received/pull', 'POST /api/data/portal.links/capture/look', 'GET /api/data/:table', 'constructor', null]) live.wrote(route, '/api/data/portal.links')
    await nap(50)
    expect(ear.text).toBe('event: hello\ndata: {}\n\n')
    live.tellRows(['portal.links', MARK])
    await nap(20)
    expect(ear.text.slice(23)).toBe('event: rows\ndata: {"tables":["portal.links"]}\n\n')
    await ear.close()
  })

  it('목록은 홈 카드가 이을 수 있는 표와 레이블이다. 쓰는 길이 알리는 표도 모두 목록에 있다', () => {
    const screens = new Set(loadPages().pages.map((p) => p.source.table))
    screens.delete('portal.library') // 책장은 카드로 잇지 않는다 (schemas/home-reads.ts NO_CARD)
    expect([...ROW_TABLES].sort()).toEqual([...screens, 'portal.labels'].sort())
    expect(Object.values(TELLS).flatMap((t) => (t === 'own' || !t ? [] : t)).filter((t) => !ROW_TABLES.includes(t))).toEqual([])
  })

  it('알리다가 던져도 부른 쪽은 모른다', () => {
    const live = homeLive(() => [])
    const ear = live.join()!
    ear.wake = () => {
      throw new Error('목업 오류')
    }
    expect(() => live.wrote('POST /api/data/portal.labels/order', '/api/data/portal.labels/order')).not.toThrow()
    live.leave(ear)
  })
})

describe('듣는 이 (HL5)', () => {
  it('스물까지. 스물하나째는 흐름을 열기 전에 503이고, 하나가 나가면 다시 받는다', async () => {
    const live = homeLive(() => [])
    const open = listen(live)
    const all = []
    for (let i = 0; i < EARS_MAX; i++) all.push(await open())
    const app = new Hono().basePath('/api')
    live.mount({ get: (p: string, b: never) => app.get(p, b) } as never)
    const more = await app.request('/api/home/stream')
    expect([EARS_MAX, more.status, more.headers.get('content-type'), live.state().ears]).toEqual([20, 503, 'application/json', 20])
    await all[0].close()
    all[0] = await open()
    expect(live.state().ears).toBe(20)
    for (const ear of all) await ear.close()
    await nap(20)
    expect(live.state()).toEqual({ ears: 0, timer: false })
  })

  it('읽지 않는 이에게 10,000번 알려도 지닌 것은 "홈"과 표의 집합뿐', () => {
    const live = homeLive(() => [])
    const ear = live.join()!
    for (let i = 0; i < 10_000; i++) live.tellRows(ROW_TABLES)
    expect([ear.rows.size, Object.keys(ear).sort()]).toEqual([ROW_TABLES.length, ['home', 'rows', 'sessions', 'wake']])
    live.leave(ear)
  })

  it('붙고 끊기 1,000번(반은 hello 전에) 뒤 듣는 이 0 · 타이머 0', async () => {
    const live = homeLive(() => [])
    const app = new Hono().basePath('/api')
    live.mount({ get: (p: string, b: never) => app.get(p, b) } as never)
    for (let i = 0; i < 1000; i++) {
      const reader = (await app.request('/api/home/stream')).body!.getReader()
      if (i % 2) await reader.read()
      if (i % 4 === 3) live.tellRows(['portal.links'])
      await reader.cancel()
    }
    await nap(20)
    expect(live.state()).toEqual({ ears: 0, timer: false })
  })
})

describe('문과 표 (HL1)', () => {
  const ask = (secFetchSite?: string) => doorDenyReason(streamDoor, { method: 'GET', secFetchSite, origin: undefined })
  it('이 화면에서 연 것만, 글자 그대로의 길만. 변수가 없는 개발 사이트에서도 연다', () => {
    expect([ask('same-origin'), ...['cross-site', 'same-site', 'none', undefined].map((s) => ask(s) !== null)]).toEqual([null, true, true, true, true])
    const shape = 'shape' in streamDoor ? streamDoor.shape : () => true
    expect([shape('GET', '/api/home/stream'), shape('HEAD', '/api/home/stream'), shape('POST', '/api/home/stream'), shape('GET', '/api/home/stream/'), shape('GET', '/api/home/ceo/stream')]).toEqual([true, false, false, false, false])
  })
  it('표는 이 길에서 한 번. 다른 길의 표 · 재생기 열쇠는 안 되고, 에이전트는 표를 받지 못한다', () => {
    const dir = join(fresh().root, 'keys')
    const gate = keyGate({ store: keyStore(dir, 'team'), webPort: 43722 })
    const seat = gate.enter(gate.boot({ agent: true, voice: true }))!
    const at = { cookie: seat.setCookie.split(';')[0], header: seat.b }
    const path = '/api/home/stream'
    const ticket = (p: string, a: Partial<KeyAsk> = at) => gate.ticket({ method: 'POST', path: '/api/key/ticket', ...a }, p)
    const use = (t: string | null) => gate.check({ method: 'GET', path, cookie: at.cookie, ticket: t ?? '' })?.who ?? null
    const t = ticket(path)
    expect([use(t), use(t), use(ticket('/api/voice/stream'))]).toEqual(['ticket', null, null])
    const bearer = (file: string) => ({ auth: `Bearer ${JSON.parse(readFileSync(file, 'utf8')).key}` })
    expect(gate.check({ method: 'GET', path, ...bearer(voiceFile(dir, 'team')) })).toBe(null)
    expect(ticket(path, bearer(agentFile(dir, 'team')))).toBe(null)
    expect(TICKET_PATHS).toEqual(['/api/term', '/api/voice/stream', '/api/agents/stream', path])
  })
})
