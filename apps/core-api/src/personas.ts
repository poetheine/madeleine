// 사용자가 만든 페르소나의 길 (이슈 #21 걸음 1 · 4, docs/security/security-persona-create.md PC1 · PC2 · PC5 · PC20 ~ PC23):
//   GET /api/personas — 지우지 않은 것과 못 읽은 파일의 까닭 · GET /api/personas?deleted=1 — 지운 것만
//   POST /api/personas { label, color? } → 201 · POST /api/personas/<id>/edit { seen, label, badge?, color? } · /delete { seen } · /restore { seen } → { id, seen, deleted? }. 파일에 쓰는 것은 persona-store.ts
// 읽는 길은 폴더도 파일도 만들지 않는다. DB는 지울 때 켬을 읽는 것뿐이고 쓰지 않는다. 메모는 세지도 읽지도 않는다. 터미널에 아무것도 남기지 않는다. 만든 이름은 읽는 길의 답에만 있다. 켬 · 순서 · 기본은 GET /api/portal/personas
import { EditError, listPersonaPrefs, MY_PERSONA_COLORS, personasDirOf, personaTurn, readPersonas, situationBadge, type Db, type MyPersonaColor } from '@madeleine/db'
import type { Ask, PartSite, Road } from '@madeleine/gate'
import { strictDenyReason } from './gate/same-screen.ts'
import { answerWrite, badgeOf, NO_STORE, only, seenOf, textOf, type Body } from './json-store-body.ts'
import { PERSONA_ACTIONS, PERSONA_REASONS, type PersonaStore } from './persona-store.ts'
import { siteDir } from './user-folder-guard.ts'

export const isPersonasRoute = (method: string, path: string) => method === 'GET' && path === '/api/personas'
export const isPersonaCreate = (method: string, path: string) => method === 'POST' && path === '/api/personas'
const ACTION_RE = new RegExp(`^/api/personas/p-[a-z0-9]{8}/(?:${PERSONA_ACTIONS.join('|')})$`)
export const isPersonaAction = (method: string, path: string) => method === 'POST' && ACTION_RE.test(path)

export const PERSONA_READ_REASON = '만든 페르소나는 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'
export const personaDenyReason = ({ secFetchSite }: Ask): string | null => (secFetchSite === 'same-origin' ? null : PERSONA_READ_REASON)
// 쓰는 문 (PC21): 홈 카드의 것과 같다 — 이 화면에서 누른 것 + 쓸 수 있는 자리. DB에 쓰지 않으므로 DB 쓰기 스위치를 보지 않는다
export const personaWriteDenyReason = (writable: boolean, { secFetchSite, origin }: Ask, origins: Set<string>): string | null =>
  strictDenyReason(secFetchSite, origin, origins) ?? (writable ? null : PERSONA_REASONS.closed)

// 개발 사이트는 MADELEINE_PERSONAS_DIR를 따로 줄 때만. null이면 목록은 비어 있다. 홈 폴더의 변수에서 자리를 짐작하지 않는다
export const myPersonasDir = (site: Pick<PartSite, 'id'>, raw: string | undefined, home?: string) => siteDir(site, raw, personasDirOf, home)

function colorOf(body: Body): { color?: MyPersonaColor } {
  if (body.color === undefined) return {}
  if (!(MY_PERSONA_COLORS as readonly unknown[]).includes(body.color)) throw new EditError(400, `color는 정해진 이름이어야 한다: ${MY_PERSONA_COLORS.join(' · ')}`)
  return { color: body.color as MyPersonaColor }
}

// dirOf는 요청마다 부른다 — 켠 뒤에 만든 폴더 · 바꾼 링크도 사용자의 폴더와 견주게
export function mountPersonas(road: Road, db: Db, dirOf: () => string | null, store: PersonaStore) {
  road.get('/personas', (c) => {
    const asks = [...new URL(c.req.url).searchParams]
    const deleted = asks.length === 1 && asks[0].join('=') === 'deleted=1'
    if (asks.length && !deleted) return c.json({ detail: '물음은 deleted=1만 받는다' }, 400, NO_STORE)
    try {
      const dir = dirOf()
      const { personas, problems } = dir === null ? { personas: [], problems: [] } : readPersonas(dir)
      const shown = personas.filter((p) => (p.deleted !== undefined) === deleted)
      return c.json({ personas: shown.map((p) => ({ ...p, badge: situationBadge(p) })), problems }, 200, NO_STORE)
    } catch {
      return c.json({ detail: '페르소나를 읽지 못했다' }, 500, NO_STORE) // 오류 글에는 경로가 실릴 수 있다
    }
  })

  road.post('/personas', (c) =>
    answerWrite(c, 201, (body) => {
      only(body, ['label', 'color'])
      return store.create({ label: textOf(body, 'label'), ...colorOf(body) })
    }),
  )
  road.post('/personas/:id/edit', (c) =>
    answerWrite(c, 200, (body) => {
      only(body, ['seen', 'label', 'badge', 'color'])
      return store.change(c.req.param('id'), seenOf(body), { action: 'edit', label: textOf(body, 'label'), ...badgeOf(body), ...colorOf(body) })
    }),
  )
  // 꺼 둔 것만 지운다 (PC22). 줄이 없는 것은 켠 것이다. 켬을 읽지 못하면 지우지 않는다
  road.post('/personas/:id/delete', (c) =>
    answerWrite(c, 200, async (body) => {
      only(body, ['seen'])
      const [id, seen] = [c.req.param('id'), seenOf(body)]
      return personaTurn(async () => {
        const off = (await listPersonaPrefs(db)).some((p) => p.id === id && !p.enabled)
        return store.change(id, seen, { action: 'delete', off })
      })
    }),
  )
  road.post('/personas/:id/restore', (c) =>
    answerWrite(c, 200, (body) => {
      only(body, ['seen'])
      return store.change(c.req.param('id'), seenOf(body), { action: 'restore' })
    }),
  )
}
