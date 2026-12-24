// 상황 길 (이슈 #196, docs/spec/spec-situations.md 4절, docs/security/security-situations.md SI4 · SI5 · SI7 · SI20):
//   GET /api/situations — 지우지 않은 상황의 목록(담긴 링크 · 키워드의 수까지)과 못 읽은 파일의 까닭
//   GET /api/situations?deleted=1 — 지운 것만. `모든 상황…`을 열 때만 부른다. 앱이 켜질 때 읽는 답에는 지운 것이 없다
//   POST /api/situations { label, badge?, from } → 201 · POST /api/situations/<id>/<rename · away · open · delete · restore> { seen, … } → { id, seen, away?, deleted? }. 파일에 쓰는 것은 situation-store.ts
//   POST /api/situations/<id>/items — 링크 · 키워드를 담고 뺀다 { add: ['link:40'], remove: ['keyword:12'] } → { added, removed, had } (4-1절, SI12)
// 목록과 담기의 길은 상황 파일을 읽기만 한다: 폴더도 파일도 만들지 않고, 목록은 DB에서 세기만 한다. 만들고 치우는 길은 DB에 닿지 않는다. 메모는 세지도 읽지도 않는다. 상황이 없으면 DB에 묻지 않는다. 터미널에 아무것도 남기지 않는다 — 상황의 이름은 목록의 답에만 있다
import { changeItems, EditError, heldCounts, isDay, isReadOnlyError, ItemsError, parseItems, readSituations, situationBadge, situationsDirOf, situationTextProblem, type Db, type Held, type SituationStates } from '@madeleine/db'
import { readCapped, type Ask, type PartSite, type Road } from '@madeleine/gate'
import type { Context } from 'hono'
import { LENS_ID, PERSONA_IDS } from '../../../schemas/persona-schema.ts'
import { SITUATION_ACTIONS, StoreError, type Change, type SituationAction, type SituationStore } from './situation-store.ts'
import { siteDir } from './user-folder-guard.ts'

export const isSituationRoute = (method: string, path: string) => method === 'GET' && path === '/api/situations'
export const isCreateRoute = (method: string, path: string) => method === 'POST' && path === '/api/situations'
const ACTION_RE = new RegExp(`^/api/situations/([^/]+)/(?:${SITUATION_ACTIONS.join('|')})$`)
export const isActionRoute = (method: string, path: string) => method === 'POST' && LENS_ID.test(ACTION_RE.exec(path)?.[1] ?? '')
export const isItemsRoute = (method: string, path: string) => method === 'POST' && LENS_ID.test(/^\/api\/situations\/([^/]+)\/items$/.exec(path)?.[1] ?? '')

export const SITUATION_READ_REASON = '상황은 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'
export const situationDenyReason = ({ secFetchSite }: Ask): string | null => (secFetchSite === 'same-origin' ? null : SITUATION_READ_REASON)

// 개발 사이트는 MADELEINE_SITUATIONS_DIR를 따로 줄 때만. null이면 목록은 비어 있다
export const mySituationsDir = (site: Pick<PartSite, 'id'>, raw: string | undefined, home?: string) => siteDir(site, raw, situationsDirOf, home)

const BODY_MAX = 16 * 1024
class BodyError extends Error {
  status: 400 | 413 | 415
  constructor(status: 400 | 413 | 415, message: string) {
    super(message)
    this.status = status
  }
}
async function bodyOf(c: Context): Promise<unknown> {
  if (!/^application\/json\s*(;|$)/i.test(c.req.header('content-type') ?? '')) throw new BodyError(415, 'application/json만 받는다')
  const raw = await readCapped(c.req.raw, BODY_MAX)
  if (raw === null) throw new BodyError(413, '본문이 너무 크다 (16KB까지)')
  try {
    return JSON.parse(raw)
  } catch {
    throw new BodyError(400, '본문이 JSON이 아니다')
  }
}
const FIELDS: Partial<Record<SituationAction, string[]>> = { rename: ['label', 'badge'], away: ['day'] }
function only(body: Record<string, unknown>, keys: readonly string[]) {
  if (Object.keys(body).some((k) => !keys.includes(k))) throw new EditError(400, `받는 칸은 ${keys.join(' · ')}뿐이다`)
}
// 앞뒤 빈칸을 떼고 NFC로
function textOf(body: Record<string, unknown>, key: 'label' | 'badge'): string {
  const v = body[key]
  const text = typeof v === 'string' ? v.trim().normalize('NFC') : v
  if (situationTextProblem(text, key)) throw new EditError(400, `${key === 'label' ? '이름을' : '배지를'} 쓸 수 없다: ${key === 'label' ? '한 글자에서 40자까지' : '보이는 글자 두 자까지'}, 보이지 않는 글자는 받지 않는다`)
  return text as string
}
function changeOf(action: SituationAction, body: Record<string, unknown>): Change {
  if (action === 'rename') return { action, label: textOf(body, 'label'), ...(body.badge !== undefined && { badge: body.badge === null ? null : textOf(body, 'badge') }) }
  if (action !== 'away') return { action }
  if (!isDay(body.day)) throw new EditError(400, 'day는 있는 날짜 YYYY-MM-DD여야 한다')
  return { action, day: body.day }
}
export const SITUATION_OFF_REASON = '이 사이트에는 상황의 자리가 없다 (MADELEINE_SITUATIONS_DIR)'
export const AWAY_REASON = '그사이 치워 둔 상황이다'
export const GONE_REASON = '없는 상황이다. 하나도 바꾸지 않았다'
class Refused extends Error {
  status: 404 | 409
  constructor(status: 404 | 409, message: string) {
    super(message)
    this.status = status
  }
}

// 저장할 때 담기 (4-2절): 공통 길(server.ts의 /data)이 묻는다. 지운 것은 없는 것이다. 못 읽은 까닭에는 경로가 실릴 수 있어 고정 글로
export const situationStatesOf = (dirOf: () => string | null): SituationStates => () => {
  try {
    const dir = dirOf()
    const all = dir === null ? [] : readSituations(dir).situations
    return new Map(all.filter((s) => s.deleted === undefined).map((s) => [s.id, s.away === undefined ? 'open' : 'away']))
  } catch {
    throw new EditError(500, '상황을 읽지 못했다. 저장하지 않았다')
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' }

// dirOf는 요청마다 부른다 — 켠 뒤에 만든 폴더 · 바꾼 링크도 사용자의 폴더와 견주게
export function mountSituations(road: Road, db: Db, dirOf: () => string | null, store: SituationStore) {
  const refuse = (c: Context, detail: string, status: 400 | 403 | 404 | 409 | 413 | 415 | 500, more: object = {}) => c.json({ detail, ...more }, status, NO_STORE)
  road.get('/situations', async (c) => {
    const asks = [...new URL(c.req.url).searchParams]
    const deleted = asks.length === 1 && asks[0].join('=') === 'deleted=1'
    if (asks.length && !deleted) return refuse(c, '물음은 deleted=1만 받는다', 400)
    try {
      const dir = dirOf()
      const { situations, problems } = dir === null ? { situations: [], problems: [] } : readSituations(dir)
      const shown = situations.filter((s) => (s.deleted !== undefined) === deleted)
      const held = shown.length ? await heldCounts(db) : new Map<string, Held>()
      return c.json({ situations: shown.map((s) => ({ id: s.id, label: s.label, badge: situationBadge(s), ...(s.away !== undefined && { away: s.away }), ...(s.deleted !== undefined && { deleted: s.deleted }), seen: s.seen, held: held.get(s.id) ?? { links: 0, keywords: 0 } })), problems }, 200, NO_STORE)
    } catch {
      return c.json({ detail: '상황을 읽지 못했다' }, 500, NO_STORE) // 오류 글에는 경로 · 질의가 실릴 수 있다
    }
  })

  // 만들고 치우기. 본문의 글은 까닭에 싣지 않는다
  const write = async (c: Context, status: 200 | 201, run: (body: Record<string, unknown>) => object) => {
    try {
      const body = await bodyOf(c)
      if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new EditError(400, '본문은 { … } 꼴이어야 한다')
      return c.json(run(body as Record<string, unknown>), status, NO_STORE)
    } catch (e) {
      if (e instanceof StoreError || e instanceof BodyError) return refuse(c, e.message, e.status)
      if (e instanceof EditError) return refuse(c, e.message, 400)
      return refuse(c, '저장하지 못했다', 500) // 오류 글에는 경로가 실릴 수 있다
    }
  }
  road.post('/situations', (c) =>
    write(c, 201, (body) => {
      only(body, ['label', 'badge', 'from'])
      if (!(PERSONA_IDS as readonly unknown[]).includes(body.from)) throw new EditError(400, 'from은 있는 페르소나여야 한다')
      return store.create({ label: textOf(body, 'label'), ...(body.badge !== undefined && { badge: textOf(body, 'badge') }), from: body.from as string })
    }),
  )
  for (const action of SITUATION_ACTIONS)
    road.post(`/situations/:id/${action}`, (c) =>
      write(c, 200, (body) => {
        only(body, ['seen', ...(FIELDS[action] ?? [])])
        if (typeof body.seen !== 'string') throw new EditError(400, 'seen이 없다')
        return store.change(c.req.param('id'), body.seen, changeOf(action, body))
      }),
    )

  road.post('/situations/:id/items', async (c) => {
    try {
      const dir = dirOf()
      if (dir === null) return refuse(c, SITUATION_OFF_REASON, 403)
      const items = parseItems(await bodyOf(c))
      const id = c.req.param('id')
      // 있고 지우지 않은 상황만. 담기는 쓰는 중인 것에만, 빼기는 치워 둔 것에서도
      const still = () => {
        const s = readSituations(dir).situations.find((x) => x.id === id)
        if (!s || s.deleted !== undefined) throw new Refused(404, GONE_REASON)
        if (s.away !== undefined && items.add.length) throw new Refused(409, AWAY_REASON)
      }
      still()
      return c.json(await changeItems(db, id, items, still), 200, NO_STORE)
    } catch (e) {
      if (e instanceof ItemsError) return refuse(c, e.message, 400, e.items.length ? { items: e.items } : {})
      if (e instanceof Refused || e instanceof BodyError) return refuse(c, e.message, e.status)
      if (isReadOnlyError(e)) return refuse(c, '이 사이트는 DB를 읽기만 한다', 403)
      return refuse(c, '담지 못했다. 하나도 바뀌지 않았다', 500) // 오류 글에는 경로 · 질의가 실릴 수 있다
    }
  })
}
