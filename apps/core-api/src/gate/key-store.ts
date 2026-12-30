// 열쇠 파일 (docs/security/security-local-key.md KEY1 · KEY9 · KEY15 · KEY16 · KEY19). API와 pnpm open · key · api가 함께 쓴다 — 서버를 띄우지 않고 부를 수 있게 node와 자료 폴더의 자리만 부른다.
// 사이트마다 파일이 따로다: <사이트>.json (자리 열쇠 · 한 번 주소 · 에이전트 · 재생기의 해시만), <사이트>-login.json (로그인 비밀번호의 해시 — password.ts), <사이트>-agent.json · <사이트>-voice.json (값 — 같은 계정의 명령 · 훅이 읽어 보낸다).
// 폴더 0700 · 파일 0600, 임시 파일에 쓰고 이름 바꾸기, 고리(심볼릭 링크)면 읽지도 쓰지도 않는다. 자리는 자료 폴더 안 keys/ — 내장 DB 폴더(백업 · 되돌리기)의 밖이다
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, type Stats } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { DbStop } from '@madeleine/db/db-stop'
import { readEnv, type Env } from '@madeleine/db/env'
import { inUserFolder } from '@madeleine/db/places'
import { userDir } from '@madeleine/db/user-dir'
import { PUBLIC } from '@madeleine/db/user-folder'

export type SiteId = 'author' | 'team'

// ── 값과 견주기 (KEY1) ── 32바이트 무작위의 base64url = 43자. 파일에는 SHA-256 해시만, 견줄 때는 해시끼리 timingSafeEqual
export const KEY_SHAPE = /^[A-Za-z0-9_-]{43}$/
export const newKey = (): string => randomBytes(32).toString('base64url')
export const hashOf = (value: string): string => createHash('sha256').update(value, 'utf8').digest('base64url')
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'base64url')
  const y = Buffer.from(b, 'base64url')
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y)
}

// ── 수명 ──
export const SEAT_DAYS = 30
export const SEAT_MS = SEAT_DAYS * 24 * 60 * 60 * 1000 // 이만큼 안 쓴 자리는 지운다 (KEY15)
export const TOUCH_MS = 60 * 60 * 1000 // "쓴 때"는 한 시간에 한 번만 적는다
export const ONCE_MS = 10 * 60 * 1000 // 한 번 주소 (KEY4)
export const BRIEF_MS = 12 * 60 * 60 * 1000 // `계속 로그인`을 끄고 들어온 자리: 로그인한 지 이만큼 (docs/security/security-login.md LG11)
export const ENDED_KEEP = 8 // 저절로 끝난 자리는 최근 여덟까지 (LG19)
const ONCE_KEEP = 10 // 파일에 두는 한 번 주소의 수 (pnpm open을 거듭 쳐도 늘지 않게)
export const FILE_MAX = 1024 * 1024

// books = 이 자리가 받은 책 쿠키의 해시, 최근 넷 (탭 둘이 함께 열어도 서로 쫓아내지 않게). 자리가 지워지면 함께 지워진다 (docs/security/security-book-reading.md BK18-3)
export type BookPass = { h: string; made: number }
export type Seat = { a: string; b: string; made: number; used: number; books?: BookPass[] }
export const BOOK_KEEP = 4
// 짧은 자리: c = 브라우저를 닫으면 사라지는 쿠키의 해시 (LG21). 자리의 표시가 아니라 따로 된 목록인 까닭: 옛 판은 모르는 목록을 통째로 버린다 → 30일짜리로 바뀌지 않고 로그아웃된다
export type Brief = Seat & { c: string }
// 저절로 끝난 자리 (LG19): 아무것도 열지 못하고, 같은 브라우저가 돌아왔을 때 되살릴 뿐이다. at = 끝난 때
export type Ended = { a: string; b: string; at: number }
export type Once = { h: string; until: number }
// epoch: pnpm key --reset마다 바뀐다 — 켜 둔 API가 메모리에 둔 한 번 주소 · 표를 버리는 표지
export type KeyBook = { epoch: string; seats: Seat[]; brief: Brief[]; ended: Ended[]; once: Once[]; agent: string | null; voice: string | null }
const emptyBook = (): KeyBook => ({ epoch: '', seats: [], brief: [], ended: [], once: [], agent: null, voice: null })

// 책 쿠키의 이름. 주는 쪽(key.ts)과 보는 쪽(apps/docs-server/book-key.ts)이 함께 쓴다
export const bookCookieOf = (webPort: number) => `madeleine-book-${webPort}`
// 쿠키 머리에서 그 이름의 값들 (같은 이름이 둘 이상 올 수 있다 — 다른 포트의 서버가 덮은 것)
export function cookieValues(header: string | undefined, name: string): string[] {
  if (!header) return []
  const out: string[] = []
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    if (part.slice(0, i).trim() === name) out.push(part.slice(i + 1).trim())
  }
  return out
}

export const bookFile = (dir: string, site: SiteId) => join(dir, `${site}.json`)
export const agentFile = (dir: string, site: SiteId) => join(dir, `${site}-agent.json`)
export const voiceFile = (dir: string, site: SiteId) => join(dir, `${site}-voice.json`)
// 로그인 비밀번호의 해시 (password.ts). 열쇠 책에 넣지 않는 까닭: 옛 판이 책을 고쳐 쓰면 모르는 칸이 사라진다 (docs/security/security-login.md 3절 5).
// 이름이 사이트로 시작해야 작업실의 거절 규칙(author*)에 든다
export const loginFile = (dir: string, site: SiteId) => join(dir, `${site}-login.json`)

// ── 자리 (KEY19) ── 시험은 MADELEINE_KEYS_DIR(절대 경로)로 옮긴다. 이 저장소의 개발 사이트에서 그 변수가 자료 폴더 안을 가리키면 멈춘다 —
// 시험이 쓰는 사이트의 열쇠를 건드리지 않게. 변수가 없으면 자료 폴더 안 keys/
export function keysDirOf(site: SiteId, env: Env = process.env, { own = PUBLIC, data = () => userDir() }: { own?: boolean; data?: () => string } = {}): string {
  const raw = readEnv(env, 'KEYS_DIR')
  if (raw === undefined) return join(data(), 'keys')
  if (!isAbsolute(raw)) throw new DbStop('MADELEINE_KEYS_DIR는 절대 경로여야 한다')
  const dir = resolve(raw)
  if (!own && site === 'team' && inUserFolder(dir, undefined, '', env)) throw new DbStop('개발 사이트의 MADELEINE_KEYS_DIR가 자료 폴더 안을 가리킨다 → 임시 폴더의 절대 경로를 준다')
  return dir
}

// ── 파일 ──
const kindOf = (p: string): Stats | undefined => lstatSync(p, { throwIfNoEntry: false })
const linkStop = (p: string) => new DbStop(`열쇠 자리가 심볼릭 링크다: ${p} → 지우고 다시 켠다`)

// 폴더가 없으면 0700으로 만들고, 있으면 0700으로 맞춘다. 고리 · 폴더 아님은 멈춘다
export function prepareDir(dir: string): void {
  const there = kindOf(dir)
  if (there?.isSymbolicLink()) throw linkStop(dir)
  if (there && !there.isDirectory()) throw new DbStop(`열쇠 자리에 폴더가 아닌 것이 있다: ${dir}`)
  if (!there) mkdirSync(dir, { recursive: true, mode: 0o700 })
  // Windows에서는 뜻이 없는 숫자다 (KEY20 — 안내에 한계를 적는다). 이미 맞으면 건드리지 않는다
  if (process.platform !== 'win32' && ((there ?? lstatSync(dir)).mode & 0o777) !== 0o700) chmodSync(dir, 0o700)
}

// 켜기 전 검사 (만들지 않는다): 고리 · 폴더 아님은 멈춘다. 없으면 그대로 — 만드는 것은 prepareDir (자료 폴더를 처음 만드는 판에서는 DB가 폴더를 만든 뒤)
export function checkDir(dir: string): boolean {
  const there = kindOf(dir)
  if (there?.isSymbolicLink()) throw linkStop(dir)
  if (there && !there.isDirectory()) throw new DbStop(`열쇠 자리에 폴더가 아닌 것이 있다: ${dir}`)
  return there !== undefined
}

// 쓰기: 같은 폴더의 임시 파일(0600, 새로 만들 때만)에 쓰고 이름을 바꾼다. 자리에 고리가 있으면 쓰지 않는다
export function writeAtomic(file: string, text: string): void {
  if (kindOf(file)?.isSymbolicLink()) throw linkStop(file)
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  try {
    writeFileSync(tmp, text, { mode: 0o600, flag: 'wx' })
    if (process.platform !== 'win32') chmodSync(tmp, 0o600) // umask가 더 좁혔어도 같은 값으로
    renameSync(tmp, file)
  } catch (e) {
    rmSync(tmp, { force: true })
    throw e
  }
}

export function readSmall(file: string): string | null {
  const there = kindOf(file)
  if (!there) return null
  if (there.isSymbolicLink()) throw linkStop(file)
  if (!there.isFile() || there.size > FILE_MAX) throw new DbStop(`열쇠 파일이 보통 파일이 아니거나 너무 크다: ${file}`)
  return readFileSync(file, 'utf8')
}

const isHash = (v: unknown): v is string => typeof v === 'string' && KEY_SHAPE.test(v)
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// 읽기: 없으면 빈 것. 깨진 줄은 버린다(그 자리는 다시 들어오면 된다). 고리면 멈춘다
export function readBook(file: string): KeyBook {
  const text = readSmall(file)
  if (text === null) return emptyBook()
  let v: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyBook()
    v = parsed as Record<string, unknown>
  } catch {
    return emptyBook()
  }
  const list = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]).filter((e) => e && typeof e === 'object') : [])
  const seat = (s: Record<string, unknown>): Seat[] => {
    if (!isHash(s.a) || !isHash(s.b) || !isTime(s.made) || !isTime(s.used)) return []
    const books = list(s.books).flatMap((p) => (isHash(p.h) && isTime(p.made) ? [{ h: p.h, made: p.made }] : [])).slice(-BOOK_KEEP) // 이 칸이 틀려도 자리는 산다
    return [{ a: s.a, b: s.b, made: s.made, used: s.used, ...(books.length && { books }) }]
  }
  return {
    epoch: typeof v.epoch === 'string' ? v.epoch.slice(0, 64) : '',
    seats: list(v.seats).flatMap(seat),
    brief: list(v.brief).flatMap((s) => (isHash(s.c) ? seat(s).map((one) => ({ ...one, c: s.c as string })) : [])),
    ended: list(v.ended).flatMap((s) => (isHash(s.a) && isHash(s.b) && isTime(s.at) ? [{ a: s.a, b: s.b, at: s.at }] : [])),
    once: list(v.once).flatMap((o) => (isHash(o.h) && isTime(o.until) ? [{ h: o.h, until: o.until }] : [])),
    agent: isHash(v.agent) ? v.agent : null,
    voice: isHash(v.voice) ? v.voice : null,
  }
}

// 살아 있나. 짧은 자리는 로그인한 때부터 — 쓰고 있어도 끝난다. 화면 서버(apps/docs-server/book-key.ts)도 이것으로 본다
export const seatLive = (s: Pick<Seat, 'used'>, now: number) => now - s.used <= SEAT_MS
export const briefLive = (s: Pick<Seat, 'made'>, now: number) => now - s.made <= BRIEF_MS

// 때가 지난 자리를 끝난 자리로 옮긴다 (LG19). 끊으려고 지운 자리는 여기 오지 않는다
export function settle(book: KeyBook, now: number): KeyBook {
  const past: Ended[] = [
    ...book.seats.filter((s) => !seatLive(s, now)).map(({ a, b, used }) => ({ a, b, at: used + SEAT_MS })),
    ...book.brief.filter((s) => !briefLive(s, now)).map(({ a, b, made }) => ({ a, b, at: made + BRIEF_MS })),
  ]
  return {
    ...book,
    seats: book.seats.filter((s) => seatLive(s, now)),
    brief: book.brief.filter((s) => briefLive(s, now)),
    ended: [...book.ended, ...past].filter((e) => now - e.at <= SEAT_MS).sort((x, y) => x.at - y.at).slice(-ENDED_KEEP),
  }
}

// 지난 것을 걷고 쓴다. 새 목록 둘은 든 것이 있을 때만 적는다 — 로그인을 쓰지 않는 앱의 파일은 앞의 꼴 그대로다
export function writeBook(file: string, before: KeyBook, now: number): void {
  const book = settle(before, now)
  const kept = {
    epoch: book.epoch,
    seats: book.seats,
    ...(book.brief.length && { brief: book.brief }),
    ...(book.ended.length && { ended: book.ended }),
    once: book.once.filter((o) => o.until >= now).slice(-ONCE_KEEP),
    agent: book.agent,
    voice: book.voice,
  }
  writeAtomic(file, `${JSON.stringify(kept, null, 1)}\n`)
}

// 값 파일 { "key": "<43자>" }. 없거나 깨졌으면 null
export function readSecret(file: string): string | null {
  const text = readSmall(file)
  if (text === null) return null
  try {
    const v = JSON.parse(text) as { key?: unknown }
    return typeof v?.key === 'string' && KEY_SHAPE.test(v.key) ? v.key : null
  } catch {
    return null
  }
}
export const writeSecret = (file: string, value: string) => writeAtomic(file, `${JSON.stringify({ key: value })}\n`)

// ── 한 사이트의 열쇠 책 ── 읽은 것을 파일의 크기 · 고친 때 · 번호로 기억하고, 바뀌었을 때만 다시 읽는다 (pnpm key --reset이 켜 둔 API에 바로 듣게 — KEY14)
export type KeyStore = {
  readonly dir: string
  readonly site: SiteId
  book(): KeyBook
  // 지금 파일을 다시 읽어 고치고 쓴다 (다른 프로세스가 방금 쓴 것을 덮지 않게)
  update(change: (book: KeyBook) => void): KeyBook
}
// 고쳐 쓰는 동안 쥐는 잠금 파일 (<책>.lock, 새로 만들 때만 — wx). API와 pnpm open · key가 함께 쓰므로 읽고 · 고치고 · 쓰는 사이에 다른 쪽이 끼지 못하게.
// 쥔 쪽이 죽어 남은 잠금은 STALE이 지나면 걷는다. 기다리다 못 쥐면 까닭 한 줄로 멈춘다(덮어쓰지 않는다)
export const LOCK_WAIT_MS = 2000
export const LOCK_STALE_MS = 10_000
export const lockFile = (file: string) => `${file}.lock`
const pause = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
export function withLock<T>(file: string, work: () => T, { wait = LOCK_WAIT_MS, stale = LOCK_STALE_MS }: { wait?: number; stale?: number } = {}): T {
  const lock = lockFile(file)
  const until = Date.now() + wait
  for (;;) {
    try {
      writeFileSync(lock, `${process.pid}\n`, { mode: 0o600, flag: 'wx' })
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      const there = kindOf(lock)
      if (there && Date.now() - there.mtimeMs > stale) {
        rmSync(lock, { force: true })
        continue
      }
      if (Date.now() > until) throw new DbStop(`열쇠 파일을 다른 프로그램이 고치는 중이다: ${lock} → 잠시 뒤 다시 친다 (남은 잠금이면 ${Math.round(stale / 1000)}초 뒤 저절로 걷힌다)`)
      pause(10)
    }
  }
  try {
    return work()
  } finally {
    rmSync(lock, { force: true })
  }
}

export function keyStore(dir: string, site: SiteId, now: () => number = Date.now): KeyStore {
  const file = bookFile(dir, site)
  let seen = ''
  let cached = emptyBook()
  const signOf = () => {
    const s = kindOf(file)
    return s ? `${s.ino}:${s.size}:${s.mtimeMs}:${s.isSymbolicLink()}` : 'none'
  }
  const fresh = () => {
    const sign = signOf()
    if (sign !== seen) {
      cached = readBook(file)
      seen = sign
    }
    return cached
  }
  return {
    dir,
    site,
    book: fresh,
    update(change) {
      withLock(file, () => {
        seen = ''
        const book = structuredClone(fresh())
        change(book)
        writeBook(file, book, now())
      })
      seen = ''
      return fresh()
    },
  }
}

// ── pnpm open · key --reset이 쓰는 일 ── 켜 둔 API는 파일이 바뀐 것을 보고 다음 요청부터 따른다
// 새 한 번 주소: 값은 돌려주기만 하고(터미널에 한 줄), 파일에는 해시만
export function addOnce(store: KeyStore, now: number): string {
  const value = newKey()
  prepareDir(store.dir)
  store.update((b) => void b.once.push({ h: hashOf(value), until: now + ONCE_MS }))
  return value
}

// 모두 무르기 (KEY14): 자리 · 한 번 주소 · 로그인 비밀번호를 지우고, 있던 에이전트 · 재생기 열쇠는 새 값으로 바꾼다 (옛 값은 바로 401)
export function resetAll(store: KeyStore): { seats: number; agent: boolean; voice: boolean; login: boolean } {
  prepareDir(store.dir)
  const login = loginFile(store.dir, store.site)
  const had = kindOf(login) !== undefined
  let seats = 0
  let agent = false
  let voice = false
  // 쓴 뒤 파일을 다시 읽어 새 epoch · 자리 0인지 본다. 어긋나면(다른 프로그램이 옛 책을 덮음) 한 번 더 — 무르기는 확인한 뒤에만 됐다고 말한다
  for (let round = 0; round < 2; round++) {
    let epoch = ''
    store.update((b) => {
      seats = Math.max(seats, b.seats.length + b.brief.length)
      b.seats = []
      b.brief = []
      b.ended = []
      b.once = []
      rmSync(login, { force: true })
      b.epoch = epoch = newKey()
      if (b.agent) {
        const v = newKey()
        writeSecret(agentFile(store.dir, store.site), v)
        b.agent = hashOf(v)
        agent = true
      }
      if (b.voice) {
        const v = newKey()
        writeSecret(voiceFile(store.dir, store.site), v)
        b.voice = hashOf(v)
        voice = true
      }
    })
    const now = readBook(bookFile(store.dir, store.site))
    if (now.epoch === epoch && now.seats.length + now.brief.length + now.ended.length === 0 && !kindOf(login)) return { seats, agent, voice, login: had }
  }
  throw new DbStop('무르기를 파일에서 확인하지 못했다 → 앱을 끄고 다시 친다')
}

// 켤 때: 값 파일과 책의 해시가 맞는지 보고, 없거나 어긋나면 새로 만든다. 바꾼 것이 있을 때만 쓴다 (권한을 좁힌 시험 프로세스에서도 미리 놓은 파일이면 쓰지 않는다)
export function ensureNamedKeys(store: KeyStore, { agent, voice }: { agent: boolean; voice: boolean }): void {
  prepareDir(store.dir)
  const book = store.book()
  const need = (want: boolean, file: string, hash: string | null) => {
    if (!want) return null
    const value = readSecret(file)
    return value && hash && sameHash(hashOf(value), hash) ? null : newKey()
  }
  const a = need(agent, agentFile(store.dir, store.site), book.agent)
  const v = need(voice, voiceFile(store.dir, store.site), book.voice)
  if (!a && !v) return
  if (a) writeSecret(agentFile(store.dir, store.site), a)
  if (v) writeSecret(voiceFile(store.dir, store.site), v)
  store.update((b) => {
    if (a) b.agent = hashOf(a)
    if (v) b.voice = hashOf(v)
  })
}
