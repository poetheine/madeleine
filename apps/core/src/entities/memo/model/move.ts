// 남긴 메모를 뒤에서 표로 옮긴다 (docs/plan/plan-memo-cue.md 5절, docs/security/security-memos.md M10 ~ M13). 남기기는 늘 브라우저에 먼저다 — 여기가 멈춰도 글은 kept.ts에 있다.
// /api/memos로 나가는 요청은 이 파일의 ask 하나뿐이다. 메모 입력부가 떠 있는 동안에만 돈다: 갈무리 보기를 켜거나 입력부가 내려가면 가던 요청을 끊고 답을 버린다 (M10).
// 걷거나 덮기는 꼴이 맞는 답을 보고서만 한다. 모르는 답이면 아무것도 바꾸지 않고 뒤에 다시 한다 (M12)
import { browserKey } from '@madeleine/browser-keys'
import { isMemoList, isMemoUid, isMemoView, parseMemoPut, type MemoList, type MemoView } from '@madeleine/db/memo'
import { withLock } from '@/shared/draft'
import { WIDGET_MEMO_ID } from './draft'
import { allKept, clearRemote, copyAt, dropGone, dropKept, isGone, isMoved, keptAt, keptKey, listGone, MOVES, noteRev, printOf, renew, setRemote, splitOff, writeCopy, type Gone, type Memo } from './kept'

// here = 이 브라우저에만 남는다 (개발 사이트 · 표가 아직 없음) · asking = 아직 답을 못 들음 · ok = 닿는다 · away = 닿지 않는다
export type MoveState = { reach: 'here' | 'asking' | 'ok' | 'away'; note: string; older: Readonly<Record<string, number>> } // older = 표에는 있는데 목록에 다 싣지 못한 수 (페르소나마다)
let state: MoveState = { reach: MOVES ? 'asking' : 'here', note: '', older: {} }
const watchers = new Set<() => void>()
export const moveNow = () => state
export const watchMove = (f: () => void) => {
  watchers.add(f)
  return () => void watchers.delete(f)
}
const tell = (next: Partial<MoveState> = {}) => {
  state = { ...state, ...next }
  watchers.forEach((f) => f())
}

const LOCK = browserKey('memo.move') // 한 번에 한 탭만
const AGAIN_MS = [5_000, 30_000, 120_000] // 그다음은 창으로 돌아올 때
const WAIT_MS = 20_000

type Session = { stop: AbortController; running: boolean; again: 'no' | 'send' | 'all'; tries: number; notYet: boolean; left: boolean; timer?: ReturnType<typeof setTimeout> }
let session: Session | null = null
const shown = new Map<symbol, string[]>() // 떠 있는 입력부와 그것이 보이는 페르소나

const apiPersona = (persona: string) => (persona === WIDGET_MEMO_ID ? null : persona)
const ownPersona = (persona: string | null) => persona ?? WIDGET_MEMO_ID
export const copyOf = (r: MemoView): Memo => ({ id: r.uid, persona: ownPersona(r.persona), text: r.text, createdAt: r.createdAt, updatedAt: r.updatedAt, rev: r.rev, print: printOf(r.text) })

// ── 보내기 ──
type Answer = { status: number; body: any }
async function ask(s: Pick<Session, 'stop'>, method: 'GET' | 'PUT' | 'POST', path: string, body?: unknown): Promise<Answer | null> {
  if (s.stop.signal.aborted) return null
  const one = new AbortController()
  const end = () => one.abort()
  s.stop.signal.addEventListener('abort', end, { once: true })
  const limit = setTimeout(end, WAIT_MS)
  try {
    const res = await fetch(`/api/memos${path}`, { method, signal: one.signal, headers: { Accept: 'application/json', ...(body !== undefined && { 'Content-Type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }) })
    const json = (await res.json()) as unknown
    return s.stop.signal.aborted || json === null || typeof json !== 'object' ? null : { status: res.status, body: json }
  } catch {
    return null
  } finally {
    clearTimeout(limit)
    s.stop.signal.removeEventListener('abort', end)
  }
}
const savedRev = (a: Answer, id: string): number | null => (a.status === 200 && a.body.uid === id && Number.isInteger(a.body.rev) && a.body.rev >= 1 ? a.body.rev : null)
const notThere = (a: Answer, id: string) => a.status === 404 && a.body.gone === true && a.body.uid === id
const rowOf = (a: Answer, id: string): MemoView | null => (a.status === 409 && isMemoView(a.body.row) && a.body.row.uid === id ? a.body.row : null)
// ok = 할 일을 마쳤다 · again = 사정이 바뀌어 다시 본다 · skip = 이것만 안 된다, 나머지는 이어 간다 · stop = 지금은 아무것도 안 된다
type Step = 'ok' | 'again' | 'skip' | 'stop'
function fail(s: Session, a: Answer): 'skip' | 'stop' {
  if (a.status === 500) return 'skip' // 길은 닿았고 이 줄에서 탈이 났다
  s.notYet = a.status === 503 && a.body.notYet === true
  return 'stop'
}

async function sendGone(s: Session, g: Gone): Promise<Step> {
  if (!isMemoUid(g.id)) return dropGone(g.id), 'ok'
  const a = await ask(s, 'POST', `/${g.id}/trash`, { base: g.rev ?? null })
  if (!a) return 'stop'
  if (!isGone(g.id)) return 'ok' // 답을 기다리는 사이 되돌렸다 — 되살리기가 맡는다
  const row = rowOf(a, g.id)
  if (savedRev(a, g.id) === null && !notThere(a, g.id) && !row) return fail(s, a)
  if (row && row.deletedAt === null && g.rev === undefined) return sendGone(s, { ...g, rev: row.rev }) // 넣기의 답을 못 들은 채 지웠다
  dropGone(g.id)
  if (row && row.deletedAt === null) {
    writeCopy(copyOf(row))
    tell({ note: '다른 곳에서 고친 글이라 지우지 않았다' })
  }
  return 'ok'
}

// 표의 글은 제 이름으로 두고 이 브라우저의 글은 새 줄로 — 두 글이 모두 남는다. 새 줄을 못 남기면 아무것도 바꾸지 않는다
function settle(m: Memo, row: MemoView): boolean {
  const same = m.text === row.text && m.persona === ownPersona(row.persona)
  if (!same && !splitOff(m)) return false
  if (row.deletedAt !== null) dropKept(m)
  else {
    if (m.persona !== ownPersona(row.persona)) dropKept(m)
    writeCopy(copyOf(row))
  }
  if (!same) tell({ note: row.deletedAt === null ? '다른 곳에서 먼저 바뀐 메모라 이 브라우저의 글은 새 줄로 남겼다' : '휴지통에 있는 메모를 고친 글이라 새 줄로 남겼다' })
  else if (row.deletedAt !== null) tell({ note: '다른 곳에서 지운 메모다. 휴지통에 있다' })
  return true
}

// 메모 하나를 잠그고, 잠근 뒤 다시 읽어 견준다. 답을 기다리는 사이 지웠으면 다시 쓰지 않는다 — 표에서 본 rev만 지웠다는 표시에 적는다
const locked = (s: Session, m: Pick<Memo, 'id' | 'persona'>, change: (now: Memo) => boolean, rev?: number): Promise<Step> =>
  withLock(keptKey(m), () => {
    if (s.stop.signal.aborted) return 'stop'
    const now = isGone(m.id) ? null : keptAt(m)
    if (now) return change(now) ? 'again' : 'skip'
    if (rev) noteRev(m.id, rev)
    return 'ok'
  })

const UNKNOWN = { rev: undefined, print: undefined, sent: undefined } as const // 표에 무엇이 있는지 모른다

// 지웠다 되돌린 메모를 표에서도. 되돌린 글은 걷지 않는다
async function bringBack(s: Session, m: Memo): Promise<Step> {
  const a = await ask(s, 'POST', `/${m.id}/restore`, { base: m.rev ?? null })
  if (!a) return 'stop'
  const rev = savedRev(a, m.id)
  const row = rowOf(a, m.id)
  if (rev !== null) return locked(s, m, (now) => renew(now, { back: undefined, ...(now.rev !== undefined && now.rev === m.rev ? { rev } : UNKNOWN) }), rev) // 되살리면 rev가 오르고 글은 그대로다
  if (notThere(a, m.id)) return locked(s, m, (now) => renew(now, { back: undefined, ...UNKNOWN }))
  if (!row) return fail(s, a)
  return locked(s, m, (now) => {
    const print = printOf(row.text)
    if (ownPersona(row.persona) !== now.persona || !(now.text === row.text || now.print === print || now.sent?.includes(print))) return settle(now, row)
    return renew(now, { rev: row.rev, print }) // 이 rev로 한 번 더. 이미 살아 있어도 — 되살리기가 rev를 올려야 늦어진 지우기가 막힌다
  })
}

const SENT_MAX = 20
async function putOne(s: Session, was: Memo): Promise<Step> {
  // 모르는 줄이면 base를 비운다 — 짐작한 번호로 남의 글을 덮지 않게.
  // 백업으로 되돌린 DB에서 다른 글이 우연히 같은 rev에 이르면 여기서 가리지 못한다
  let m = was
  let print = ''
  const ready = await locked(s, was, (now) => {
    m = now
    print = printOf(now.text)
    // 보내기 전에 적는다. 못 적어도 보낸다 — 답을 잃었을 때 새 줄로 갈라질 뿐이다
    if (!now.sent?.includes(print)) renew(now, { sent: [...(now.sent ?? []), print].slice(-SENT_MAX) })
    return true
  })
  if (ready !== 'again') return ready
  if (isMoved(m)) return 'ok'
  const sent = { persona: apiPersona(m.persona), text: m.text, createdAt: timeOf(m.createdAt), updatedAt: timeOf(m.updatedAt), base: m.rev ?? null }
  const refuse = (why: string) => locked(s, m, (now) => now.text !== sent.text || renew(now, { refused: why }))
  const checked = parseMemoPut(sent)
  if (!checked.ok) return refuse(checked.why)
  const a = await ask(s, 'PUT', `/${m.id}`, sent)
  if (!a) return 'stop'
  const rev = savedRev(a, m.id)
  if (rev !== null) return locked(s, m, (now) => renew(now, { rev, print, sent: undefined }), rev)
  const row = rowOf(a, m.id)
  if (row)
    return locked(s, m, (now) => {
      const there = printOf(row.text)
      const mine = row.deletedAt === null && ownPersona(row.persona) === now.persona && (now.text === row.text || !!now.sent?.includes(there))
      return mine ? renew(now, { rev: row.rev, print: there }) : settle(now, row)
    })
  if (a.status === 400 || a.status === 413) return refuse(typeof a.body.detail === 'string' ? a.body.detail : '받을 수 없는 글이다')
  return fail(s, a)
}
// 읽히지 않는 때는 지금으로 — 때 하나 때문에 글을 못 옮기지 않게
const timeOf = (iso: string) => {
  const at = new Date(iso)
  return (Number.isNaN(at.getTime()) || at.getUTCFullYear() < 2000 ? new Date() : at).toISOString()
}

const waits = (m: Memo | null): m is Memo => m !== null && !isMoved(m) && !m.refused
async function sendOne(s: Session, was: Memo): Promise<Step> {
  for (let i = 0; i < 6; i++) {
    const m = keptAt(was)
    if (!waits(m)) return 'ok'
    const step = !isMemoUid(m.id) ? await locked(s, m, (now) => renew(now, { refused: '메모의 이름이 옮길 수 없는 꼴이다' })) : m.back ? await bringBack(s, m) : await putOne(s, m)
    if (step !== 'again') return step
  }
  return 'skip'
}

// 보낼 것을 모두. 하나가 안 되면 그것만 남기고 이어 간다
async function sendAll(s: Session): Promise<'ok' | 'skip' | 'stop'> {
  const skipped = new Set<string>()
  for (const g of listGone()) {
    const step = await sendGone(s, g)
    if (step === 'stop') return 'stop'
    if (step === 'skip') skipped.add(g.id)
  }
  // 보내다 갈라져 생긴 새 줄까지. 끝없이 갈라지지는 않게 몇 번만
  for (let i = 0; i < 3; i++) {
    const left = allKept().filter((m) => waits(m) && !skipped.has(m.id))
    if (!left.length) break
    for (const m of left) {
      const step = await sendOne(s, m)
      if (step === 'stop') return 'stop'
      if (step === 'skip') skipped.add(m.id)
    }
  }
  return skipped.size ? 'skip' : 'ok'
}

// 그 페르소나의 메모가 몇 개인가 (지우기 전 글 — docs/security/security-persona-create.md PC23). 읽어 두지도 고치지도 않는다. 표에 묻지 못하면 null
export async function countMemos(persona: string, stop: AbortController): Promise<number | null> {
  const own = allKept(persona).filter((m) => !isGone(m.id))
  if (!MOVES) return own.length
  const a = await ask({ stop }, 'GET', `?persona=${encodeURIComponent(persona)}`)
  if (a?.status !== 200 || !isMemoList(a.body, persona)) return null
  const trash = new Set(a.body.trash.map((m) => m.uid))
  return new Set([...a.body.live.map((m) => m.uid).filter((id) => !isGone(id)), ...own.map((m) => m.id).filter((id) => !trash.has(id))]).size
}

// ── 읽기 ── 사본을 쓰고 걷는 일은 모두 메모 하나씩 잠그고 다시 읽은 뒤에
async function read(s: Session, persona: string): Promise<boolean> {
  const a = await ask(s, 'GET', `?persona=${encodeURIComponent(apiPersona(persona) ?? '')}`)
  if (!a) return false
  if (a.status !== 200 || !isMemoList(a.body, apiPersona(persona))) return fail(s, a), false
  const list: MemoList = a.body
  const rows = new Map(list.items.filter((r) => !isGone(r.uid)).map((r) => [r.uid, r]))
  const live = new Map(list.live.map((m) => [m.uid, m.rev]))
  const trash = new Map(list.trash.map((m) => [m.uid, m.rev]))
  setRemote(persona, [...rows.values()].map(copyOf))
  const change = (id: string, f: (now: Memo | null) => unknown) => withLock(keptKey({ id, persona }), () => void (!s.stop.signal.aborted && !isGone(id) && f(copyAt({ id, persona }))))
  for (const [id, r] of rows) {
    const now = copyAt({ id, persona })
    if (now && now.rev === r.rev && now.text === r.text && isMoved(now)) continue
    await change(id, (mine) => {
      if (mine && !isMoved(mine)) return // 아직 안 보낸 글은 건드리지 않는다
      // 표가 더 새것이 아닌데 글이 다르다(되돌린 DB): 이 브라우저의 글도 남긴다
      if (mine && mine.text !== r.text && r.rev <= mine.rev!) settle(mine, r)
      else writeCopy(copyOf(r))
    })
  }
  for (const { id } of allKept(persona)) {
    if (rows.has(id)) continue
    await change(id, (now) => {
      if (!now || !isMoved(now)) return // 안 보낸 것은 보낼 때 가린다
      const [there, gone] = [live.get(id), trash.get(id)]
      if (gone !== undefined) {
        // 휴지통의 것이 더 옛것이면(되돌린 DB) 이 글은 거기 없다 — 새 줄로 남기고 걷는다
        if (gone >= now.rev! || splitOff(now)) dropKept(now)
      } else if (there === undefined || there < now.rev!) renew(now, UNKNOWN) // 표에 없거나 더 옛것이다 — 다시 보내 가린다
    })
  }
  if (s.stop.signal.aborted) return false
  tell({ older: { ...state.older, [persona]: [...live.keys()].filter((id) => !isGone(id) && !keptAt({ id, persona })).length } })
  return true
}

// 참 = 닿았다
async function work(s: Session): Promise<boolean> {
  if (s.stop.signal.aborted) return false
  const all = s.again === 'all'
  s.again = 'no'
  s.notYet = s.left = false
  let sent = await sendAll(s)
  if (sent !== 'stop' && all) {
    for (const persona of new Set([...shown.values()].flat())) if (!(await read(s, persona))) return false
    if (allKept().some(waits)) sent = await sendAll(s) // 읽고 나서 다시 보낼 것이 생겼다
  }
  s.left = sent === 'skip'
  return sent !== 'stop'
}

function go(want: 'send' | 'all') {
  const s = session
  if (!s) return
  if (s.again !== 'all') s.again = want
  if (s.running) return
  clearTimeout(s.timer)
  s.running = true
  void withLock(LOCK, () => work(s))
    .catch(() => false)
    .then((ok) => {
      if (session !== s) return
      s.running = false
      tell({ reach: ok ? 'ok' : s.notYet ? 'here' : 'away' })
      const called = s.again !== 'no' // 도는 사이에 또 불렀다 (창으로 돌아옴 · 새로 남김) — 기다리지 않는다
      if (ok && !s.left) {
        s.tries = 0
        if (called) go(s.again as 'send' | 'all')
        return
      }
      s.again = 'all' // 다음에는 목록까지
      if (called) go('all')
      else if (s.tries < AGAIN_MS.length) s.timer = setTimeout(() => document.visibilityState === 'visible' && go('all'), AGAIN_MS[s.tries++])
    })
}
const back = () => {
  if (!session || document.visibilityState !== 'visible') return
  session.tries = 0
  go('all')
}

// 이 탭에서 남기거나 고치거나 지웠다
export function moveSoon() {
  if (!session) return
  if (state.note) tell({ note: '' })
  session.tries = 0
  go('send')
}

// 로그아웃하기 전에 (docs/plan/plan-login.md A9절 4): 아직 표로 옮기지 못한 것을 옮겨 보고, 남은 수를 준다. 지우지 않는다
export async function memosLeft(): Promise<number> {
  const left = () => (MOVES ? allKept().filter((m) => !isMoved(m)).length : 0)
  if (!left()) return 0
  const close = openMove([])
  for (let i = 0; i < 25 && left() && (session?.running || state.reach === 'asking'); i++) await new Promise((ok) => setTimeout(ok, 200))
  close()
  return left()
}

// 입력부가 뜨면 열고, 돌려주는 함수로 닫는다. 마지막이 닫히면 모두 멈춘다
export function openMove(personas: string[]): () => void {
  if (!MOVES) return () => undefined
  const me = Symbol()
  shown.set(me, personas)
  if (!session) {
    tell({ reach: 'asking', note: '' })
    session = { stop: new AbortController(), running: false, again: 'no', tries: 0, notYet: false, left: false }
    window.addEventListener('focus', back)
    window.addEventListener('pageshow', back)
    document.addEventListener('visibilitychange', back)
  }
  go('all')
  return () => {
    shown.delete(me)
    if (shown.size || !session) return
    session.stop.abort()
    clearTimeout(session.timer)
    session = null
    clearRemote()
    window.removeEventListener('focus', back)
    window.removeEventListener('pageshow', back)
    document.removeEventListener('visibilitychange', back)
  }
}
