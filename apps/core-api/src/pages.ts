// GET /api/pages — 페이지 스키마와 페르소나 홈 (spec-parent-data.md 6절 · docs/plan/plan-persona-home.md 13-3절).
// 홈에는 저장소 밖의 내 카드 파일을 겹친다 (plan-persona-home-next.md 새 3). 이 길은 읽기만 한다 — 폴더도 파일도 만들지 않는다
import { borrowedPages, countRows, loadPages, withGoes, withKeywords, withMyCards, type Exec, type ReadKeywords, type ReadLinks } from '@madeleine/db'
import type { Road } from '@madeleine/gate'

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
// dirOf는 요청마다 부른다 — 켠 뒤에 만든 폴더 · 바꾼 링크도 사용자의 폴더와 견주게
export function mountPages(app: Road, dirOf: () => string | null, readLinks: ReadLinks = async () => [], readKeywords: ReadKeywords = async () => []) {
  app.get('/pages', async (c) => {
    const persona = c.req.query('persona')
    const { pages, homes, errors } = pagesNow()
    const mine = <T extends { persona: string }>(list: T[]) => (persona ? list.filter((p) => p.persona === persona) : list)
    const dir = dirOf()
    const shown = mine(homes).map((h) => withMyCards(h, pages, dir))
    const borrowed = persona ? borrowedPages(persona, pages) : []
    const homesNow = await Promise.all(shown.map(async (my) => withKeywords(await withGoes(my.home, readLinks, my.goPrints), readKeywords)))
    return c.json({ pages: mine(pages), homes: homesNow, ...(borrowed.length ? { borrowed } : {}), errors })
  })
}

// GET /api/data/<표>/count — 거름을 지난 줄의 수 (홈의 세기 카드). 거름은 줄 읽기(GET /api/data/<표>)와 같고, 닫힌 표는 같은 문(DATA_TABLES)에서 404
export function mountCount(app: Road, db: Exec) {
  app.get('/data/:table/count', async (c) => c.json(await countRows(db, c.req.param('table'), { filter: c.req.queries('filter'), today: c.req.query('today'), lens: c.req.query('lens') })))
}
