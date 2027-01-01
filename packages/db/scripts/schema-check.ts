// pnpm schema:check — 페이지 스키마 검사 (docs/spec/spec-parent-data.md 5절)
// 1. 모양: schemas/page-schema.ts의 checkPageSchema
// 2. 바인딩: source.table이 DATA_TABLES에 있나, 칸 key가 그 표의 필드인가, 칸 종류가 필드 종류와 맞나,
//    options.from 표 · 필드가 있나, order · week · group · summary가 있는 필드인가, expand(펼침 덩이)의 약속 필드
// 3. 겹침: 같은 id, 같은 페르소나의 같은 route
// 4. 껍데기 스키마(schemas/personas): 페르소나 정의 모양 · 메시지 줄(테마 · 아이콘 · 겹친 문구) · 파일 이름과 id
// 5. 내 카드 파일(~/.gliam/home/<페르소나>.json · <만든 페르소나의 id>.json · <상황 id>.json, 폴더는 MADELEINE_HOME_DIR로 바꿈): 모양 · 바인딩 · 감춤 · 배치
// 6. 상황 파일(~/.gliam/situations/<id>.json, 폴더는 MADELEINE_SITUATIONS_DIR로 바꿈): 꼴. 이름은 출력하지 않는다
// 7. 만든 페르소나의 파일(~/.gliam/personas/<id>.json, 폴더는 MADELEINE_PERSONAS_DIR로 바꿈): 꼴. 수만 출력한다 (짝이 없는 카드 파일은 id도). 이름은 출력하지 않는다
// 8. 자유 페이지의 파일(~/.gliam/free-pages/, 폴더는 MADELEINE_FREE_PAGES_DIR로 바꿈): free-pages-check.ts. 그 기능이 있는 판에서만
// DB에 붙지 않는다 (Drizzle 표 정의만 본다)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getTableColumns } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { CELL_DATA, type PageSchema } from '../../../schemas/page-schema.ts'
import { myPersonaHome } from '../../../schemas/my-persona-home.ts'
import { isMyPersonaId } from '../../../schemas/my-persona-schema.ts'
import { situationHome } from '../../../schemas/situation-home.ts'
import { looksLikeSituation } from '../../../schemas/situation-schema.ts'
import { checkMessagesFile, checkPersonaFile } from '../../../schemas/persona-schema.ts'
import { hint, quote } from '../../../schemas/unknown-keys.ts'
import { loadPages, SCHEMAS_ROOT } from '../src/data.ts'
import { bindContext, bindProblems } from '../src/home-bind.ts'
import { readEnv } from '../src/env.ts'
import { BACKUPS_DIR, CONFIRMED_DIR, homeDirOf, pictureFiles, readHomeFile, withMyCards } from '../src/home-file.ts'
import { personasDirOf, readPersonas } from '../src/persona-file.ts'
import { readSituations, situationsDirOf } from '../src/situation-file.ts'
import { DATA_TABLES } from '../src/tables/index.ts'
import { tilde } from '../src/tilde.ts'

// 자유 페이지의 검사는 그 기능이 있는 판에만 있다 → 파일이 있을 때만 싣는다
const freeFile = new URL('./free-pages-check.ts', import.meta.url)
type FreeCheck = { checkFreePages: (raw: string | undefined, pages: PageSchema[]) => { errors: string[]; notes: string[]; files: string[] } }
const free: FreeCheck | null = existsSync(freeFile) ? await import(freeFile.href) : null

// Claude Code 세션(CLAUDECODE)에서 폴더를 따로 주지 않으면 사용자의 진짜 카드 파일을 읽게 된다 → 아무것도 읽기 전에 멈춘다.
// 사용자가 친 터미널에서는 그대로 돈다. 사용자가 카드를 놓아 달라고 한 일이면 --my-home을 붙인다
if (process.env.CLAUDECODE && readEnv(process.env, 'HOME_DIR') === undefined && !process.argv.includes('--my-home')) {
  console.error(`멈춤: 이대로면 사용자의 홈 카드 파일(${tilde(homeDirOf(undefined))})을 읽는다. 아무것도 읽지 않았다.`)
  console.error('  시험 · 검토: MADELEINE_HOME_DIR=<임시 폴더의 절대 경로> MADELEINE_SITUATIONS_DIR=<임시 폴더의 절대 경로> MADELEINE_PERSONAS_DIR=<임시 폴더의 절대 경로> ' + (free ? 'MADELEINE_FREE_PAGES_DIR=<임시 폴더의 절대 경로> ' : '') + 'pnpm schema:check')
  console.error('  사용자가 카드를 놓아 달라고 한 일: pnpm schema:check --my-home')
  process.exit(2)
}

const { pages, homes, errors } = loadPages()
const columnsOf = (name: string) =>
  Object.hasOwn(DATA_TABLES, name) ? (getTableColumns(DATA_TABLES[name as keyof typeof DATA_TABLES] as unknown as PgTable) as Record<string, PgColumn>) : null

const seenId = new Map<string, string>()
const seenRoute = new Map<string, string>()
for (const p of pages) {
  const where = `${p.id}`
  const bad = (m: string) => errors.push(`${where}: ${m}`)
  if (seenId.has(p.id)) bad('id가 겹친다')
  seenId.set(p.id, p.id)
  const routeKey = `${p.persona}:${p.route}`
  if (seenRoute.has(routeKey)) bad(`route "${p.route}"가 ${seenRoute.get(routeKey)}와 겹친다`)
  seenRoute.set(routeKey, p.id)

  const cols = columnsOf(p.source.table)
  if (!cols) {
    bad(`source.table "${p.source.table}"는 없는 표 (있는 것: ${Object.keys(DATA_TABLES).join(' · ')})`)
    continue
  }
  const has = (k: string, what: string) => cols[k] || bad(`${what} "${k}"는 ${p.source.table}에 없는 필드`)
  for (const c of p.cells) {
    const col = cols[c.key]
    if (!col) {
      bad(`칸 "${c.key}"는 ${p.source.table}에 없는 필드`)
      continue
    }
    if (!CELL_DATA[c.type].includes(col.dataType)) bad(`칸 "${c.key}"(${c.type})는 필드 종류 ${col.dataType}와 맞지 않는다`)
    if (c.type === 'date' && col.columnType !== 'PgDateString') bad(`칸 "${c.key}"(date)는 date 필드(mode: string)여야 한다`)
    if (typeof c.options === 'object' && !Array.isArray(c.options)) {
      const from = columnsOf(c.options.from)
      if (!from) bad(`칸 "${c.key}": options.from "${c.options.from}"는 없는 표`)
      else for (const k of [c.options.value, c.options.label, ...(c.options.order ?? []).map((o) => o.replace(/^-/, '')), ...Object.keys(c.options.only ?? {})]) if (!from[k]) bad(`칸 "${c.key}": ${c.options.from}에 "${k}" 필드가 없다`)
    }
  }
  for (const k of p.source.order ?? []) has(k.replace(/^-/, ''), 'source.order') // '-필드' = 큰 것부터
  // 펼침 덩이 (page-schema.ts EXPAND_PARTS): 찾기는 term 칸을 약속으로 쓰고, 링크 덩이는 portal.keyword_links가 portal.keywords를 가리키므로 그 표에서만
  if (p.expand) {
    if (!cols.term) bad('expand에는 term 필드가 필요 (찾기 겸 더하기 칸이 이 필드로 맞추고 새 줄을 만든다)')
    for (const k of ['expansion', 'searchWith']) if (cols[k] && cols[k].dataType !== 'string') bad(`expand: ${k}는 글자 필드여야 한다`)
    if (cols.aliases && cols.aliases.dataType !== 'array') bad('expand: aliases는 text[] 필드여야 한다')
    if ((p.expand.includes('links') || p.expand.includes('nav')) && p.source.table !== 'portal.keywords') bad('expand "links" · "nav"는 portal.keywords 표에서만 (잇는 표 portal.keyword_links가 그 표를 가리킨다)')
  }
  const cellKeys = new Set(p.cells.map((c) => c.key))
  if (p.source.week) {
    has(p.source.week, 'source.week')
    if (cols[p.source.week] && cols[p.source.week].columnType !== 'PgDateString') bad('source.week는 date 필드여야 한다')
  }
  if (p.group) for (const k of [p.group.rows, p.group.columns]) if (!cellKeys.has(k)) bad(`group의 "${k}"가 칸에 없다`)
  if (p.view === 'week-grid' && p.group) {
    const rowCell = p.cells.find((c) => c.key === p.group!.rows)
    if (rowCell && !Array.isArray(rowCell.options)) bad(`group.rows "${p.group.rows}" 칸은 정해진 옵션 목록이 있어야 한다 (세로 줄 순서)`)
  }
  for (const k of p.summary ?? []) if (!cellKeys.has(k)) bad(`summary의 "${k}"가 칸에 없다`)
  // 영양 줄 (docs/spec/spec-recipes.md 4절): recipe = 레시피 표의 줄 · meal = 레시피 칸(parent.recipes를 가리키는 checkbox-group)이 있는 표
  if (p.nutrition === 'recipe' && p.source.table !== 'parent.recipes') bad('nutrition "recipe"는 parent.recipes 표에서만')
  if (p.nutrition === 'meal') {
    const c = p.cells.find((x) => x.key === 'recipes')
    if (!c || c.type !== 'checkbox-group' || typeof c.options !== 'object' || Array.isArray(c.options) || c.options.from !== 'parent.recipes')
      bad('nutrition "meal"에는 parent.recipes를 고르는 checkbox-group 칸 "recipes"가 필요')
  }
  for (const c of p.cells) if (c.maxFractionDigits && cols[c.key] && cols[c.key].columnType !== 'PgDoublePrecision') bad(`칸 "${c.key}": 소수 자리는 double precision 필드에서만`)
}

// ── 홈 뷰 (docs/plan/plan-persona-home.md 13-3절): 겹침 · 섹션마다 잇는 것(자료 · 칸 · 갈 화면 · 맡는 영역 — src/home-bind.ts) ──
for (const h of homes) {
  const bad = (m: string) => errors.push(`${h.id}: ${m}`)
  if (seenId.has(h.id)) bad('id가 겹친다')
  seenId.set(h.id, h.id)
  const routeKey = `${h.persona}:${h.route}`
  if (seenRoute.has(routeKey)) bad(`route "${h.route}"가 ${seenRoute.get(routeKey)}와 겹친다`)
  seenRoute.set(routeKey, h.id)
  const ctx = bindContext(h.persona, pages, [], h.id)
  for (const s of h.sections) for (const m of bindProblems(s, ctx)) bad(`섹션 "${s.id}" › ${m}`)
  if (!ctx.spec && !ctx.code) bad(`페르소나 정의 schemas/personas/${h.persona}.json이 없다 — activity · area를 견주지 못함`)
}

// ── 내 카드 파일 (docs/plan/plan-persona-home-next.md 새 3 · schemas/README.md): 저장소 밖, 홈이 있는 페르소나의 이름과 상황 id만 ──
// API와 같은 함수로 겹쳐 보고 까닭만 출력한다. 자료의 줄은 읽지도 출력하지도 않는다
// 파일이 하나도 없어도 어느 자리를 봤는지 말한다 — 틀린 자리에 놓은 것이 통과처럼 보이지 않게
// 폴더를 하나라도 따로 적은 명령은 시험이다 — 안 적은 폴더는 사용자의 진짜 폴더이므로 읽지 않고 그렇다고 말한다 (docs/security/security-free-pages.md FP4). --my-home은 적지 않은 것을 진짜 폴더로 읽는다
const homeRaw = readEnv(process.env, 'HOME_DIR')
const situationsRaw = readEnv(process.env, 'SITUATIONS_DIR')
const personasRaw = readEnv(process.env, 'PERSONAS_DIR')
const freeRaw = readEnv(process.env, 'FREE_PAGES_DIR')
const myHome = process.argv.includes('--my-home')
const trying = [homeRaw, situationsRaw, personasRaw, freeRaw].some((raw) => raw !== undefined)
const myDir = homeRaw === undefined && trying && !myHome ? null : homeDirOf(homeRaw)
const myPlace = myDir === null ? '' : homeRaw === undefined ? tilde(myDir) : myDir
const myFiles: string[] = []
const notRead: string[] = [] // 하위 폴더의 파일 (이름만, 한 겹)
let found = 0
const ofMade: string[] = [] // 만든 페르소나의 id의 꼴인 파일
const ofSituations: string[] = [] // 상황 id의 꼴인 파일. 그 상황이 있는지는 아래에서 상황 폴더를 읽을 때만 안다
try {
  const known = homes.map((h) => `${h.persona}.json`)
  for (const e of myDir === null ? [] : readdirSync(myDir, { withFileTypes: true })) {
    const id = e.name.replace(/\.json$/, '')
    if (known.includes(e.name)) found++
    else if (id !== e.name && isMyPersonaId(id)) {
      found++
      ofMade.push(id)
    }
    else if (id !== e.name && looksLikeSituation(id)) {
      found++
      ofSituations.push(id)
    }
    else if (e.isDirectory() && (e.name === CONFIRMED_DIR || e.name === BACKUPS_DIR)) continue // 사람의 확인 기록 · 저장 직전의 파일 — 카드 파일이 아니다
    else if (e.isDirectory()) {
      try {
        notRead.push(...readdirSync(join(myDir!, e.name)).filter((n) => n.endsWith('.json')).map((n) => `${e.name}/${n}`))
      } catch {
        // 열 수 없는 하위 폴더 — 어차피 읽지 않는다
      }
    } else if (e.name.endsWith('.json')) errors.push(`내 카드 ${quote(e.name)}: 읽지 않는다 — 홈이 있는 페르소나의 이름도, 만든 페르소나나 상황의 id도 아니다. ${hint(e.name, known)}`)
  }
} catch (e) {
  const code = (e as NodeJS.ErrnoException).code
  if (code !== 'ENOENT') errors.push(`내 카드 폴더를 열지 못했다 (${code ?? '까닭 모름'})`)
}
const myNotes = [myDir === null ? '내 카드 파일은 읽지 않았다 — 함께 보려면 MADELEINE_HOME_DIR=<임시 폴더의 절대 경로>' : `내 카드 파일 ${found}개 — ${myPlace}/<페르소나>.json 자리에서 찾았다`, ...notRead.map((n) => `  · ${quote(n)}: 읽지 않는다 — 하위 폴더 말고 ${myPlace} 바로 아래에 둔다`)]
// 상황 파일을 먼저 읽는다 — 카드가 페르소나의 자료(source.of)를 읽어도 되는지는 그 상황의 draws가 말한다. 두 폴더는 따로 받는다 (SI6).
// 진짜 폴더는 사용자가 아무것도 안 주고 친 때와 --my-home에서만
const situationsDir = situationsRaw === undefined && trying && !myHome ? null : situationsDirOf(situationsRaw)
const mySituations = situationsDir === null ? null : readSituations(situationsDir)
const drawsOf = (id: string) => mySituations?.situations.find((s) => s.id === id)?.draws ?? null // null = 모른다. 견주지 않는다
for (const h of [...homes, ...ofMade.sort().map(myPersonaHome), ...ofSituations.sort().map(situationHome)]) {
  const { problems, waiting, absent, gridNotes, seen } = withMyCards(h, pages, myDir, looksLikeSituation(h.persona) ? drawsOf(h.persona) : undefined)
  // 틀린 것이 아니다 (HC24): 화면에는 앞 모습이 보이고 있다. 받아들이는 것은 사람이 화면에서
  if (waiting.length) myNotes.push(`내 카드 ${h.persona}.json: 사람의 확인을 기다리는 카드 ${waiting.length} — 읽는 자료가 넓어지거나 꾸밈이 바뀌어 화면에는 앞 모습이나 까닭만 보인다. 사용자에게 알린다`, ...waiting.map((m) => `  · ${m}`))
  if (absent.length) myNotes.push(`내 카드 ${h.persona}.json: 배치 · 감춤에 이 판에 없는 카드의 줄이 있다 (넘긴다) — ${absent.map(quote).join(' · ')}`)
  myNotes.push(...gridNotes.map((m) => `내 카드 ${h.persona}.json: ${m}`))
  if (pictureFiles(readHomeFile(myDir, h.persona), { state: 'none' }).length) myNotes.push(`내 카드 ${h.persona}.json: 배경에 그림 파일을 적은 카드가 있다. 이 명령은 그림 폴더를 보지 않는다 — 파일이 있는지와 받을 것인지는 홈의 확인 창이 말한다`)
  errors.push(...problems.map((m) => `내 카드 ${h.persona}.json: ${m}`))
  if (seen) myFiles.push(`${h.persona}.json  카드 ${seen.cards} · 감춤 ${seen.hidden}${seen.layout ? ' · 배치 있음' : ''}`)
}

// ── 상황 파일 (docs/security/security-situations.md SI6) ──
if (situationsDir === null || mySituations === null) {
  myNotes.push('상황 파일은 읽지 않았다 — 함께 보려면 MADELEINE_SITUATIONS_DIR=<임시 폴더의 절대 경로>')
} else {
  const { situations, problems } = mySituations
  const away = situations.filter((s) => s.away !== undefined && s.deleted === undefined).length
  const deleted = situations.filter((s) => s.deleted !== undefined).length
  myNotes.push(`상황 파일 ${situations.length}개 맞음 (쓰는 중 ${situations.length - away - deleted} · 치워 둠 ${away} · 지움 ${deleted}) — ${situationsRaw === undefined ? tilde(situationsDir) : situationsDir}/<상황 id>.json 자리에서 찾았다`)
  errors.push(...problems.map((m) => `상황 ${m}`))
  const lone = ofSituations.filter((id) => !situations.some((s) => s.id === id))
  if (lone.length) myNotes.push(`내 카드 파일의 상황이 없다 — ${lone.map((id) => quote(`${id}.json`)).join(' · ')}: 상황 파일이 없거나 틀렸다. 화면에 보이지 않는다`)
}

// ── 만든 페르소나의 파일 (docs/security/security-persona-create.md PC6) ── 수만 말한다. 까닭은 GET /api/personas의 답에
if (personasRaw === undefined && trying && !myHome) {
  myNotes.push('페르소나 파일은 읽지 않았다 — 함께 보려면 MADELEINE_PERSONAS_DIR=<임시 폴더의 절대 경로>')
} else {
  const { personas, wrong, problems } = readPersonas(personasDirOf(personasRaw))
  const deleted = personas.filter((p) => p.deleted !== undefined).length
  const counts = `페르소나 파일: 맞음 ${personas.length - deleted} · 지움 ${deleted} · 틀림 ${wrong}`
  if (wrong) errors.push(counts)
  else if (problems.length) errors.push(`${counts} — 폴더를 다 읽지 못했다`) // 고리 · 권한 · 100개 넘음
  else myNotes.push(counts)
  const lone = ofMade.filter((id) => !personas.some((p) => p.id === id && p.deleted === undefined))
  if (lone.length) myNotes.push(`내 카드 파일의 만든 페르소나가 없다 — ${lone.map((id) => quote(`${id}.json`)).join(' · ')}: 페르소나 파일이 없거나 지웠거나 틀렸다. 화면에 보이지 않는다`)
}

// ── 자유 페이지 (docs/security/security-free-pages.md FP4) ──
if (free && freeRaw === undefined && trying && !myHome) {
  myNotes.push('페이지 파일은 읽지 않았다 — 함께 보려면 MADELEINE_FREE_PAGES_DIR=<임시 폴더의 절대 경로>')
} else if (free) {
  const got = free.checkFreePages(freeRaw, pages)
  errors.push(...got.errors)
  myNotes.push(...got.notes)
  myFiles.push(...got.files)
}

// ── 껍데기 스키마 (schemas/personas): <id>.json = 데이터 페르소나 정의 · <id>.messages.json = 코드 페르소나의 메시지 줄 ──
const personaDir = join(SCHEMAS_ROOT, 'personas')
const personaFiles: { file: string; what: string }[] = []
for (const name of readdirSync(personaDir).filter((n) => n.endsWith('.json')).sort()) {
  const where = `personas/${name}`
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(join(personaDir, name), 'utf8'))
  } catch (e) {
    errors.push(`${where}: JSON이 아니다 (${String(e)})`)
    continue
  }
  if (name.endsWith('.messages.json')) {
    errors.push(...checkMessagesFile(raw, where))
    const id = name.slice(0, -'.messages.json'.length)
    const persona = (raw as { persona?: unknown }).persona
    if (persona !== id) errors.push(`${where}: persona "${String(persona)}"가 파일 이름(${id})과 다르다`)
    personaFiles.push({ file: where, what: `메시지 ${(raw as { messages?: unknown[] }).messages?.length ?? 0}줄` })
  } else {
    errors.push(...checkPersonaFile(raw, where))
    const id = (raw as { id?: unknown }).id
    if (id !== name.slice(0, -'.json'.length)) errors.push(`${where}: id "${String(id)}"가 파일 이름과 다르다`)
    personaFiles.push({ file: where, what: `페르소나 정의 · 메시지 ${(raw as { messages?: unknown[] }).messages?.length ?? 0}줄` })
  }
}

if (errors.length) {
  console.error(`스키마 문제 ${errors.length}개 (페이지 ${pages.length + homes.length}개 · 껍데기 ${personaFiles.length}개 중):`)
  for (const e of errors) console.error(`  ✗ ${e}`)
  for (const n of myNotes) console.error(n)
  for (const f of myFiles) console.error(`  · ${f}`)
  process.exit(1)
}
console.log(`페이지 스키마 ${pages.length + homes.length}개 모두 맞음 (모양 · 바인딩 · 겹침)`)
for (const p of pages) console.log(`  ✓ ${p.id}  ${p.view}  ← ${p.source.table}`)
for (const h of homes) console.log(`  ✓ ${h.id}  home  ← 섹션 ${h.sections.length} (${h.sections.map((s) => s.source.kind).join(' · ')})`)
for (const n of myNotes) console.log(n)
for (const f of myFiles) console.log(`  ✓ ${f}`)
console.log(`껍데기 스키마 ${personaFiles.length}개 모두 맞음 (모양 · 메시지 테마 · 아이콘)`)
for (const f of personaFiles) console.log(`  ✓ ${f.file}  ${f.what}`)
