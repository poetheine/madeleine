import type { ReactNode } from 'react'
import { LENS_ID } from '@schemas/persona-schema'
import { checkSituations } from '@schemas/situation-schema'
import { SLOT } from '@madeleine/foundry/part'
import { baseOf, rootOf, type PersonaDef } from '@madeleine/foundry/persona'
import { ALWAYS } from './always'
import { APP_ID, APPS, FIRST_TAKEN, type AppEntry } from './apps'
import type { AppTools, Part, PartPersona, Pieces, Screen } from './part'
import { LIST, type Line, type PartLine, type Prefix } from './parts'
import { keepSideLinks } from './side-links'

// 선언을 하나로 모은다: 실을 목록의 차례대로, 파일이 있는 묶음 + 늘 싣는 것

// 선언의 자리 표기 (docs/plan/plan-route-rule.md 5-3절). 모은 뒤의 주소(Placed.path · noSide · missing.prefixes)는 펼친 꼴이다:
// 모든 앱의 Lens에 서는 것은 SLOT + 꼬리(화면 지도 · 갈무리 · 옆 패널 · 라우트가 Lens의 앞머리로 채운다), 앱 하나에 서는 것은 그 앱 Lens의 앞머리로, Lens 없는 자리는 rootOf로 채운다.
// <앱> 하나만 적으면 그 앱의 자리 그대로 (/cns · /gliam — 앱만 친 주소). Lens가 하나도 없는 앱은 펼치지 않는다
export const LENS = '<앱>/<Lens>'
export const ROOT = '<앱>'

export type Placed = Screen & { part: string; declared: string } // declared = 선언 파일. path는 펼친 꼴
export type Assembly = {
  screens: Placed[]
  personas: PartPersona[]
  owner: Map<string, string> // 묶음 이름 → 그 묶음이 가진 페르소나 하나의 id
  missing: { name: string; prefixes: string[] }[] // 목록에는 있는데 파일이 없는 묶음 (앞머리는 펼친 꼴)
  problems: string[] // 선언끼리 어긋난 것. 시험이 0인지 보고, 개발 서버는 뜨지 않는다
  pieces: Joined // 다른 화면에 끼우는 조각을 목록의 차례대로 모은 것
}
export type RouteLine = { path: string; element: ReactNode; shell: boolean }

// 앱 꾸러미의 선언 (docs/plan/plan-gliam-app.md 12절 정할 것 2): 실을 목록 줄이 apps/<폴더>/src/part.tsx를 가리킨다 — 묶음 하나가 앱 폴더 하나
const APP_PART = /^\.\.\/\.\.\/\.\.\/([a-z][a-z0-9-]*)\/src\/part\.tsx$/
function declaredOf(line: Line, name: string): string {
  if ('always' in line) return 'apps/core/src/app/always.tsx'
  const app = APP_PART.exec(Object.keys(line.file)[0] ?? '')?.[1]
  return app ? `apps/${app}/src/part.tsx` : `apps/core/src/app/parts/${name}.tsx`
}

export const pathsOf = (s: Pick<Screen, 'path'>) => (typeof s.path === 'string' ? [s.path] : s.path)
const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)
const uniq = (xs: string[]) => [...new Set(xs)]

type Scope = readonly string[] | null // 화면이 서는 앱. null = 앱 밖
const isLens = (path: string) => path === LENS || path.startsWith(`${LENS}/`)
const isRoot = (path: string) => !isLens(path) && (path === ROOT || path.startsWith(`${ROOT}/`))
const prefixPath = (p: Prefix) => (typeof p === 'string' ? p : p.path)

// 선언의 주소 하나 → 펼친 꼴. 자리 표기가 없으면 그대로
function resolve(path: string, scope: Scope, lenses: readonly PersonaDef[], apps: readonly string[], only?: Screen['only']): { paths: string[]; why?: string } {
  if (!isLens(path) && !isRoot(path)) return { paths: [path] }
  if (!scope) return { paths: [], why: '앱 밖인 줄에 앱의 자리 표기가 있다' }
  const all = scope.includes('*')
  if (path === ROOT) return { paths: (all ? apps : scope).filter((a) => lenses.some((l) => l.app === a)).map(rootOf) }
  if (isRoot(path)) return { paths: uniq((all ? apps : scope).map((a) => rootOf(a) + path.slice(ROOT.length))) }
  const tail = path.slice(LENS.length)
  if (all) return { paths: [SLOT + tail] }
  const inApp = lenses.filter((l) => scope.includes(l.app))
  // 앱의 Lens가 모두 빠진 판 (그 Lens를 가진 묶음이 빠짐): 그 앱의 자리 통째로 (/gliam/*) — 빠진 묶음의 "이 판에는 없는 화면"이 설 자리
  if (!inApp.length) return { paths: uniq(scope.map(rootOf)) }
  return { paths: uniq(inApp.filter((l) => !only || only(l)).map((l) => l.base + tail)) }
}

// 펼친 주소 하나 → 실제 라우트의 주소들 (SLOT 자리를 페르소나마다 채운다)
function placesOf(s: Screen, path: string, personas: PersonaDef[]): { path: string; persona: PersonaDef | null }[] {
  if (!path.startsWith(SLOT)) return [{ path, persona: null }]
  return personas.filter((p) => !s.only || s.only(p)).map((p) => ({ path: p.base + path.slice(SLOT.length), persona: p }))
}

// 조각을 받는 화면마다 하나로. 같은 자리를 둘이 적으면 어긋난 것 — 어느 쪽이 그려질지 차례에 기대지 않게
type Many<K extends keyof Pieces> = NonNullable<Pieces[K]>
export type Joined = {
  homeCards: Many<'homeCards'>
  homeHops: Many<'homeHops'>
  homeScreens: Many<'homeScreens'>
  homePages: Pieces['homePages'] // 하나만
  settings: Many<'settings'>
  search: Many<'search'>
  personaGoes: Many<'personaGoes'>
  personaKeeps: Many<'personaKeeps'>
  trash: Many<'trash'>
  gearChecks: Many<'gearChecks'>
  backgrounds: Many<'background'>[]
  sides: Many<'side'>[]
  corners: Many<'corner'>[]
  strips: Many<'strip'>[]
  statuses: Many<'status'>[]
  arounds: Many<'around'>[]
  wraps: Many<'wrap'>[]
  book: Pieces['book'] // 하나만
  sessionLive: Pieces['sessionLive'] // 하나만
  login: Pieces['login'] // 하나만
  planShell: Pieces['planShell'] // 시안 공간의 더미 껍데기가 빌리는 것 — 하나만
}
function join(all: Pieces[], problems: string[]): Joined {
  const twice = (what: string, keys: string[]) => {
    for (const k of new Set(keys.filter((x, i) => keys.indexOf(x) !== i))) problems.push(`${what} 「${k}」를 두 묶음이 적었다`)
  }
  const j: Joined = {
    homeCards: all.flatMap((p) => p.homeCards ?? []),
    homeHops: Object.assign({}, ...all.map((p) => p.homeHops ?? {})),
    homeScreens: all.flatMap((p) => p.homeScreens ?? []),
    homePages: all.find((p) => p.homePages)?.homePages,
    settings: all.flatMap((p) => p.settings ?? []),
    search: Object.assign({}, ...all.map((p) => p.search ?? {})),
    personaGoes: all.flatMap((p) => p.personaGoes ?? []),
    personaKeeps: all.flatMap((p) => p.personaKeeps ?? []),
    trash: all.flatMap((p) => p.trash ?? []),
    gearChecks: all.flatMap((p) => p.gearChecks ?? []),
    backgrounds: all.flatMap((p) => (p.background ? [p.background] : [])),
    sides: all.flatMap((p) => (p.side ? [p.side] : [])),
    corners: all.flatMap((p) => (p.corner ? [p.corner] : [])),
    strips: all.flatMap((p) => (p.strip ? [p.strip] : [])),
    statuses: all.flatMap((p) => (p.status ? [p.status] : [])),
    arounds: all.flatMap((p) => (p.around ? [p.around] : [])),
    wraps: all.flatMap((p) => (p.wrap ? [p.wrap] : [])),
    book: all.find((p) => p.book)?.book,
    sessionLive: all.find((p) => p.sessionLive)?.sessionLive,
    login: all.find((p) => p.login)?.login,
    planShell: all.find((p) => p.planShell)?.planShell,
  }
  twice('홈 카드의 꼴', j.homeCards.map((c) => c.shape))
  twice('홈 카드의 activity', all.flatMap((p) => Object.keys(p.homeHops ?? {})))
  twice('바로가기 화면', j.homeScreens.map((s) => s.to))
  twice('설정의 칸', j.settings.map((s) => s.id))
  twice('검색의 묶음', all.flatMap((p) => Object.keys(p.search ?? {})))
  twice('휴지통의 표', j.trash.map((t) => t.table))
  twice('톱니의 항목', j.gearChecks.map((g) => g.key))
  if (j.backgrounds.length > 1) problems.push('셸 바탕을 두 묶음이 적었다')
  if (all.filter((p) => p.homePages).length > 1) problems.push('바로가기가 여는 페이지의 목록을 두 묶음이 적었다')
  if (j.corners.length > 1) problems.push('셸 구석을 두 묶음이 적었다')
  if (j.strips.length > 1) problems.push('셸의 띠를 두 묶음이 적었다')
  if (all.filter((p) => p.book).length > 1) problems.push('책의 상세에 끼울 것을 두 묶음이 적었다')
  if (all.filter((p) => p.sessionLive).length > 1) problems.push('세션 이력의 판을 두 묶음이 적었다')
  if (all.filter((p) => p.login).length > 1) problems.push('로그인에 끼울 것을 두 묶음이 적었다')
  if (all.filter((p) => p.planShell).length > 1) problems.push('시안 껍데기의 빌릴 것을 두 묶음이 적었다')
  return j
}

// situations = 상황 정의 (schemas/situation-schema.ts). 지금은 읽어 들이는 길이 없어 늘 비었다 — 시험이 지어낸 정의를 넣어 이름 공간 검사를 본다 (보류 55)
export function assemble(list: readonly Line[], always: Record<string, Part>, apps: readonly AppEntry[] = APPS, situations: readonly unknown[] = []): Assembly {
  const problems: string[] = []
  const pieces: Pieces[] = []
  const owner = new Map<string, string>()

  // ── 앱 목록 ──
  const appIds = apps.map((a) => a.id)
  for (const id of new Set(appIds.filter((x, i) => appIds.indexOf(x) !== i))) problems.push(`앱 「${id}」이 앱 목록에 두 번 있다`)
  for (const id of appIds) if (!APP_ID.test(id) || FIRST_TAKEN.includes(id)) problems.push(`앱 id 「${id}」는 첫 자리에 쓰지 못한다 — 글자 규칙 밖이거나 문서 · API · 파일의 자리`)
  const unknownApp = (a: string) => a !== '*' && !appIds.includes(a)

  // ── 1. 목록을 읽는다 ──
  type Got = { line: Line; name: string; part: Part; declared: string }
  const got: Got[] = []
  const missingLines: PartLine[] = []
  const names = new Set<string>()
  for (const line of list) {
    const name = 'always' in line ? line.always : line.name
    if (names.has(name)) problems.push(`「${name}」이 목록에 두 번 있다`)
    names.add(name)
    if (line.app !== null && unknownApp(line.app)) problems.push(`「${name}」의 앱 「${line.app}」이 앱 목록에 없다`)
    let part: Part | undefined
    if ('always' in line) part = always[name]
    else {
      const [[file, found] = []] = Object.entries(line.file)
      if (file && file !== `./parts/${name}.tsx` && !APP_PART.test(file)) problems.push(`묶음 「${name}」의 줄이 다른 파일을 가리킨다: ${file}`)
      if (!found) {
        missingLines.push(line)
        continue
      }
      part = found.default
    }
    if (!part) {
      problems.push(`늘 싣는 「${name}」의 선언이 없다`)
      continue
    }
    got.push({ line, name, part, declared: declaredOf(line, name) })
  }
  for (const name of Object.keys(always)) if (!names.has(name)) problems.push(`늘 싣는 「${name}」이 목록에 없다`)
  const personas = got.flatMap((g) => g.part.personas ?? [])
  const defs = personas.map((p) => p.def)

  // ── 2. Lens — 페르소나와 상황이 이름 공간 하나 ──
  const lensIds = defs.map((d) => d.id)
  for (const id of new Set(lensIds.filter((x, i) => lensIds.indexOf(x) !== i))) problems.push(`Lens id 「${id}」가 둘이다 — Lens는 이름 공간 하나`)
  for (const d of defs) {
    if (!LENS_ID.test(d.id)) problems.push(`Lens id 「${d.id}」가 글자 규칙 밖이다 (소문자 · 숫자 · 붙임표, 첫 글자는 소문자나 숫자, 40자까지)`)
    if (!appIds.includes(d.app)) problems.push(`Lens 「${d.id}」의 앱 「${d.app}」이 앱 목록에 없다`)
    else if (d.base !== baseOf(d)) problems.push(`Lens 「${d.id}」의 앞머리 ${d.base}를 손으로 적었다 — 앞머리는 baseOf가 계산한다 (withBase)`)
  }
  // Lens 없는 자리의 이름 (<앱>/memo의 memo): Lens id와 같으면 주소 둘째 자리에서 부딪친다. 묶음이 제 Lens의 자리를 <앱>/<id>로 적은 것은 뺀다
  const lensless = new Map<string, string>()
  const addLensless = (path: string, name: string, own: readonly string[]) => {
    const first = isRoot(path) ? path.slice(ROOT.length + 1).split('/')[0] : ''
    if (first && !own.includes(first) && !lensless.has(first)) lensless.set(first, name)
  }
  for (const g of got) {
    const own = (g.part.personas ?? []).map((p) => p.def.id)
    for (const path of [...g.part.screens.flatMap(pathsOf), ...('prefixes' in g.line ? g.line.prefixes.map(prefixPath) : [])]) addLensless(path, g.name, own)
  }
  for (const line of missingLines) for (const path of line.prefixes.map(prefixPath)) addLensless(path, line.name, [])
  for (const id of lensIds) if (lensless.has(id)) problems.push(`Lens id 「${id}」가 「${lensless.get(id)}」의 Lens 없는 자리 이름과 같다`)
  // 상황도 같은 이름 공간: 페르소나 id · Lens 없는 자리 이름과 겹치지 않고, draws는 실린 페르소나만
  const situationAt = (raw: unknown, i: number) => {
    const id = typeof raw === 'object' && raw !== null ? (raw as { id?: unknown }).id : undefined
    return typeof id === 'string' && LENS_ID.test(id) ? `상황 「${id}」` : `상황 ${i}번째`
  }
  problems.push(...checkSituations(situations.map((raw, i) => ({ where: situationAt(raw, i), raw })), { apps: appIds, personas: lensIds, taken: [...lensless.keys()] }))

  // ── 3. 앞머리 — 줄의 앱으로 펼친 뒤 견준다 ──
  const lineScope = (line: Line): Scope => (line.app === null ? null : [line.app])
  const prefixes: { name: string; prefix: string }[] = []
  const flatPrefixes = new Map<string, string[]>()
  for (const line of list) {
    if ('always' in line) continue
    const flat = uniq(line.prefixes.flatMap((p) => {
      const path = prefixPath(p)
      const scope = typeof p === 'string' ? lineScope(line) : p.apps
      if (typeof p !== 'string') for (const a of p.apps) if (unknownApp(a)) problems.push(`묶음 「${line.name}」의 앞머리 ${path}: 앱 「${a}」이 앱 목록에 없다`)
      if (isRoot(path) && scope?.includes('*')) problems.push(`묶음 「${line.name}」의 앞머리 ${path}: 모든 앱에 서는 줄의 Lens 없는 자리 — { path, apps }로 앱을 정한다`)
      const r = resolve(path, scope, defs, appIds)
      if (r.why) problems.push(`묶음 「${line.name}」의 앞머리 ${path}: ${r.why}`)
      return r.paths
    })) // 앱의 Lens가 모두 빠진 판에서는 앞머리 여럿이 앱의 자리 하나가 된다
    for (const prefix of flat) {
      const other = prefixes.find((o) => under(o.prefix, prefix) || under(prefix, o.prefix))
      if (other) problems.push(`묶음 「${line.name}」의 앞머리 ${prefix}가 「${other.name}」의 ${other.prefix}와 겹친다`)
      prefixes.push({ name: line.name, prefix })
    }
    flatPrefixes.set(line.name, flat)
  }
  const missing = missingLines.map((l) => ({ name: l.name, prefixes: flatPrefixes.get(l.name) ?? [] }))

  // ── 4. 화면 — 자리 표기를 펼친다 ──
  const screens: Placed[] = []
  for (const g of got) {
    for (const s of g.part.screens) {
      for (const a of s.apps ?? []) if (unknownApp(a)) problems.push(`「${g.name}」의 화면 「${s.id}」: 앱 「${a}」이 앱 목록에 없다`)
      const scope = s.apps ?? lineScope(g.line)
      const flat = (path: string) => {
        if (isRoot(path) && scope?.includes('*')) problems.push(`「${g.name}」의 ${path}: 모든 앱에 서는 줄의 Lens 없는 자리 — 화면의 apps로 앱을 정한다`)
        const r = resolve(path, scope, defs, appIds, s.only)
        if (r.why) problems.push(`「${g.name}」의 ${path}: ${r.why}`)
        return r.paths
      }
      const paths = pathsOf(s).flatMap(flat)
      screens.push({
        ...s,
        path: typeof s.path === 'string' && paths.length === 1 ? paths[0] : paths,
        ...(Array.isArray(s.noSide) ? { noSide: s.noSide.flatMap(flat) } : {}),
        part: g.name,
        declared: g.declared,
      })
    }
    // 자료로 그리는 옆 패널의 몸은 앱 하나의 것이다 — 모든 앱에 서면 어느 페르소나의 옆 패널에나 그 자료가 뜬다 (security-studio-app.md ST7)
    for (const s of g.part.screens) if (s.SideBody && (g.line.app === null || g.line.app === '*' || s.apps?.some((a) => a !== g.line.app))) problems.push(`「${g.name}」의 화면 「${s.id}」: 옆 패널의 몸(SideBody)은 앱 하나에 서는 묶음의 화면만 준다`)
    if (g.part.pieces) pieces.push(g.part.pieces)
    if (g.part.personas?.length === 1) owner.set(g.name, g.part.personas[0].def.id)
    if ('prefixes' in g.line) {
      const flat = flatPrefixes.get(g.name) ?? []
      const mine = screens.filter((s) => s.part === g.name)
      for (const path of mine.flatMap(pathsOf)) if (!flat.some((p) => under(path, p))) problems.push(`묶음 「${g.name}」의 ${path}가 앞머리(${flat.join(' · ')}) 밖이다`)
      // 묶음이 가진 Lens: 앞머리가 그 Lens를 통째로 받거나(트레이더 /cns/trader) Lens 아래의 화면을 받는다(작가 /gliam/writer/books …)
      for (const base of (g.part.personas ?? []).map((p) => p.def.base))
        if (!flat.some((p) => under(base, p) || under(p, base))) problems.push(`묶음 「${g.name}」의 Lens ${base}가 앞머리(${flat.join(' · ')}) 밖이다`)
    }
  }

  const ids = new Map<string, string>()
  const taken = new Map<string, string>()
  for (const s of screens) {
    if (ids.has(s.id)) problems.push(`화면 id 「${s.id}」가 「${ids.get(s.id)}」와 「${s.part}」에 있다`)
    ids.set(s.id, s.part)
    if (s.shell === false && !s.hop && !s.why) problems.push(`「${s.part}」의 ${pathsOf(s).join(' · ')}: 셸 밖인데 까닭이 없다`)
    if (s.shell !== false && s.why !== undefined) problems.push(`「${s.part}」의 ${pathsOf(s).join(' · ')}: 셸 안인데 셸 밖인 까닭이 있다`)
    if ((s.side || s.SideBody) && (s.noSide || s.shell === false || s.hop)) problems.push(`「${s.part}」의 ${pathsOf(s).join(' · ')}: 옆 패널이 없는 줄에 옆 패널의 몸(${s.side ? 'side' : 'SideBody'})이 있다`)
    if (s.side && s.SideBody) problems.push(`「${s.part}」의 ${pathsOf(s).join(' · ')}: 옆 패널의 몸을 둘(side · SideBody) 적었다`)
    if (s.alone && (s.shell === false || s.hop)) problems.push(`「${s.part}」의 ${pathsOf(s).join(' · ')}: 셸 밖인 줄에 alone이 있다`)
    if (((s.bar && !('href' in s.bar)) || s.gear) && !pathsOf(s)[0]?.startsWith(`${SLOT}/`)) problems.push(`「${s.part}」의 ${pathsOf(s)[0]}: 막대 · 톱니의 항목은 모든 페르소나의 화면만`)
    for (const path of pathsOf(s)) {
      const claimed = prefixes.find((p) => p.name !== s.part && under(path, p.prefix))
      if (claimed) problems.push(`「${s.part}」의 ${path}가 묶음 「${claimed.name}」의 앞머리 안이다`)
      for (const { path: at } of placesOf(s, path, defs)) {
        const key = at.replace(/:[^/]+/g, ':')
        if (taken.has(key)) problems.push(`주소 ${at}를 「${taken.get(key)}」와 「${s.part}」가 함께 적었다`)
        taken.set(key, s.part)
      }
    }
  }
  const joined = join(pieces, problems)
  joined.settings = joined.settings.filter((s) => !s.screen || ids.has(s.screen)) // 다루는 화면이 이 판에 없으면 설정의 칸도 없다
  return { screens, personas, owner, missing, problems, pieces: joined }
}

// 걸 라우트. 빠진 묶음의 주소는 gone이 받는다: 어느 페르소나의 화면인지 알면 그 셸 안에서, 페르소나째 빠졌으면 셸 밖에서 (다른 페르소나를 "지금 페르소나"로 적지 않게).
// 개발용 화면(<앱>/dev/…)이 그릴 것 없이 빠졌으면(빌드) 그 주소도 gone이 받는다 — dev = 참 ("이 사이트에는 없는 화면", docs/plan/plan-notice-pages.md 정할 것 8)
const DEV_PATH = /^\/[^/]+\/dev\//
export function routesOf({ screens, personas, missing }: Assembly, tools: AppTools, gone: (shell: boolean, dev?: boolean) => ReactNode): RouteLine[] {
  const defs = personas.map((p) => p.def)
  return [
    ...screens.flatMap((s) =>
      pathsOf(s).flatMap((path) =>
        placesOf(s, path, defs).flatMap(({ path: at, persona }): RouteLine[] => {
          const element = typeof s.element === 'function' ? s.element(tools, persona) : s.element
          if (element) return [{ path: at, element, shell: s.shell !== false }]
          return DEV_PATH.test(at) ? [{ path: at, element: gone(s.shell !== false, true), shell: s.shell !== false }] : []
        }),
      ),
    ),
    ...missing.flatMap(({ name, prefixes }) =>
      prefixes.flatMap((prefix) => placesOf({ id: name, path: prefix, name }, prefix, defs).map(({ path, persona }) => ({ path: `${path}/*`, element: gone(persona !== null), shell: persona !== null }))),
    ),
  ]
}

export const ASSEMBLY = assemble(LIST, ALWAYS)
keepSideLinks(ASSEMBLY.personas) // 앞머리 아래 모르는 주소가 메뉴의 주소인지 가른다 (hops.tsx PersonaEmpty)
if (import.meta.env.DEV && ASSEMBLY.problems.length) throw new Error(`묶음의 선언이 어긋난다:\n${ASSEMBLY.problems.join('\n')}`)

const nameOf = (s: Screen) => {
  const path = pathsOf(s)[0]
  return path.slice(path.startsWith(SLOT) ? SLOT.length + 1 : 1).split('/')[0] // 뒤의 것은 다른 앱의 주소 (/docs/*)
}
// 펼쳐 담되 읽는 함수(get)는 함수 그대로 — 펼치기(...)는 그때의 값으로 굳힌다. 문서 고리의 href는 언어를 물은 뒤 바뀐다 (parts/docs.tsx, #204)
const withLive = <A extends object, B extends object>(head: A, item: B): Omit<A, keyof B> & B => Object.defineProperties({ ...head }, Object.getOwnPropertyDescriptors(item)) as unknown as Omit<A, keyof B> & B
// 활동 막대 · 톱니 메뉴에서 가는 공통 화면: <앞머리>/<path>
export const NAV = {
  bar: ASSEMBLY.screens.flatMap((s) => (s.bar ? [withLive({ path: nameOf(s), label: s.name }, s.bar)] : [])),
  gear: ASSEMBLY.screens.flatMap((s) => (s.gear ? [{ path: nameOf(s), label: s.name, ...s.gear }] : [])).sort((a, b) => a.order - b.order),
  checks: ASSEMBLY.pieces.gearChecks,
}
// 들어오는 자리의 ?go=<이름>이 받는 이름 (docs/plan/plan-route-rule.md 정한 것 7): 모든 Lens에 서는 화면의 첫 이름 — 이 판에 실린 것만. 목록 밖의 이름은 무시한다
export const GOES = [...new Set(ASSEMBLY.screens.filter((s) => !s.hop && pathsOf(s)[0]?.startsWith(`${SLOT}/`)).map(nameOf))]
