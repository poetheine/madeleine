import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setEnv } from '../../packages/db/src/env.ts'
import { codeOf, printOf, sourceOf, stateOf } from './book-source.ts'
import { distOf, shelfOf, type BookSite } from './books.ts'
import { DIST, ledgerOf, liveOf, LOCK_STALE } from './folder.ts'
import { SITES } from './sites.ts'

// 책은 열 때 새로워진다 (이슈 #217, docs/spec/spec-book-reading.md 5절 (가), docs/security/security-book-reading.md BK10 ~ BK12).
// 여기는 "지금 새로 실을까"와 명령 하나 띄우기까지다. 짓는 코드는 부르지 않는다 — 짓기는 다른 프로세스에서 돌고, 깨져도 앱과 우리 문서는 그대로다.
// 부르는 쪽(serve.ts)은 열쇠를 지난 요청만 넘긴다 (BK18-6)

export const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '')
const GAP = 30_000 // 짓기를 시작한 뒤 다시 시작하기까지
const QUIET = 3_000 // 마지막으로 바뀐 지 이만큼 지나야 다 쓴 것으로 본다
const PATIENCE = 15_000 // 계속 쓰는 중이면 이만큼만 기다리고 앞의 글을 준다
const LIMIT = 2 * 60_000

const OTHER = '그 밖의 까닭'
const LATE = '시간을 넘겼다'
const ONCE_MORE = [OTHER, LATE] // 글의 탓인지 모르는 것: 한 번만 더 해 본다 (까닭 없이 죽음 · 맥이 잠들었거나 바쁨)

// 쪽에 적는 까닭. 명령의 말에서 이 가운데 하나를 찾아 이 글자를 적는다 — 명령의 말을 옮기지 않는다 (BK6 · BK7)
export const WHY = [
  '코드로 읽힌 글이 있다',
  '실을 폴더 밖의 파일이나 그림이 아닌 것을 부른다',
  '끊긴 고리가 있다',
  '자리표의 이름이 겹치거나 화면이 쓰는 이름이다',
  '쪽의 수가 글의 수와 다르다',
  '첫 쪽(README.md나 index.md)이 없다',
  LATE,
  '결과의 자리에 심볼릭 링크가 있다',
  '결과의 자리에 우리 것이 아닌 파일이 있다',
] as const
const CODE_BUSY = '문서 화면의 코드를 고치는 중이다'
// 글의 탓이 아닌 것: 기억하지 않고 다음에 다시 해 본다
export const LATER = ['커밋 안 된 것이', '커밋이 바뀌었다', '책 폴더가 바뀌었다', '같은 것을 짓는 중이다', '끊었다'] as const

// null = 지금 있는 글을 준다. before = 앞의 글로 가는 표 (없으면 앞의 글이 없다)
export type Verdict = { kind: 'wait' } | { kind: 'fail'; why: string; before: string | null }
export type Fresh = (site: BookSite, req: Pick<IncomingMessage, 'method' | 'url' | 'headers'>) => Verdict | null

// 사용자가 이 브라우저에서 연 쪽인가 (BK10). 남의 쪽 · 그림 · 틀 · 프로그램 · 미리 읽기는 아니다
export function openedByHand({ method, url, headers }: Pick<IncomingMessage, 'method' | 'url' | 'headers'>): boolean {
  if (method !== 'GET' || headers['sec-fetch-mode'] !== 'navigate' || headers['sec-fetch-dest'] !== 'document') return false
  if (headers['sec-purpose'] !== undefined || headers.purpose !== undefined) return false
  return ['same-origin', 'none'].includes(String(headers['sec-fetch-site'])) && ['', '.html'].includes(extname((url ?? '').split(/[?#]/)[0]))
}

// 띄우는 명령. 인자는 표에서만 온다
export const commandOf = (site: BookSite) => [join(ROOT, 'scripts/site.mjs'), 'docs', '--book', site.book, '--place', site.id, '--tied']
const PASS = ['PATH', 'HOME', 'TMPDIR', 'LANG']

type Memory = { child: ChildProcess | null; at: number; waiting: number | null; failed: { print: string; why: string; times: number } | null }
export type FreshOptions = {
  data: string
  writing: string
  committed: (paths: string[]) => void // 커밋 안 된 것이 있으면 던진다
  say?: (line: string) => void // 수와 정해진 말만
  now?: () => number
  root?: string
  command?: (site: BookSite) => string[]
  limit?: number
}

export function freshBooks({ data, writing, committed, say = () => {}, now = Date.now, root = ROOT, command = commandOf, limit = LIMIT }: FreshOptions): Fresh {
  const memories = new Map<string, Memory>()
  const memoryOf = (site: BookSite) => {
    const id = `${site.book}/${site.id}`
    const m = memories.get(id) ?? { child: null, at: -Infinity, waiting: null, failed: null }
    memories.set(id, m)
    return m
  }
  const ledger = (site: BookSite): { key?: unknown; drawn?: unknown } => {
    try {
      return JSON.parse(readFileSync(ledgerOf(distOf(data, site), site), 'utf8')) ?? {}
    } catch {
      return {}
    }
  }
  // 다른 짓기가 도는 중인가: 이 서버가 띄운 것 · 우리 문서 · 손으로 친 명령
  const taken = (site: BookSite) =>
    [...memories.values()].some((m) => m.child) ||
    [join(root, DIST, `${SITES[0].id}.lock`), join(distOf(data, site), `${site.id}.lock`)].some((p) => now() - (lstatSync(p, { throwIfNoEntry: false })?.mtimeMs ?? -Infinity) < LOCK_STALE)

  function start(site: BookSite, m: Memory, print: string, before: unknown) {
    m.at = now()
    const env: Record<string, string> = {}
    for (const name of PASS) if (process.env[name] !== undefined) env[name] = process.env[name]!
    setEnv(env, 'WRITING_ROOT', writing)
    // 입력 통로는 아무것도 쓰지 않고 쥐고만 있는다: 이 서버가 끝나면 닫히고, 그러면 명령이 스스로 끝난다 (scripts/site.mjs --tied)
    const child = spawn(process.execPath, command(site), { cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    m.child = child
    let [text, late, done] = ['', false, false]
    const hear = (d: Buffer) => void (text = (text + d.toString()).slice(-20_000))
    child.stdin.on('error', () => {})
    child.stdout.on('data', hear)
    child.stderr.on('data', hear)
    let hard: NodeJS.Timeout | undefined
    const timer = setTimeout(() => {
      late = true
      child.kill('SIGTERM') // 손자(짓는 자식)까지 끝낼 틈을 준다
      hard = setTimeout(() => child.kill('SIGKILL'), 5_000)
    }, limit)
    const end = (code: number | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      clearTimeout(hard)
      m.child = null
      const seconds = ((now() - m.at) / 1000).toFixed(0)
      // 띄운 뒤에 글이 또 바뀌었으면 장부의 지문이 print와 다르다 — 그래도 실은 것이고, 더 새것인지는 다음에 열 때 본다
      if (code === 0 && ledger(site).key !== before) {
        m.failed = null
        count(data, 'built', now())
        return say(`책을 새로 실었다 · ${seconds}초`)
      }
      const later = !late && LATER.find((w) => text.includes(w))
      if (later) return say('책을 싣다 멈췄다 — 다음에 열 때 다시 한다')
      const why = late ? LATE : (WHY.find((w) => text.includes(w)) ?? OTHER)
      m.failed = { print, why, times: m.failed?.print === print ? m.failed.times + 1 : 1 }
      say(`책을 싣지 못했다 — ${why}`)
    }
    child.once('error', () => end(null))
    child.once('close', end)
  }

  function look(site: BookSite, before: string | null): Verdict | null {
    const m = memoryOf(site)
    if (m.child) return { kind: 'wait' }
    const src = sourceOf({ root, writing, site })
    const state = stateOf(src, site)
    const print = printOf(src, state)
    const had = existsSync(join(liveOf(distOf(data, site), site), 'index.html'))
    const old = ledger(site)
    // 원문은 다시 뽑은 뒤에만: 뽑은 때가 그대로인데 글이 다르면 뽑는 도중이다
    if (had && (old.key === print || (state.drawn !== undefined && old.drawn === state.drawn))) return null
    const t = now()
    const early = t - m.at < GAP
    if (m.failed?.print === print && (early || !ONCE_MORE.includes(m.failed.why) || m.failed.times > 1)) {
      const token = print.slice(0, 12)
      return had && before === token ? null : { kind: 'fail', why: m.failed.why, before: had ? token : null }
    }
    const hold = had ? null : ({ kind: 'wait' } as const)
    if (early || taken(site)) return hold
    const age = t - Math.max(...state.committed.map((f) => lstatSync(join(src, f)).mtimeMs), state.drawn ?? 0)
    if (age >= 0 && age < QUIET) {
      if (m.waiting === null || t - m.waiting > GAP) m.waiting = t
      return t - m.waiting > PATIENCE ? hold : { kind: 'wait' }
    }
    m.waiting = null
    try {
      committed(codeOf(site))
    } catch {
      count(data, 'busy', t)
      say(`${CODE_BUSY} — 앞의 글을 보인다`)
      return had ? null : { kind: 'fail', why: CODE_BUSY, before: null }
    }
    start(site, m, print, old.key)
    return { kind: 'wait' }
  }

  return (site, req) => {
    if (!openedByHand(req)) return null
    try {
      return look(site, new URLSearchParams((req.url ?? '').split('#')[0].split('?')[1]).get('before'))
    } catch {
      return null // 책 폴더가 없거나 목록이 이상하다 → 새로 싣지 않는다 (BK14). 앞의 글이 없으면 "없음" 쪽
    }
  }
}

// ── 센 것 ── 날마다 새로 실은 수와, 화면 코드를 고치는 중이라 앞의 글을 보인 수 (명세 8절 걸음 4). 수와 날만 적는다
type Opens = Record<string, { built: number; busy: number }>
const opensAt = (data: string) => join(shelfOf(data), 'opens.json')
const dayOf = (t: number) => new Date(t).toLocaleDateString('sv')
function readOpens(data: string): Opens {
  try {
    const got = JSON.parse(readFileSync(opensAt(data), 'utf8')) as Opens
    return Object.fromEntries(Object.entries(got).filter(([d, n]) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isSafeInteger(n?.built) && Number.isSafeInteger(n?.busy)))
  } catch {
    return {}
  }
}
function count(data: string, what: 'built' | 'busy', t: number): void {
  try {
    if (lstatSync(opensAt(data), { throwIfNoEntry: false })?.isSymbolicLink()) return
    const opens = readOpens(data)
    const today = (opens[dayOf(t)] ??= { built: 0, busy: 0 })
    today[what]++
    const kept = Object.entries(opens).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-30)
    writeFileSync(opensAt(data), JSON.stringify(Object.fromEntries(kept)), { mode: 0o600 })
  } catch {
    // 못 세도 책은 열린다
  }
}
export function opensLine(data: string, t = Date.now()): string {
  const since = dayOf(t - 6 * 86_400_000)
  const week = Object.entries(readOpens(data)).filter(([d]) => d >= since)
  const sum = (what: 'built' | 'busy') => week.reduce((n, [, v]) => n + v[what], 0)
  return `지난 이레: 열 때 새로 실음 ${sum('built')}번 · 코드를 고치는 중이라 앞의 글을 보임 ${sum('busy')}번`
}
