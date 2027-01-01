// 자유 페이지의 길 (이슈 #240, docs/security/security-free-pages.md FP1 ~ FP8 · FP12 ~ FP16). 읽는 길은 폴더도 파일도 만들지 않는다:
//   GET /api/free-pages — 치우지 않은 것과 못 읽은 파일의 까닭 · GET /api/free-pages?deleted=1 — 치운 것만
//   GET /api/free-pages/<id>?owner=<주소의 페르소나> — 그 페이지의 카드. 답의 꼴은 GET /api/pages의 홈과 같고 이름은 싣지 않는다 (이름은 목록의 답에만)
//   POST /api/free-pages/<id>/cards/<동작> — 카드의 읽기 · 저장 · 확인 · 되돌리기. 동작과 본문은 홈과 같고(home/route.ts), 쓰는 자리는 그 페이지의 폴더뿐이다
//   POST /api/free-pages { owner, label } → 201 · POST /api/free-pages/<id>/rename { seen, label } · /move { seen, before } · /delete { seen } · /restore { seen } → { id, seen, order, deleted? }. 파일에 쓰는 것은 free-page-store.ts
// 터미널에 아무것도 남기지 않는다
import { borrowedPages, EditError, HomeEditError, withGoes, withKeywords, type ReadKeywords, type ReadLinks } from '@madeleine/db'
import { BAD_FOLDER, freePageFolder, freePagePictures, freePagesDirOf, openFreePage, readFreePages } from '@madeleine/db/free-pages'
import type { Ask, PartSite, Road } from '@madeleine/gate'
import { freePageBoard } from '../../../schemas/free-page-schema.ts'
import { isFreePageId, isPersonaId } from '../../../schemas/my-persona-schema.ts'
import { FREE_PAGE_ACTIONS, FREE_PAGE_REASONS, type FreePageStore } from './free-page-store.ts'
import { strictDenyReason } from './gate/same-screen.ts'
import { NO_IMAGES, type CardImages } from './home/card-images.ts'
import { HOME_ACTIONS } from './home/gate.ts'
import { cardDesk, NoBoard } from './home/route.ts'
import { dirProblem, WRITE_REASONS, type Io } from './home/store.ts'
import { answerWrite, NO_STORE, only, seenOf, textOf } from './json-store-body.ts'
import { pagesNow } from './pages.ts'
import { siteDir } from './user-folder-guard.ts'

export const isFreePagesRoute = (method: string, path: string) => method === 'GET' && path === '/api/free-pages'
export const isFreePageRoute = (method: string, path: string) => method === 'GET' && /^\/api\/free-pages\/b-[a-z0-9]{8}$/.test(path)
export const isFreePageCreate = (method: string, path: string) => method === 'POST' && path === '/api/free-pages'
const ACTION_RE = new RegExp(`^/api/free-pages/b-[a-z0-9]{8}/(?:${FREE_PAGE_ACTIONS.join('|')})$`)
export const isFreePageAction = (method: string, path: string) => method === 'POST' && ACTION_RE.test(path)
const CARDS_RE = new RegExp(`^/api/free-pages/b-[a-z0-9]{8}/cards/(?:${HOME_ACTIONS.join('|')})$`)
export const isFreePageCards = (method: string, path: string) => method === 'POST' && CARDS_RE.test(path)

export const FREE_PAGE_READ_REASON = '페이지는 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'
export const freePageDenyReason = ({ secFetchSite }: Ask): string | null => (secFetchSite === 'same-origin' ? null : FREE_PAGE_READ_REASON)
// 쓰는 문 (FP14): 만든 페르소나의 것과 같다 — 이 화면에서 누른 것 + 쓸 수 있는 자리. DB에 쓰지 않으므로 DB 쓰기 스위치를 보지 않는다
export const freePageWriteDenyReason = (writable: boolean, { secFetchSite, origin }: Ask, origins: Set<string>): string | null =>
  strictDenyReason(secFetchSite, origin, origins) ?? (writable ? null : FREE_PAGE_REASONS.closed)
export const NO_FREE_PAGE = '없는 페이지다'

// 개발 사이트는 MADELEINE_FREE_PAGES_DIR를 따로 줄 때만. null이면 목록은 비어 있다. 다른 폴더의 변수에서 자리를 짐작하지 않는다
export const myFreePagesDir = (site: Pick<PartSite, 'id'>, raw: string | undefined, home?: string) => siteDir(site, raw, freePagesDirOf, home)

// dirOf는 요청마다 부른다 — 켠 뒤에 만든 폴더 · 바꾼 링크도 사용자의 폴더와 견주게. own = 사용자의 정해진 폴더 (권한을 좁혀도 되는 자리)
type Deps = { dirOf: () => string | null; own: boolean; store: FreePageStore; livePersona: (id: unknown) => boolean; readLinks: ReadLinks; readKeywords: ReadKeywords; images?: Pick<CardImages, 'look'>; io?: Io }
export function mountFreePages(road: Road, { dirOf, own, store, livePersona, readLinks, readKeywords, images = NO_IMAGES, io }: Deps) {
  road.get('/free-pages', (c) => {
    const asks = [...new URL(c.req.url).searchParams]
    const deleted = asks.length === 1 && asks[0].join('=') === 'deleted=1'
    if (asks.length && !deleted) return c.json({ detail: '물음은 deleted=1만 받는다' }, 400, NO_STORE)
    try {
      const dir = dirOf()
      const { pages, problems } = dir === null ? { pages: [], problems: [] } : readFreePages(dir)
      return c.json({ pages: pages.filter((p) => (p.deleted !== undefined) === deleted), problems }, 200, NO_STORE)
    } catch {
      return c.json({ detail: '페이지를 읽지 못했다' }, 500, NO_STORE) // 오류 글에는 경로가 실릴 수 있다
    }
  })

  // 요청의 글은 견주기만 한다: id는 꼴을 지난 것만 파일 이름이 되고, 카드의 자리는 읽은 정의에서 온다.
  // 카드 검사 · 빌리는 화면에 넘기는 것은 늘 주인의 id다. 없음 · 치움 · 틀림 · 다른 페르소나의 주소는 같은 답
  road.get('/free-pages/:id', async (c) => {
    try {
      const dir = dirOf()
      const def = openFreePage(dir, c.req.param('id'))
      if (dir === null || !def || c.req.query('owner') !== def.owner || !livePersona(def.owner)) return c.json({ detail: NO_FREE_PAGE }, 404, NO_STORE)
      const { pages } = pagesNow()
      const my = await freePagePictures(dir, def, pages, images.look)
      const home = await withKeywords(await withGoes(my.home, readLinks, my.goPrints), readKeywords)
      return c.json({ home, pages: pages.filter((p) => p.persona === def.owner), borrowed: borrowedPages(def.owner, pages) }, 200, NO_STORE)
    } catch {
      return c.json({ detail: '페이지를 읽지 못했다' }, 500, NO_STORE)
    }
  })

  // 카드의 저장. 판은 읽은 정의에서만 고른다: 요청의 id는 견주기만, 주인은 정의에서. 홈의 길(/api/home/<이름>)의 목록에는 더하지 않는다 (FP12)
  const cards = cardDesk({ readLinks, images, log: () => undefined, ...(io && { io }) })
  road.post('/free-pages/:id/cards/:action', (c) =>
    cards(c, () => {
      const open = () => {
        const dir = dirOf()
        const def = openFreePage(dir, c.req.param('id'))
        if (dir === null || !def || !livePersona(def.owner)) throw new NoBoard(NO_FREE_PAGE)
        const folder = freePageFolder(dir, def.id)
        if (folder.is === 'bad') throw new HomeEditError(409, BAD_FOLDER)
        const why = dirProblem(dir) // 윗폴더의 처지. 페이지 폴더의 처지는 홈과 같이 저장하는 쪽이 본다 (FP13)
        if (why) throw new HomeEditError(409, WRITE_REASONS[why])
        return { def, at: folder.at }
      }
      const { def, at } = open()
      return { place: { dir: at, own }, base: freePageBoard(def), pages: pagesNow().pages, still: () => void open() }
    }),
  )

  road.post('/free-pages', (c) =>
    answerWrite(c, 201, (body) => {
      only(body, ['owner', 'label'])
      if (!isPersonaId(body.owner) || !livePersona(body.owner)) throw new EditError(400, 'owner는 지금 있는 페르소나여야 한다')
      return store.create({ owner: body.owner, label: textOf(body, 'label') })
    }),
  )
  road.post('/free-pages/:id/rename', (c) =>
    answerWrite(c, 200, (body) => {
      only(body, ['seen', 'label'])
      return store.change(c.req.param('id'), seenOf(body), { action: 'rename', label: textOf(body, 'label') })
    }),
  )
  // 화면은 어느 것의 앞인지만 말한다. 차례의 수는 서버가 짓는다 (FP15)
  road.post('/free-pages/:id/move', (c) =>
    answerWrite(c, 200, (body) => {
      only(body, ['seen', 'before'])
      const { before } = body
      if (before !== null && !isFreePageId(before)) throw new EditError(400, 'before는 페이지의 id이거나 null(맨 끝)이다')
      return store.change(c.req.param('id'), seenOf(body), { action: 'move', before })
    }),
  )
  for (const action of ['delete', 'restore'] as const)
    road.post(`/free-pages/:id/${action}`, (c) =>
      answerWrite(c, 200, (body) => {
        only(body, ['seen'])
        return store.change(c.req.param('id'), seenOf(body), { action })
      }),
    )
}
