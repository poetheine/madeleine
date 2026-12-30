// 켜 둔 홈에 새 카드가 저절로 (이슈 #234, docs/spec/spec-home-live.md 3 · 4절, docs/security/security-home-live.md HL1 ~ HL5): 홈의 자료가 바뀌었다고 화면에 알리기만 한다.
//   GET /api/home/stream (SSE) — home {} = 카드 파일 · 확인 사본 · 상황 파일 · "지금" 파일(#243)이 바뀜 · rows {"tables":[…]} = 그 DB 표의 줄이 바뀜 · sessions {} = 세션의 상태를 다시 물을 때(커맨드 센터, #111 걸음 7). 싣는 것은 이것이 전부다: 이름 · id · 경로 · 때 · 지문을 싣지 않는다.
//   싣는 것을 늘리면 "열린 연결은 열쇠를 다시 보지 않아도 된다"는 판단이 무효가 된다 (같은 문서 3절의 3)
// 파일은 듣는 화면이 있을 때만 1초마다 이름 · 때 · 크기 · 번호를 본다. 열지도 만들지도 않고, 던지지도 터미널에 남기지도 않는다 — 여기서 잡지 않은 오류는 API를 끈다 (HL4)
import { lstat, readdir } from 'node:fs/promises'
import { join as at } from 'node:path'
import type { ReadDoor, Road } from '@madeleine/gate'
import { CONFIRMED_DIR, type DataTableName } from '@madeleine/db'
import { streamSSE } from 'hono/streaming'
import { HOME_ROW_TABLES } from '../../../../schemas/home-reads.ts'
import { isFreePageId, isPersonaId } from '../../../../schemas/my-persona-schema.ts'
import { looksLikeSituation } from '../../../../schemas/situation-schema.ts'

export const EARS_MAX = 20
const PING_MS = 15_000
const LOOK_MS = 1000
const SETTLE_MS = 150 // 달라졌으면 이만큼 뒤에 한 번 더 — 그대로면 알린다
const SETTLE_MAX_MS = 2000 // 계속 바뀌어도 이보다 미루지 않는다
const NAMES_MAX = 300 // 한 폴더에서 보는 파일. 자유 페이지의 자리에서는 정의와 페이지 폴더도 저마다 이만큼

export const ROW_TABLES = HOME_ROW_TABLES satisfies readonly DataTableName[]
type RowTable = (typeof ROW_TABLES)[number]

// 쓰는 길 → 알리는 표. 'own' = 주소에 적힌 표. 여기 없는 길은 알리지 않는다 — 새 쓰기 길을 더하면 assembly-api.test.ts가 어느 쪽인지 묻는다 (HL3)
const CUES: readonly RowTable[] = ['portal.links', 'portal.keywords']
const WITH_LABELS: readonly RowTable[] = [...CUES, 'portal.labels']
export const TELLS: { readonly [route: string]: 'own' | readonly RowTable[] | undefined } = {
  'POST /api/data/:table': 'own',
  'PATCH /api/data/:table/:id': 'own',
  'POST /api/data/:table/:id/trash': 'own',
  'POST /api/data/:table/:id/restore': 'own',
  'POST /api/data/:table/:id/links': CUES,
  'PATCH /api/data/:table/:id/links/:klId': CUES,
  'POST /api/data/:table/:id/links/:klId/detach': CUES,
  'POST /api/data/portal.labels/order': ['portal.labels'],
  'POST /api/data/portal.links/capture': WITH_LABELS,
  'POST /api/data/portal.links/capture/undo': WITH_LABELS,
  'POST /api/situations/:id/items': CUES,
  'POST /api/received/proposals/accept': WITH_LABELS,
  'POST /api/received/proposals/undo': WITH_LABELS,
}

export const STREAM_REASON = '홈의 알림은 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'
export const FULL_REASON = '홈의 알림을 듣는 화면이 너무 많다'
// 개발 사이트에서도 늘 연다: 내 카드 폴더가 없으면 home이 오지 않을 뿐이다. 거절하면 화면이 끝없이 다시 붙는다 (HL1)
export const streamDoor: ReadDoor = {
  kind: 'opened',
  shape: (method, path) => method === 'GET' && path === '/api/home/stream',
  deny: ({ secFetchSite }) => (secFetchSite === 'same-origin' ? null : STREAM_REASON),
  team: 'always',
}

export type LookFs = { readdir: (dir: string) => Promise<string[]>; lstat: (file: string) => Promise<{ isFile: () => boolean; isDirectory: () => boolean; mtimeMs: number; size: number; ino: number }> }

const inName = (name: string) => (name.endsWith('.json') ? name.slice(0, -'.json'.length) : '')
const isHomeName = (name: string) => {
  const id = inName(name)
  return isPersonaId(id) || looksLikeSituation(id) // 꼴만 — 페르소나 · 상황의 파일을 열지 않는다
}
// 없는 것은 빈 것, 못 읽는 것은 그 까닭 낱말 (읽히다가 못 읽히게 된 것도 바뀐 것이다)
const missing = (where: string) => (e: unknown): string[] => {
  const code = (e as NodeJS.ErrnoException | undefined)?.code
  return code === 'ENOENT' ? [] : [`${where} ${code}`]
}
// pages = 자유 페이지의 자리 (docs/security/security-free-pages.md FP18): 정의 <id>.json과 페이지마다의 폴더 <id>/ — 그 안의 카드 파일과 확인 사본. 폴더가 아닌 것 · 고리에는 들어가지 않는다
async function look(folders: readonly (string | null)[], single: readonly (string | null)[], pages: readonly (string | null)[], fs: LookFs): Promise<string[]> {
  const one = (file: string, word: string) =>
    fs.lstat(file).then((s) => (s.isFile() ? [`${word} ${s.mtimeMs} ${s.size} ${s.ino}`] : [])).catch(missing(word))
  const every = async (names: string[], f: (name: string) => Promise<string[]>) => (await Promise.all(names.sort().slice(0, NAMES_MAX).map(f))).flat()
  const inside = async (dir: string, word: string) => every((await fs.readdir(dir)).filter(isHomeName), (name) => one(at(dir, name), `${word} ${name}`))
  const folder = async (dir: string, word: string) => ((await fs.lstat(dir)).isDirectory() ? inside(dir, word) : [])
  const each = folders.map(async (dir, i) => (dir === null ? [] : inside(dir, `${i}`)))
  each.push(
    ...pages.map(async (dir) => {
      if (dir === null || !(await fs.lstat(dir)).isDirectory()) return []
      const names = await fs.readdir(dir)
      const quiet = (f: Promise<string[]>, word: string) => f.catch(missing(word))
      return [
        ...(await every(names.filter((n) => isFreePageId(inName(n))), (n) => one(at(dir, n), `페이지 ${n}`))),
        ...(await every(names.filter(isFreePageId), async (id) => [...(await quiet(folder(at(dir, id), `페이지 ${id}`), id)), ...(await quiet(folder(at(dir, id, CONFIRMED_DIR), `확인 ${id}`), id))])),
      ]
    }),
  )
  each.push(...single.map(async (file, i) => (file === null ? [] : one(file, `파일 ${i}`))))
  return (await Promise.all(each.map((f, i) => f.catch(missing(`${i}`))))).flat()
}
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])

// 듣는 화면 하나. 밀린 알림은 "홈" · "세션"과 표의 집합뿐이라 쌓이지 않는다 (HL5)
type Ear = { home: boolean; sessions: boolean; rows: Set<RowTable>; wake: () => void }

// foldersOf = 볼 폴더들 · filesOf = 따로 볼 파일들 · pagesOf = 자유 페이지의 자리 (바퀴마다 다시 묻는다). 기본 자리를 여기서 고르지 않는다
// sessions = 세션의 상태를 다시 물을 때인가 (묶음이 답한다). start = 듣기 시작하고 처음 묻는다. 파일을 보는 바퀴와 따로 돌아 서로 막지 않는다
export function homeLive(foldersOf: () => readonly (string | null)[], fs: LookFs = { readdir, lstat }, sessions?: (start: boolean) => Promise<boolean>, filesOf: () => readonly (string | null)[] = () => [], pagesOf: () => readonly (string | null)[] = () => []) {
  const ears = new Set<Ear>()
  let timer: NodeJS.Timeout | undefined
  let looking = false
  let asking = false
  let started = false
  let last: string[] | null = null // 화면이 이미 아는 모습. 듣기 시작하면 처음 본 것
  let moving: { seen: string[]; since: number } | null = null // 달라졌지만 아직 멎었는지 모르는 모습

  const tellHome = () => {
    for (const ear of ears) {
      ear.home = true
      ear.wake()
    }
  }
  function tellRows(tables: readonly string[]) {
    const listed = ROW_TABLES.filter((t) => tables.includes(t)) // 받은 글이 아니라 목록의 글을 싣는다
    if (!listed.length) return
    for (const ear of ears) {
      for (const t of listed) ear.rows.add(t)
      ear.wake()
    }
  }

  // 다음에 볼 때까지의 시간
  function judge(now: string[]): number {
    if (last === null || same(now, last)) {
      last = now
      moving = null
      return LOOK_MS
    }
    const settled = moving !== null && (same(now, moving.seen) || Date.now() - moving.since >= SETTLE_MAX_MS)
    if (!settled) {
      moving = { seen: now, since: moving?.since ?? Date.now() }
      return now.length < last.length ? LOOK_MS : SETTLE_MS // 없어진 것은 1초 더: 지우고 새로 쓰는 편집기가 있다 (HL16)
    }
    last = now
    moving = null
    tellHome()
    return LOOK_MS
  }
  async function askSessions() {
    if (!sessions || asking) return
    asking = true
    const start = started
    started = false
    if (await sessions(start).catch(() => false)) {
      for (const ear of ears) {
        ear.sessions = true
        ear.wake()
      }
    }
    asking = false
  }
  async function round() {
    looking = true
    void askSessions()
    let wait = LOOK_MS
    try {
      wait = judge(await look(foldersOf(), filesOf(), pagesOf(), fs))
    } catch {
      // 다음 바퀴에 다시 본다
    }
    looking = false
    again(wait)
  }
  // 앞 바퀴가 끝나기 전에는 새로 시작하지 않는다 — 끝난 바퀴가 다음을 부른다
  function again(ms: number) {
    clearTimeout(timer)
    timer = ears.size && !looking ? setTimeout(() => void round(), ms) : undefined
  }

  function join(): Ear | null {
    if (ears.size >= EARS_MAX) return null
    const ear: Ear = { home: false, sessions: false, rows: new Set(), wake: () => undefined }
    ears.add(ear)
    if (ears.size === 1) {
      last = moving = null
      started = true
      again(0)
    }
    return ear
  }
  function leave(ear: Ear) {
    ears.delete(ear)
    if (!ears.size) again(0)
  }

  return {
    // 쓰는 길이 성공으로 답한 뒤 문지기가 한 번 부른다. 무엇이 틀려도 쓰기의 답을 바꾸지 않는다 (HL3)
    wrote(route: string | null, path: string) {
      try {
        const tells = route === null ? undefined : TELLS[route]
        if (tells) tellRows(tells === 'own' ? [decodeURIComponent(path.split('/')[3])] : tells)
      } catch {
        // 화면은 다시 붙거나 새로 고칠 때 읽는다
      }
    },
    tellRows,
    join,
    leave,
    state: () => ({ ears: ears.size, timer: timer !== undefined }),
    mount(road: Road) {
      road.get('/home/stream', (c) => {
        const ear = join()
        if (!ear) return c.json({ detail: FULL_REASON }, 503, { 'Cache-Control': 'no-store' }) // 열고 나서 닫으면 화면이 1초마다 다시 붙는다
        return streamSSE(c, async (stream) => {
          let open = true
          stream.onAbort(() => {
            open = false
            leave(ear)
            ear.wake()
          })
          try {
            await stream.writeSSE({ event: 'hello', data: '{}' })
            while (open) {
              if (!ear.home && !ear.sessions && !ear.rows.size) {
                await new Promise<void>((done) => {
                  const t = setTimeout(done, PING_MS)
                  ear.wake = () => {
                    clearTimeout(t)
                    done()
                  }
                })
                ear.wake = () => undefined
              }
              if (!open) break
              const { home, sessions } = ear
              const tables = [...ear.rows]
              ear.home = ear.sessions = false
              ear.rows.clear()
              if (home) await stream.writeSSE({ event: 'home', data: '{}' })
              if (tables.length) await stream.writeSSE({ event: 'rows', data: JSON.stringify({ tables }) })
              if (sessions) await stream.writeSSE({ event: 'sessions', data: '{}' })
              if (!home && !sessions && !tables.length) await stream.writeSSE({ event: 'ping', data: '' })
            }
          } catch {
            // 틀(streamSSE)은 몸이 던진 오류를 통째로 찍는다
          } finally {
            leave(ear)
          }
        })
      })
    },
  }
}
