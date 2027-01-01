// Madeleine API 서버: 127.0.0.1에만, 쓰는 사이트 43713 · 개발 사이트 43723 (docs/spec/spec-two-sites.md · spec-neurolens-db.md · spec-gliam-forms.md)
// 같은 사이트의 화면 서버(쓰는 사이트는 vite preview · 개발 사이트는 개발 서버)가 /api를 여기로 넘긴다. DB 접속은 저장소 맨 위 .env.local의 PG* (neurolens 계정)
// 여기 있는 것은 셋: 문지기(모든 요청의 검사와 차례) · 늘 싣는 공통 길 · 기능 묶음 싣기(목록은 parts.ts, 길마다의 문은 parts/<이름>.ts · 앱 꾸러미의 api/part.ts의 선언)
import './gate/first-port.ts' // 맨 먼저 — 번호가 여기서 정해진다
import type { Server } from 'node:http'
import { join } from 'node:path'
import { serve, type HttpBindings } from '@hono/node-server'
import {
  appOfTable,
  attachLink,
  changeLinkRole,
  CONFIRMED_DIR,
  createRow,
  DbStop,
  detachLink,
  EditError,
  hasStarted,
  isAppPersona,
  isMissingRelation,
  labelTrashPage,
  labelUsage,
  listCues,
  listPersonaPrefs,
  listRows,
  listTrash,
  openDb,
  orderLabels,
  readKeywordsOf,
  readLinksOf,
  recipeNutrition,
  restoreRow,
  savePersonaPrefs,
  singleRow,
  NO_DRAWS,
  type SituationDraws,
  type SituationStates,
  sumOf,
  tilde,
  trashRow,
  updateRow,
} from '@madeleine/db'
import { readEnv } from '@madeleine/db/env'
import { jsonBody, READ, WRITE, type OpenPart, type Part, type PartSite, type Road, type WriteDoor } from '@madeleine/gate'
import { Hono } from 'hono'
import { BEHIND_HEADER, behindNow } from './api-behind.ts'
import { withMoreTrash } from './common/trash.ts'
import { mountCapture } from './capture.ts'
import { mountCues } from './cues.ts'
import { closeOnSignal } from './db-close.ts'
import { COMMON_ENV, envNoticeOf } from './env-check.ts'
import { answerError } from './error-detail.ts'
import { assembler, BASE, loadParts } from './gate/assemble.ts'
import { doorDenyReason } from './gate/door.ts'
import { AGENT_BROWSER_REASON, KEY_HEADER, KEYLESS, LEFT_HEADER, TICKET_PATHS } from './gate/key.ts'
import { KEY_GATE, LOGIN, WANTS } from './gate/key-site.ts'
import { DB_READ_ONLY, hostDenyReason, ORIGINS, readOnlyDenyReason, SITE, writeDenyReason } from './gate/origin.ts'
import { strictDenyReason } from './gate/same-screen.ts'
import { imageDoor, mountCardImages, myCardImagesDir, siteCardImages } from './home/card-images.ts'
import { homeDenyReason, homeWritePlace, isHomeWrite, myHomeDir } from './home/gate.ts'
import { keyPart, noKeyBody } from './gate/key-routes.ts'
import { homeLive, streamDoor } from './home/live.ts'
import { mountHome } from './home/route.ts'
import { lastWords } from './last-words.ts'
import { mountCount, mountPages, pagesNow } from './pages.ts'
import { PART_FILES, PARTS } from './parts.ts'
import { PRODUCT_NAME } from '../../../schemas/product.ts'

// pnpm start가 띄웠나 (start/run.ts): 시작 줄 대신 다 켜졌다는 말을 보내고, 부모와 끊기면 스스로 닫는다 — 부모가 강제로 죽어도 번호와 자물쇠를 쥔 채 남지 않게.
// Windows에서는 신호가 곧 강제 종료라 멈추라는 말도 이 길로 온다 (docs/security/security-public-start.md ST8)
const BY_START = process.argv.includes('--by-start')
if (BY_START) {
  const leave = () => void (process.emit('SIGTERM', 'SIGTERM') || process.exit(0)) // DB를 연 뒤면 db-close.ts가 받는다
  for (const s of [process.stdout, process.stderr]) s.on('error', () => undefined) // 받아 줄 부모가 없어도 닫는 일은 마친다
  if (!process.connected) leave()
  process.on('disconnect', leave)
}

const PORT = SITE.api
// 쓰는 사이트는 저절로 다시 켜지지 않는다 (셸 터미널과 하던 요청이 끊긴다) — node --watch로는 뜨지 않게
if (SITE.id === 'author' && process.env.WATCH_REPORT_DEPENDENCIES) throw new Error('쓰는 사이트의 API는 감시로 띄우지 않는다 → pnpm site:api')
const { parts, missing } = await loadParts(PARTS, new URL('./parts/', import.meta.url), PART_FILES)
// 새 이름과 옛 이름의 환경 변수가 부딪히면 DB에 붙기 전에 멈춘다. 옛 이름으로 읽었으면 이름만 한 줄 (이슈 #45)
const envNotice = envNoticeOf(SITE, process.env, parts.values())
if (envNotice) console.log(envNotice)
// 개발 사이트는 읽기 전용 접속 (MADELEINE_DB_WRITE=on일 때만 쓰기). 쓰기 요청은 아래에서 먼저 403, 놓친 것은 DB가 거절
// 어느 DB인지는 여기서 한 번 정한다 (packages/db open.ts). 내장 DB의 까닭은 글 한 줄로 끝내고, PostgreSQL의 오류는 그대로 던진다
const { db, close, embedded } = await openDb(SITE.id, { readOnly: DB_READ_ONLY, ...(BY_START && { say: (line: string) => console.log(`  ${line}`) }) }).catch((e: unknown) => {
  if (!(e instanceof DbStop)) throw e
  console.error(e.message)
  process.exit(1)
})
const app = new Hono().basePath(BASE)
const assembly = assembler(app)

// ── 문지기 ── 차례: Host → 열쇠 → Origin → 그 길의 문(걸린 길이 없으면 읽기 전용 검사) → 방법 → 길. 묶음은 이 차례를 만지지 못한다
// 열쇠 (docs/security/security-local-key.md KEY2): 길 찾기보다 앞이라 없는 길도 열쇠가 없으면 401. 열쇠 없이 받는 길은 KEYLESS의 둘 (seal이 본다)
// 모든 요청(GET · HEAD · OPTIONS 포함)은 Host를 먼저 본다 — DNS 되묶기로 남의 페이지가 읽기 응답을 가져가지 않게 (spec-conversation-viewers.md 7-2)
// 상태를 바꾸는 요청(POST · PATCH · PUT · DELETE)은 Origin도 본다 — 터미널과 같은 목록(origin.ts)
// 다른 사이트가 Content-Type: text/plain으로 보내는 "단순 요청" POST는 미리 묻는 절차 없이 도착하므로, 여기서 막아야 한다
// (docs/plan/plan-login.md 16-1 정한 것 9-(가). 한 번 쓰는 표(CSRF 토큰)는 아직 열린 정할 것 9-(나))
// CORS 응답 머리는 두지 않는다 — 미리 묻기(OPTIONS)는 Host가 맞아도 아래 방법 검사에서 405 (전과 같음)
app.use('*', async (c, next) => {
  const { method, path } = c.req
  const [host, origin, secFetchSite] = ['host', 'origin', 'sec-fetch-site'].map((h) => c.req.header(h))
  const wrongHost = hostDenyReason(host)
  if (wrongHost) return c.json({ detail: wrongHost }, 403)
  if (!(KEYLESS as readonly string[]).includes(`${method} ${path}`)) {
    const ask = { method, path, cookie: c.req.header('cookie'), header: c.req.header(KEY_HEADER), auth: c.req.header('authorization'), ticket: c.req.query('t') }
    const who = KEY_GATE.check(ask)
    // 늘 같은 한 줄 · 저장하지 않음 · CORS 머리 없음 (KEY11). 비밀번호를 정했으면 한 칸 더 (security-login.md LG7)
    if (!who) return c.body(JSON.stringify(noKeyBody(LOGIN)), 401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    if (who.who === 'agent' && (origin !== undefined || secFetchSite !== undefined)) return c.json({ detail: AGENT_BROWSER_REASON }, 403)
    if (who.who === 'seat' && who.refresh) c.header('Set-Cookie', who.refresh)
    if (who.who === 'seat' && who.left !== undefined) c.header(LEFT_HEADER, String(Math.max(0, Math.floor(who.left / 1000))))
    // 열어 두는 소식 셋: 그 자리가 끝나면 연결도 끝낸다 (LG12). 웹 터미널은 문지기를 지나지 않아 terminal.ts가 한다
    const outgoing = (c.env as Partial<HttpBindings> | undefined)?.outgoing
    const seat = !outgoing || !(TICKET_PATHS as readonly string[]).includes(path) ? null : who.who === 'ticket' ? who.seat : who.who === 'seat' ? KEY_GATE.seatIn(ask) : null
    if (outgoing && seat !== null) outgoing.once('close', KEY_GATE.hold(seat, () => outgoing.end()))
    if (behind) c.header(BEHIND_HEADER, behind()) // 화면보다 뒤처졌나 (api-behind.ts). 열쇠가 맞는 답에만
  }
  const door = assembly.doorOf(c)
  const denied = writeDenyReason(method, host, origin) ?? (door ? doorDenyReason(door, { method, secFetchSite, origin }) : readOnlyDenyReason(method))
  if (denied) return c.json({ detail: denied }, 403)
  // 걸린 길이 없으면 GET · PATCH와 /data의 POST는 404, 나머지는 405. 진짜 지우기(DELETE)는 아직 없다 — 휴지통(deleted_at)으로
  if (!door && !(method === 'GET' || method === 'PATCH' || (method === 'POST' && path.startsWith('/api/data/')))) return c.json({ detail: 'GET · PATCH (그리고 /data의 POST · /portal/personas의 PUT)만 받는다' }, 405)
  if (assembly.noStore(path)) c.header('Cache-Control', 'no-store')
  if (!door) return c.notFound()
  await next()
  if (c.res.ok) live.wrote(assembly.routeOf(c), path) // 켜 둔 홈에 (home/live.ts). 읽는 길은 목록에 없어 아무 일도 없다
})

// ── 늘 싣는 공통 길 ── 묶음이 아니지만 같은 선언의 규칙을 지킨다: 문을 적지 않은 길이 있으면 뜨지 않는다
// 내 카드 폴더 (plan-persona-home-next.md 새 3): 쓰는 사이트는 ~/.gliam/home, 개발 사이트는 MADELEINE_HOME_DIR를 따로 줄 때만 (pages.ts)
const myHome = () => myHomeDir(SITE, readEnv(process.env, 'HOME_DIR'))
const homePlace = () => homeWritePlace(SITE, readEnv(process.env, 'HOME_DIR')) // 저장하는 자리는 더 좁다 (home/gate.ts)
myHome() // 잘못 적은 값(상대 경로)이면 뜨지 않게
myCardImagesDir(SITE, readEnv(process.env, 'CARD_IMAGES_DIR'))
const cardPictures = siteCardImages(SITE)
// 홈 카드 저장(#57 조각 3, POST /api/home/<페르소나>/<동작> — home/gate.ts isHomeWrite의 정확한 길 모양만)은 DB에 쓰지 않는다 → DB 읽기 전용 막이 대신
// 엄한 판정 + 저장하는 자리(개발 사이트는 MADELEINE_HOME_DIR를 따로 줄 때만, MADELEINE_DB_WRITE로 열리지 않음 — security-home-cards.md HC1 ~ HC3). 길 안에서 한 번 더
const homeWrite: WriteDoor = { kind: 'pressed', shape: isHomeWrite, deny: ({ secFetchSite, origin }) => homeDenyReason(homePlace(), secFetchSite, origin, ORIGINS), team: 'HOME_DIR' }

const opened = new Map<string, OpenPart>() // 실은 묶음
// 지금 있는 상황 (상황의 묶음이 준다). 그 묶음이 없는 판에서는 담을 곳이 없다
const situationsNow: SituationStates = () => [...opened.values()].find((p) => p.situations)?.situations?.() ?? new Map()
// 지금 있는 만든 페르소나의 id (페르소나의 묶음이 준다). 그 묶음이 없는 판에는 앱에 든 것뿐이다
const personasNow = (): readonly string[] => [...opened.values()].find((p) => p.personas)?.personas?.() ?? []
const drawsNow = () => [...opened.values()].find((p) => p.draws)?.draws ?? NO_DRAWS
const situationDraws: SituationDraws = { read: (id) => drawsNow().read(id), bad: (id) => drawsNow().bad?.(id) ?? false, add: (...o) => drawsNow().add(...o) }
// 켜 둔 홈에 알릴 파일이 든 폴더 셋: 내 카드 · 그 확인 사본 · 상황
const live = homeLive(() => {
  const home = myHome()
  return [home, home && join(home, CONFIRMED_DIR), ...[...opened.values()].map((p) => p.homeFolder?.() ?? null)]
}, undefined, async (start) => (await Promise.all([...opened.values()].map((p) => p.sessionsChanged?.(start) ?? false))).includes(true), () => [...opened.values()].map((p) => p.homeFile?.() ?? null), () => [...opened.values()].map((p) => p.homePages?.() ?? null))
// 묶음에 내려 주는 이 사이트의 이름. 사이트의 판정은 여기(origin.ts의 SITE) 한 곳 — 묶음은 이 값으로 제 스위치를 정한다 (작가 API의 세트 쓰기)
const PART_SITE: PartSite = Object.freeze({
  id: SITE.id,
  livePersona: (id) => isAppPersona(id) || (personasNow() as readonly unknown[]).includes(id),
  pressed: ({ method, secFetchSite, origin }) => strictDenyReason(secFetchSite, origin, ORIGINS) ?? readOnlyDenyReason(method),
})

const COMMON: Part = {
  prefixes: ['/pages', '/home', '/card-images', '/data', '/cues', '/portal', '/nutrition', '/trash'],
  env: COMMON_ENV,
  open: () => ({
    routes: {
      'GET /pages': READ,
      'GET /home/stream': streamDoor,
      'POST /home/:persona/:action': homeWrite,
      'GET /card-images': imageDoor,
      'GET /card-images/:print': imageDoor,
      'GET /data/:table/single': READ,
      'GET /data/portal.labels/usage': READ,
      'POST /data/portal.labels/order': WRITE,
      'POST /data/portal.links/capture': WRITE,
      'POST /data/portal.links/capture/look': WRITE,
      'POST /data/portal.links/capture/undo': WRITE,
      'GET /data/:table/count': READ,
      'GET /data/:table': READ,
      'GET /cues': READ,
      'GET /portal/personas': READ,
      'GET /portal/started': READ,
      'PUT /portal/personas': WRITE,
      'GET /nutrition': READ,
      'GET /trash': READ,
      'POST /data/:table/:id/trash': WRITE,
      'POST /data/:table/:id/restore': WRITE,
      'POST /data/:table/:id/links': WRITE,
      'PATCH /data/:table/:id/links/:klId': WRITE,
      'POST /data/:table/:id/links/:klId/detach': WRITE,
      'POST /data/:table': WRITE,
      'PATCH /data/:table/:id': WRITE,
    },
    mount: mountCommon,
  }),
}

function mountCommon(road: Road) {
  // ── 페이지 스키마 · 데이터 (부모 페르소나부터, spec-parent-data.md 6절) ──
  // GET /pages와 페이지 스키마 읽기는 pages.ts
  mountPages(road, myHome, readLinksOf(db), readKeywordsOf(db), situationDraws, cardPictures)
  mountHome(road, { placeOf: homePlace, origins: ORIGINS, readLinks: readLinksOf(db), personas: personasNow, situations: situationsNow, draws: situationDraws, images: cardPictures })
  mountCardImages(road, cardPictures)
  live.mount(road)

  road.get('/data/:table/single', async (c) => c.json(await singleRow(db, c.req.param('table'))))

  // 레이블 (docs/plan/plan-labels.md 6절, 이슈 #89): 붙은 수 · 차례. 나머지(목록 · 만들기 · 고치기 · 휴지통)는 데이터 길 그대로
  // usage: 표 · 칸이 아직 없으면 (마이그레이션 전) 빈 것 — 설정 화면이 "0"으로 보인다
  road.get('/data/portal.labels/usage', async (c) => {
    try {
      return c.json(await labelUsage(db))
    } catch (e) {
      if (isMissingRelation(e)) return c.json({})
      throw e
    }
  })
  road.post('/data/portal.labels/order', async (c) => {
    try {
      return c.json(await orderLabels(db, await jsonBody(c)))
    } catch (e) {
      if (isMissingRelation(e)) return c.json({ detail: '레이블 표가 아직 없다 (마이그레이션 전)' }, 503)
      throw e
    }
  })

  // 친 주소를 링크로 (capture.ts): 미리 보기 · 저장 · 되돌리기
  mountCapture(road, db, situationsNow)

  mountCount(road, db)

  // filter=필드:거름 (여럿이면 모두 맞는 줄만 — 홈 섹션의 선언, plan-persona-home.md 단위 2) · today = today · week의 기준 날 (화면이 이 PC의 지역 날짜로)
  road.get('/data/:table', async (c) => {
    const q = c.req.query()
    const rows = await listRows(db, c.req.param('table'), {
      filter: c.req.queries('filter'),
      today: q.today,
      lens: q.lens, // 홈 카드: 이 페르소나에 보이는 것만 (아는 페르소나만 — row-filter.ts lensWhere)
      field: q.field,
      from: q.from,
      to: q.to,
      order: q.order ? q.order.split(',') : undefined,
    })
    return c.json(rows)
  })

  // Cue로 읽기 (#116 덩이 3): GET /api/cues — 위의 문 뒤의 보통 GET (cues.ts 머리, security-cue-store.md C7 ~ C10)
  mountCues(road, (q) => listCues(db, q))

  // ── 내 페르소나 고름 (docs/spec/spec-persona-admin.md): 배지 메뉴에 보일 것 · 순서. 정의는 화면 쪽(코드 · schemas/personas) ──
  road.get('/portal/personas', async (c) => c.json(await listPersonaPrefs(db)))
  road.put('/portal/personas', async (c) => c.json(await savePersonaPrefs(db, await jsonBody(c), personasNow)))

  // 첫 화면의 안내를 띄울지 (화면이 이 브라우저의 메모까지 함께 본다)
  road.get('/portal/started', async (c) => {
    const site = c.req.header('sec-fetch-site')
    const asked = await Promise.all([hasStarted(db), ...[...opened.values()].map((p) => p.started?.(site) ?? false)])
    return c.json({ started: asked.includes(true) })
  })

  // ── 영양 (docs/spec/spec-recipes.md 3절): 늘 재료에서 계산. ?recipes=1,2 → 레시피별 1인분 · 합 · 계산된 재료 수 ──
  road.get('/nutrition', async (c) => {
    const ids = (c.req.query('recipes') ?? '')
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0)
    const recipes = await recipeNutrition(db, [...new Set(ids)])
    return c.json({ recipes, sum: sumOf(recipes), note: '추정 · 재료의 그램과 식품 영양 성분으로 계산 (원천: 식약처 식품영양성분 DB 또는 손으로 적은 식품)' })
  })

  // ── 휴지통 (앱마다 — docs/plan/plan-route-rule.md 5-6절). 지운 줄은 각 표에 그대로 있고 deleted_at만 적힌다 ──
  // 줄마다 app = 그 줄이 보이는 앱 (표 → 앱은 packages/db tables/index.ts TABLE_APPS, '*' = 공통 표 — 모든 앱). 거르기는 화면이 지금 주소의 앱으로
  // 줄마다 그 표를 그리는 페이지 스키마(제목 · 칸)를 붙여 보낸다: 휴지통 화면은 표 이름을 몰라도 줄을 보여 줄 수 있다
  // 레이블(portal.labels)은 페이지 스키마가 없어 코드로 짠 모양(labelTrashPage)을 붙이고, 어느 페르소나에서나 보이게 (docs/plan/plan-labels.md 6절 5)
  // 묶음이 보태는 줄(받은 것)은 그 묶음이 따로 읽고, 누구에게 줄지도 그 묶음이 본다 (@madeleine/gate OpenPart.trash)
  road.get('/trash', async (c) => {
    const { pages } = pagesNow()
    const items = await listTrash(db)
    const everyone = [...new Set(pages.map((p) => p.persona))]
    const listed = items.map(({ table, row }) => {
      const app = appOfTable(table) ?? '*'
      if (table === 'portal.labels') return { table, row, page: labelTrashPage(row), personas: everyone, app }
      const page = pages.find((p) => p.source.table === table && p.view !== 'form')
      return { table, row, page: page ?? null, personas: [...new Set(pages.filter((p) => p.source.table === table).map((p) => p.persona))], app }
    })
    const more = (await Promise.all([...opened.values()].map((p) => p.trash?.(c.req.header('sec-fetch-site'), everyone) ?? []))).flat()
    if (more.length) c.header('Cache-Control', 'no-store') // 그 묶음의 길처럼 브라우저 디스크에 남기지 않는다
    return c.json(withMoreTrash(listed, more))
  })

  const idOf = (raw: string) => {
    const id = Number(raw)
    if (!Number.isInteger(id)) throw new EditError(400, 'id는 정수')
    return id
  }
  road.post('/data/:table/:id/trash', async (c) => c.json(await trashRow(db, c.req.param('table'), idOf(c.req.param('id')))))
  // ?app= — 휴지통 화면이 지금 주소의 앱을 붙인다. 그 앱의 휴지통에 없는 표의 줄이면 403 (data.ts setDeleted)
  road.post('/data/:table/:id/restore', async (c) => c.json(await restoreRow(db, c.req.param('table'), idOf(c.req.param('id')), c.req.query('app'))))

  // 키워드에 링크 붙이기 (docs/plan/plan-ceo-keyword-board.md 덩이 3): 같은 주소는 links 한 줄 · http(s)만 · 바깥에 요청하지 않는다
  road.post('/data/:table/:id/links', async (c) => {
    if (c.req.param('table') !== 'portal.keywords') throw new EditError(404, '링크는 portal.keywords 줄에만 붙인다')
    return c.json(await attachLink(db, idOf(c.req.param('id')), await jsonBody(c)))
  })

  // 붙은 링크의 역할 바꾸기 · 떼기 (plan-ceo-keyword-board.md 20-4): 잇는 줄(portal.keyword_links)만 — 링크 줄은 남는다.
  // 대표 홈페이지면 그 아래 내비게이션도 함께 (한 트랜잭션). 떼기는 진짜 지우기지만 DELETE를 열지 않고 휴지통 길처럼 POST …/detach
  const keywordTable = (table: string) => {
    if (table !== 'portal.keywords') throw new EditError(404, '링크는 portal.keywords 줄에만 붙는다')
  }
  road.patch('/data/:table/:id/links/:klId', async (c) => {
    keywordTable(c.req.param('table'))
    return c.json(await changeLinkRole(db, idOf(c.req.param('id')), idOf(c.req.param('klId')), await jsonBody(c)))
  })
  road.post('/data/:table/:id/links/:klId/detach', async (c) => {
    keywordTable(c.req.param('table'))
    return c.json(await detachLink(db, idOf(c.req.param('id')), idOf(c.req.param('klId'))))
  })

  road.post('/data/:table', async (c) => c.json(await createRow(db, pagesNow().pages, c.req.param('table'), await jsonBody(c), situationsNow)))

  road.patch('/data/:table/:id', async (c) => {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id)) throw new EditError(400, 'id는 정수')
    return c.json(await updateRow(db, pagesNow().pages, c.req.param('table'), id, await jsonBody(c)))
  })
}

// ── 싣기 ── 문이 없는 길 · 앞머리 밖의 길 · 겹치는 앞머리 · 걸리지 않은 길이 있으면 여기서 멈춘다 (gate/assemble.ts)
assembly.mount('공통', COMMON, COMMON.open(db, PART_SITE))
const KEY_PART = keyPart(KEY_GATE, LOGIN, ORIGINS, { teamOpen: Boolean(readEnv(process.env, 'KEYS_DIR')) })
assembly.mount('열쇠', KEY_PART, KEY_PART.open(db, PART_SITE))
for (const [name, part] of parts) {
  const own = part.open(db, PART_SITE)
  assembly.mount(name, part, own)
  opened.set(name, own)
}

app.notFound((c) => c.json({ detail: `없는 주소: ${c.req.path}` }, 404))
app.onError(answerError)
assembly.seal(KEYLESS)
const behind = SITE.id === 'author' ? behindNow(BY_START ? 'start' : 'site') : null // 개발 사이트의 API는 파일이 바뀌면 스스로 다시 켜진다

// 열쇠 파일을 맞추고 한 번 주소 하나를 만든다 (KEY10). 비밀번호를 정했으면 만들지 않는다 — 저절로 켜지게 한 사람의 기록 파일에 주소가 남지 않는다 (security-login.md LG17). 값은 pnpm start에 IPC로만 넘기고, 이 저장소에서는 이 터미널에 한 줄만
// 폴더 · 파일을 만들지 못하면(권한 등) 포트를 열기 전에 DB를 닫고 까닭 한 줄로 끝난다. 고리 · 폴더 아님은 key-site.ts가 DB를 열기 전에 이미 멈췄다
const openKey = await (async () => {
  try {
    return KEY_GATE.boot(WANTS, !LOGIN.isSet())
  } catch (e) {
    console.error(e instanceof DbStop ? e.message : `열쇠 파일을 맞추지 못했다: ${(e as NodeJS.ErrnoException).code ?? (e as Error).message}`)
    await close().catch(() => undefined)
    process.exit(1)
  }
})()
const OPEN_LINE = openKey ? `새 브라우저  http://127.0.0.1:${SITE.web}/#k=${openKey}  (10분 안 · 한 번)` : `새 브라우저  http://127.0.0.1:${SITE.web} 에서 비밀번호로 로그인 (잊었으면 pnpm ${SITE.id === 'author' ? 'site' : 'api'}:open)`

const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: PORT }, () => {
  for (const own of opened.values()) void own.ready?.()
  if (BY_START) return void process.send?.({ t: 'ready', ...(openKey ? { open: openKey } : { login: true }) })
  const says = [...opened.values()].flatMap((p) => p.says ?? [])
  console.log([`${PRODUCT_NAME} API (${SITE.id}): http://127.0.0.1:${PORT}/api`, `DB ${DB_READ_ONLY ? '읽기 전용' : '쓰기 됨'}`, ...(embedded ? [`내장 DB ${embedded.made ? '새로 만듦' : '이어 엶'} (${tilde(embedded.dir)})`] : []), ...says].join(' · '))
  console.log(`실은 묶음 ${opened.size} · 없는 묶음 ${missing.join(' · ') || '없음'}`)
  console.log(OPEN_LINE)
})
for (const own of opened.values()) {
  own.socket?.({ on: (_event, cb) => void server.on('upgrade', cb) }) // 다른 사건(request 등)은 문지기를 비켜 가므로 건네지 않는다
  void own.start?.()
}
lastWords(() => [...opened.values()].map((p) => p.leaving?.() ?? null), embedded !== null && embedded !== undefined)
if (embedded) closeOnSignal(server as Server, close)
