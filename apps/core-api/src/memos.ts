// 메모 길 (이슈 #170, docs/plan/plan-memo-cue.md 5절, docs/security/security-memos.md M3 · M4 · M6 · M8):
//   GET /api/memos?persona=ceo — 최근 200줄 + 살아 있는 것 · 휴지통에 있는 것의 uid와 rev. persona=(빈 값)은 공통 메모
//   PUT /api/memos/<uid> — 넣기와 고치기 { persona, text, createdAt, updatedAt, base }
//   POST /api/memos/<uid>/trash · /restore — { base }
// 문은 parts/memos.ts: 쓰는 사이트의 화면에서 온 것만. 개발 사이트에는 저장소를 주지 않는다 (DB 쓰기를 켜도).
// 길 안의 오류는 모두 잡아 낱말로 답한다. 답에 메모 글이 실리는 것은 목록과 409의 row뿐이다
import { anyMemo, listMemos, putMemo, ReceivedDbError, restoreMemo, trashMemo, type Db, type MemoMoved, type MemoSaved } from '@madeleine/db'
import { isMemoPersona, isMemoUid, MEMO_BODY_MAX, MEMO_MOVE_BODY_MAX, parseMemoMove, parseMemoPut, type Checked, type MemoList, type MemoPut } from '@madeleine/db/memo'
import { readCapped, type Ask, type PartSite, type Road } from '@madeleine/gate'

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
const SHAPES: [method: string, path: RegExp][] = [
  ['GET', /^\/api\/memos$/],
  ['PUT', new RegExp(`^/api/memos/${UUID}$`)],
  ['POST', new RegExp(`^/api/memos/${UUID}/(trash|restore)$`)],
]
export const isMemoRoute = (method: string, path: string) => SHAPES.some(([m, re]) => m === method && re.test(path))

export const MEMO_OFF_REASON = '이 사이트는 메모 길을 열지 않는다 (쓰는 사이트만). 메모는 이 브라우저에만 남는다'
export const MEMO_READ_REASON = '메모는 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'
export const MEMO_NOT_YET = '메모 표가 아직 없다 (마이그레이션 전). 메모는 브라우저에서 기다린다'

export type MemoStore = {
  list: (persona: string | null) => Promise<MemoList>
  put: (uid: string, put: MemoPut) => Promise<MemoSaved>
  trash: (uid: string, base: number | null) => Promise<MemoMoved>
  restore: (uid: string, base: number | null) => Promise<MemoMoved>
  any: () => Promise<boolean>
}
export const dbMemoStore = (db: Db): MemoStore => ({
  list: (persona) => listMemos(db, persona),
  put: (uid, put) => putMemo(db, uid, put),
  trash: (uid, base) => trashMemo(db, uid, base),
  restore: (uid, base) => restoreMemo(db, uid, base),
  any: () => anyMemo(db),
})

export type MemoSetup = { open: boolean; store: MemoStore | undefined }
export const memoSetupOf = (site: Pick<PartSite, 'id'>, make: () => MemoStore): MemoSetup => (site.id === 'author' ? { open: true, store: make() } : { open: false, store: undefined })

// 읽기는 이 화면에서 연 것만, 쓰기는 site.pressed(누른 것만 + Origin)
export function memoDenyReason(setup: Pick<MemoSetup, 'open'>, site: PartSite, ask: Ask): string | null {
  if (!setup.open) return MEMO_OFF_REASON
  if (ask.method !== 'GET') return site.pressed(ask)
  return ask.secFetchSite === 'same-origin' ? null : MEMO_READ_REASON
}

const NO_STORE = { 'Cache-Control': 'no-store' }
const codeOf = (e: unknown) => (e instanceof ReceivedDbError ? e.code : 'unknown')
const isJson = (type: string | undefined) => /^application\/json\s*(;|$)/i.test(type ?? '')

export function mountMemos(road: Road, { store }: MemoSetup) {
  type C = Parameters<Parameters<Road['put']>[1]>[0]
  const failed = (c: C, what: string, e: unknown) => (codeOf(e) === '42P01' ? c.json({ detail: MEMO_NOT_YET, notYet: true }, 503, NO_STORE) : c.json({ detail: `${what} 못함 (${codeOf(e)})` }, 500, NO_STORE))

  async function bodyOf<T>(c: C, max: number, parse: (body: unknown) => Checked<T>): Promise<{ value: T } | { answer: Response }> {
    const refuse = (detail: string, status: 400 | 413 | 415) => ({ answer: c.json({ detail }, status, NO_STORE) })
    if (!isJson(c.req.header('content-type'))) return refuse('application/json만 받는다', 415)
    const raw = await readCapped(c.req.raw, max)
    if (raw === null) return refuse(`본문이 너무 크다 (${Math.floor(max / 1024)}KB까지)`, 413)
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      return refuse('본문이 JSON이 아니다', 400)
    }
    const read = parse(body)
    return read.ok ? { value: read.value } : refuse(read.why, 400)
  }
  function answer(c: C, uid: string, r: MemoMoved) {
    if (r.state === 'saved') return c.json({ uid: uid.toLowerCase(), rev: r.rev }, 200, NO_STORE)
    if (r.state === 'none') return c.json({ detail: '그 메모가 없다', uid: uid.toLowerCase(), gone: true }, 404, NO_STORE)
    return c.json({ detail: r.row.deletedAt ? '휴지통에 있는 메모다' : '다른 곳에서 먼저 바뀐 메모다', row: r.row }, 409, NO_STORE)
  }

  road.get('/memos', async (c) => {
    if (!store) return c.json({ detail: MEMO_OFF_REASON }, 403, NO_STORE)
    const persona = c.req.query('persona')
    if (persona === undefined || (persona !== '' && !isMemoPersona(persona))) return c.json({ detail: 'persona는 빈 값(공통)이거나 페르소나 id' }, 400, NO_STORE)
    try {
      return c.json(await store.list(persona || null), 200, NO_STORE)
    } catch (e) {
      return failed(c, '메모를 읽지', e)
    }
  })

  road.put('/memos/:uid', async (c) => {
    const uid = c.req.param('uid')
    if (!store) return c.json({ detail: MEMO_OFF_REASON }, 403, NO_STORE)
    if (!isMemoUid(uid)) return c.json({ detail: 'uid는 UUID 꼴' }, 404, NO_STORE)
    try {
      const body = await bodyOf(c, MEMO_BODY_MAX, parseMemoPut)
      return 'answer' in body ? body.answer : answer(c, uid, await store.put(uid, body.value))
    } catch (e) {
      return failed(c, '메모를 저장하지', e)
    }
  })

  for (const op of ['trash', 'restore'] as const)
    road.post(`/memos/:uid/${op}`, async (c) => {
      const uid = c.req.param('uid') ?? ''
      if (!store) return c.json({ detail: MEMO_OFF_REASON }, 403, NO_STORE)
      if (!isMemoUid(uid)) return c.json({ detail: 'uid는 UUID 꼴' }, 404, NO_STORE)
      try {
        const body = await bodyOf(c, MEMO_MOVE_BODY_MAX, parseMemoMove)
        return 'answer' in body ? body.answer : answer(c, uid, await store[op](uid, body.value))
      } catch (e) {
        return failed(c, op === 'trash' ? '휴지통으로 보내지' : '되살리지', e)
      }
    })
}

// 첫 화면의 안내가 묻는 "넣은 적이 있나"에 보탤 것. 있다 · 없다만이고, 못 읽으면 없다고 한다 (안내가 설 뿐 잃는 것이 없다)
export async function memosStarted({ store }: MemoSetup, secFetchSite: string | undefined): Promise<boolean> {
  if (!store || secFetchSite !== 'same-origin') return false
  return store.any().catch(() => false)
}
