// GET /api/pages — 페이지 스키마와 페르소나 홈 (spec-parent-data.md 6절 · docs/plan/plan-persona-home.md 13-3절).
// 홈에는 저장소 밖의 내 카드 파일을 겹친다 (plan-persona-home-next.md 새 3). 이 길은 읽기만 한다 — 폴더도 파일도 만들지 않는다
import { borrowedPages, countRows, drawablePages, loadPages, NO_DRAWS, withGoes, withKeywords, withMyPictures, type Exec, type ReadKeywords, type ReadLinks, type SituationDraws } from '@madeleine/db'
import type { Road } from '@madeleine/gate'
import { myPersonaHome } from '../../../schemas/my-persona-home.ts'
import { isMyPersonaId } from '../../../schemas/my-persona-schema.ts'
import { looksLikeSituation } from '../../../schemas/situation-schema.ts'
import { situationHome } from '../../../schemas/situation-home.ts'
import { NO_IMAGES, type CardImages } from './home/card-images.ts'

export { myHomeDir } from './home/gate.ts'

// 페이지 스키마는 요청마다 파일에서 다시 읽는다: JSON을 고치면 서버를 다시 띄우지 않아도 화면이 따라온다
export function pagesNow() {
  const { pages, homes, errors } = loadPages()
  if (errors.length) console.warn(`페이지 스키마 문제 ${errors.length}개 (pnpm schema:check):\n  ${errors.join('\n  ')}`)
  return { pages, homes, errors }
}

// homes = 페르소나 홈 (home 뷰) — 표에 묶이지 않아 pages와 따로 (휴지통 · 쓰기는 pages만 본다)
// 물어본 페르소나의 파일만 읽는다. 이름은 저장소에 홈이 있는 것과 견주기만 하고 경로로 쓰지 않는다 (home-file.ts)
// 바로가기의 갈 곳은 그때마다 저장된 링크를 읽어 다시 판정하고 (readLinks), 키워드 하나를 가리키는 카드에는 그 키워드의 지금 이름을 붙인다 (readKeywords)
// borrowed = 이 페르소나가 홈 카드에만 빌려 쓰는 공통 화면 (schemas/home-reads.ts HOME_BORROWS). pages에 섞지 않는다 — 휴지통 · 화면 찾기가 제 것으로 알지 않게
// persona에 상황 id도 온다 (이슈 #196): 답의 꼴은 같고, 홈은 기본 홈에 그 상황의 카드 파일(<id>.json)을 겹친 것 하나다. 꼴만 보고 답하며, 이름을 싣지 않는다 (SI5).
// 사용자가 만든 페르소나의 id도 같다 (이슈 #21): 꼴만 보고 기본 홈에 카드 파일을 겹친다. 있는지 없는지에 따라 답이 달라지지 않고, persona를 안 적은 답에는 없다 (docs/security/security-persona-create.md PC12)
// 상황에는 drawable도 준다: 페르소나에서 끌어올 수 있는 화면의 선언(칸의 이름과 종류). 자료의 줄은 어디에도 없다 — 카드를 고른 뒤에 화면이 읽는다
// dirOf는 요청마다 부른다 — 켠 뒤에 만든 폴더 · 바꾼 링크도 사용자의 폴더와 견주게
export function mountPages(app: Road, dirOf: () => string | null, readLinks: ReadLinks = async () => [], readKeywords: ReadKeywords = async () => [], draws: SituationDraws = NO_DRAWS, images: Pick<CardImages, 'look'> = NO_IMAGES) {
  app.get('/pages', async (c) => {
    const persona = c.req.query('persona')
    const { pages, homes, errors } = pagesNow()
    const mine = <T extends { persona: string }>(list: T[]) => (persona ? list.filter((p) => p.persona === persona) : list)
    const situation = persona !== undefined && looksLikeSituation(persona)
    const dir = dirOf()
    const drawn = situation ? drawsOf(draws, persona) : undefined
    const shown = await Promise.all((situation ? [situationHome(persona)] : persona !== undefined && isMyPersonaId(persona) ? [myPersonaHome(persona)] : mine(homes)).map((h) => withMyPictures(h, pages, dir, images.look, drawn?.from)))
    const borrowed = persona ? borrowedPages(persona, pages) : []
    const homesNow = await Promise.all(shown.map(async (my) => withKeywords(await withGoes(drawn?.unread ? { ...my.home, unread: true as const } : my.home, readLinks, my.goPrints), readKeywords)))
    return c.json({ pages: mine(pages), homes: homesNow, ...(borrowed.length ? { borrowed } : {}), ...(situation ? { drawable: drawablePages(pages) } : {}), errors })
  })
}

// 상황 파일을 못 읽으면 아무도 끌어오지 않는 것으로 본다 — 페르소나의 카드만 까닭으로 선다.
// 틀려서 못 읽은 것이면 표시를 단다: 켜 둔 홈이 이 답으로 보던 카드를 걷지 않게 (HL8). 읽은 뒤에 묻는다 — 그사이 고쳐졌으면 알림이 한 번 더 온다
function drawsOf(draws: SituationDraws, id: string): { from: readonly string[]; unread: boolean } {
  try {
    const read = draws.read(id)
    return { from: read?.draws ?? [], unread: !read && !!draws.bad?.(id) }
  } catch {
    return { from: [], unread: true }
  }
}

// GET /api/data/<표>/count — 거름을 지난 줄의 수 (홈의 세기 카드). 거름은 줄 읽기(GET /api/data/<표>)와 같고, 닫힌 표는 같은 문(DATA_TABLES)에서 404
export function mountCount(app: Road, db: Exec) {
  app.get('/data/:table/count', async (c) => c.json(await countRows(db, c.req.param('table'), { filter: c.req.queries('filter'), today: c.req.query('today'), lens: c.req.query('lens') })))
}
