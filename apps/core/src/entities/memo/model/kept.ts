// 남긴 메모 (docs/plan/plan-memo-pruning.md 8 · 11절 걸음 1, docs/plan/plan-memo-cue.md 5절, 이슈 #170). 이 브라우저의 localStorage에 메모마다 열쇠 하나
// (madeleine.memo.kept.<누구>.<메모 id>) — 두 탭이 저마다 남겨도 서로 덮지 않는다. id는 화면이 만들고 바뀌지 않는다. 누구 = 페르소나 id, 공통 메모 서랍은 WIDGET_MEMO_ID
// 쓰는 사이트에서는 move.ts가 이것을 뒤에서 표로 옮기고, 옮긴 것은 사본으로 남긴다. 옮겼는지는 글과 줄의 print를 견주어 안다
import { browserKey } from '@madeleine/browser-keys'
import { SITE } from '@/shared/config'
import { drop, heldAt, heldKeys, hold, keysOf, local, newId, put, readRaw, release, session, whenFull, type Area, type Why } from '@/shared/draft'

export const MOVES = SITE.id === 'author' // 개발 사이트의 메모는 그 브라우저에만 남는다

export type Memo = {
  id: string
  persona: string
  text: string // 글 전체 그대로
  createdAt: string // ISO
  updatedAt: string // ISO
  otherTab?: true // 다른 탭이 먼저 고쳐 새 줄로 남긴 글
  elsewhere?: true // 다른 브라우저가 먼저 고쳐 새 줄로 남긴 글
  rev?: number // 표에서 마지막으로 본 것. 없으면 아직 옮기지 않았다
  print?: string // 표의 그 rev에 있는 글의 지문. 지금 글과 다르면 옮긴 뒤에 고친 것이다 — 이것을 모르는 옛 코드의 탭이 고쳐도 알아본다
  sent?: string[] // 보냈는데 답을 못 들은 글들의 지문. 표에 이 글이 있으면 남의 것이 아니라 내가 앞서 보낸 것이다
  back?: true // 지웠다 되돌렸다 — 표에서도 되살린다
  refused?: string // 표가 받지 않는 까닭. 고치기 전에는 다시 보내지 않는다
}
export const isMoved = (m: Memo) => m.rev !== undefined && !m.back && m.print === printOf(m.text)

// 글의 지문 (길이 + 106비트). 같은 글인지만 가린다 — 글은 담기지 않는다
export function printOf(text: string): string {
  const half = (seed: number) => {
    let [a, b] = [0xdeadbeef ^ seed, 0x41c6ce57 ^ seed]
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      a = Math.imul(a ^ c, 2654435761)
      b = Math.imul(b ^ c, 1597334677)
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
  }
  return `${text.length.toString(36)}-${half(0)}-${half(0x9e3779b9)}`
}

// 입력부의 배치가 설 자리 (걸음 5). 글과 다른 열쇠라는 것만 정해 둔다 — 아직 읽지도 쓰지도 않는다
export const MEMO_LAYOUT_KEY = browserKey('memo.layout')

export const KEPT_PREFIX = `${browserKey('memo.kept')}.`
export const keptPrefix = (persona: string) => `${KEPT_PREFIX}${persona}.`
export const keptKey = (m: Pick<Memo, 'id' | 'persona'>) => keptPrefix(m.persona) + m.id

function parse(raw: string | null): Memo | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Memo | null
    if (v && [v.id, v.persona, v.text, v.createdAt, v.updatedAt].every((s) => typeof s === 'string')) return v
  } catch {
    // 꼴이 다르면 보이지 않을 뿐 지우지 않는다
  }
  return null
}

// 표에서 읽었지만 브라우저에 다 두지 못한 줄 (이 문서의 기억). 목록에는 함께 선다
const remote = new Map<string, Memo>()
export const clearRemote = () => remote.clear()
export function setRemote(persona: string, memos: Memo[]) {
  for (const m of remote.values()) if (m.persona === persona) remote.delete(m.id)
  for (const m of memos) remote.set(m.id, m)
}
const remoteAt = (m: Pick<Memo, 'id' | 'persona'>, area: Area) => {
  const r = area === local ? remote.get(m.id) : undefined
  return r?.persona === m.persona && !isGone(r.id) ? r : null
}

// 지웠다는 표시: 옮긴 메모를 닿지 않는 동안 지워도 되살아나지 않게. 글은 두지 않는다
export type Gone = Pick<Memo, 'id' | 'persona' | 'rev'> & { at: string }
const GONE_PREFIX = `${browserKey('memo.gone')}.`
export const goneOf = (key: string) => (key.startsWith(GONE_PREFIX) ? key.slice(GONE_PREFIX.length) : null)
export const isGone = (id: string) => readRaw(GONE_PREFIX + id) !== null
export const dropGone = (id: string) => void drop(GONE_PREFIX + id)
export const forget = (id: string) => void remote.delete(id)
export function listGone(): Gone[] {
  return keysOf(GONE_PREFIX).map((k) => {
    try {
      const v = JSON.parse(readRaw(k) ?? 'null') as Gone | null
      if (Number.isInteger(v?.rev)) return { id: goneOf(k)!, persona: String(v!.persona), rev: v!.rev, at: String(v!.at) }
    } catch {
      // 아래에서 rev를 모르는 것으로
    }
    return { id: goneOf(k)!, persona: '', at: '' }
  })
}
export function noteRev(id: string, rev: number) {
  const g = listGone().find((x) => x.id === id)
  if (g) put(GONE_PREFIX + id, JSON.stringify({ persona: g.persona, rev, at: g.at }))
}

// 누구의 것이든 남긴 메모가 하나라도 있나
export const hasMemos = (area: Area = local) => keysOf(KEPT_PREFIX, area).length > 0 || (area === local && remote.size > 0)

const byMade = (a: Memo, b: Memo) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)

// 브라우저에 있는 것 (persona가 없으면 모두)
export const allKept = (persona?: string, area: Area = local) => keysOf(persona === undefined ? KEPT_PREFIX : keptPrefix(persona), area).flatMap((k) => parse(readRaw(k, area)) ?? [])

export const byNew = (a: Memo, b: Memo) => b.updatedAt.localeCompare(a.updatedAt) || byMade(b, a)
// 고친 때 최근 것부터
export function listMemos(persona: string, area: Area = local): Memo[] {
  const mine = allKept(persona, area)
  const ids = new Set(mine.map((m) => m.id))
  return [...mine, ...[...remote.values()].filter((m) => m.persona === persona && !ids.has(m.id) && remoteAt(m, area))].sort(byNew)
}

// 모두 복사: 만든 차례대로, 사이에 선 하나
export const allText = (memos: Memo[]) => [...memos].sort(byMade).map((m) => m.text).join('\n\n---\n\n')

export type Saved = { ok: true; memo: Memo; split?: true } | { ok: false; why: Why } // split = 다른 탭의 글을 두고 새 줄로 남김

export function addMemo(persona: string, text: string, otherTab = false, area: Area = local): Saved {
  const now = new Date().toISOString()
  const memo: Memo = { id: newId(), persona, text, createdAt: now, updatedAt: now, ...(otherTab && { otherTab }) }
  const why = put(keptKey(memo), JSON.stringify(memo), area)
  return why ? { ok: false, why } : { ok: true, memo }
}

// 있던 메모 자리에 쓰는 한 길. seen = 이 탭이 본 글(없던 자리면 undefined). 지금 저장된 것이 그것과 다르면 덮지 않고 새 줄로
function commit(memo: Memo, seen: string | undefined, area: Area): Saved {
  const raw = readRaw(keptKey(memo), area)
  const now = raw === null ? remoteAt(memo, area) : parse(raw)
  if (now?.text === memo.text) return { ok: true, memo: now }
  if (raw === null && !now ? seen !== undefined : now?.text !== seen || !now) {
    const added = addMemo(memo.persona, memo.text, true, area)
    return added.ok ? { ...added, split: true } : added
  }
  // 그사이 옮겨졌을 수 있다 — rev와 표시는 지금 저장된 것의 것
  const { refused: _, ...kept } = now ?? memo
  const next: Memo = { ...kept, text: memo.text, updatedAt: memo.updatedAt }
  const why = put(keptKey(memo), JSON.stringify(next), area)
  return why ? { ok: false, why } : { ok: true, memo: next }
}

// 고쳐 남기기. from = 고치기 시작할 때의 메모
export const saveMemo = (from: Memo, text: string, area: Area = local) => commit({ ...from, text, updatedAt: new Date().toISOString() }, from.text, area)

// 지우기. 그사이 다른 탭이 고쳤으면 지우지 않고(changed), 이미 없으면 없다고 한다(gone)
export function removeMemo(memo: Memo, area: Area = local): 'removed' | 'gone' | 'changed' | Why {
  const raw = readRaw(keptKey(memo), area)
  const now = raw === null ? remoteAt(memo, area) : parse(raw)
  if (raw === null && !now) return drop(keptKey(memo), area) ?? 'gone'
  if (now?.text !== memo.text) return 'changed'
  if (MOVES) {
    // 표시를 먼저 — 못 남기면 지우지 않는다. 넣기의 답을 잃었을 수 있어, 옮긴 적을 모르는 것에도 남긴다
    const why = put(GONE_PREFIX + memo.id, JSON.stringify({ persona: memo.persona, rev: now.rev, at: new Date().toISOString() }), area)
    if (why) return why
  }
  const why = drop(keptKey(memo), area)
  if (why) return why
  if (area === local) forget(memo.id)
  return 'removed'
}

// 되돌리기: 지운 메모를 제 이름으로. 그사이 다른 탭이 되살려 고쳤으면 새 줄로
export function putBack(memo: Memo, area: Area = local): Saved {
  const rev = (MOVES && area === local ? listGone().find((g) => g.id === memo.id)?.rev : undefined) ?? memo.rev // 지운 뒤에 알게 된 것이 있으면 그것
  const saved = commit(MOVES ? { ...memo, ...(rev !== memo.rev && { rev, print: undefined }), back: true } : memo, undefined, area)
  if (saved.ok && MOVES) drop(GONE_PREFIX + memo.id, area)
  return saved
}

// ── 옮기기(move.ts)가 쓰는 것 ──
export const keptAt = (m: Pick<Memo, 'id' | 'persona'>): Memo | null => parse(readRaw(keptKey(m))) ?? remoteAt(m, local)
export const copyAt = (m: Pick<Memo, 'id' | 'persona'>): Memo | null => parse(readRaw(keptKey(m))) // 브라우저에 둔 것만
export const dropKept = (m: Pick<Memo, 'id' | 'persona'>) => {
  forget(m.id)
  return drop(keptKey(m)) === null
}
// 글은 그대로 두고 옮긴 표시만 바꾼다. 남았으면 참
export const renew = (m: Memo, marks: Partial<Pick<Memo, 'rev' | 'print' | 'sent' | 'back' | 'refused'>>) => put(keptKey(m), JSON.stringify({ ...m, ...marks })) === null
// 표의 글을 사본으로. 두지 못하면 옛 사본을 걷는다 — 표의 것은 기억(remote)이 보인다
const COPY_ROOM = 2_000_000 // 새 사본은 여기까지만 둔다. 쓰다 만 글과 아직 안 옮긴 글의 자리를 남긴다 (브라우저의 한도는 500만 자쯤)
export function writeCopy(copy: Memo) {
  remote.set(copy.id, copy)
  const raw = readRaw(keptKey(copy))
  const was = parse(raw)
  const next = JSON.stringify({ ...copy, ...(was?.otherTab && { otherTab: true }), ...(was?.elsewhere && { elsewhere: true }) })
  if (next === raw) return
  if (raw === null && keysOf(KEPT_PREFIX).reduce((n, k) => n + (readRaw(k)?.length ?? 0), next.length) > COPY_ROOM) return
  if (put(keptKey(copy), next)) drop(keptKey(copy))
}
// 이 브라우저의 글을 새 이름의 새 줄로. 남았으면 참
export function splitOff({ persona, text, createdAt, updatedAt }: Memo): boolean {
  const memo: Memo = { id: newId(), persona, text, createdAt, updatedAt, elsewhere: true }
  return put(keptKey(memo), JSON.stringify(memo)) === null
}
// 자리가 모자라면 옮긴 사본만, 오래된 것부터. 표에 있는 글이다
whenFull(() => {
  const oldest = allKept().filter(isMoved).sort(byNew).at(-1)
  if (!oldest) return false
  remote.set(oldest.id, oldest)
  return drop(keptKey(oldest)) === null
})

// 고치는 중인 글 (저장 누르기 전): 이 탭의 세션 저장소 — 새로 고쳐도 남고, 다른 탭의 고치기와 섞이지 않는다
// 저장하지 못한 것은 쓰다 만 글처럼 이 문서의 기억에 둔다 (why = 그 까닭)
export type MemoEdit = { memo: Memo; text: string; why?: Why } // memo = 고치기 시작할 때의 것
const editPrefix = (persona: string) => `${browserKey('memo.edit')}.${persona}.`
const editKey = (m: Memo) => editPrefix(m.persona) + m.id

export function listEdits(persona: string, area: Area = session): MemoEdit[] {
  const prefix = editPrefix(persona)
  return [...new Set([...heldKeys(prefix), ...keysOf(prefix, area)])].flatMap((k) => {
    const kept = heldAt<MemoEdit>(k)
    if (kept) return kept
    try {
      const v = JSON.parse(readRaw(k, area) ?? 'null') as MemoEdit | null
      return v && typeof v.text === 'string' && parse(JSON.stringify(v.memo)) ? v : []
    } catch {
      return []
    }
  })
}

export function keepEdit({ memo, text }: MemoEdit, area: Area = session): Why | null {
  const why = put(editKey(memo), JSON.stringify({ memo, text }), area)
  if (why) hold(editKey(memo), { memo, text, why } satisfies MemoEdit)
  else release(editKey(memo))
  return why
}
export function dropEdit(memo: Memo, area: Area = session) {
  release(editKey(memo))
  drop(editKey(memo), area)
}
