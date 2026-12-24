// 상황 정의 파일 읽기 (docs/plan/plan-route-rule.md 5-7절 · 정할 것 5, 이슈 #96 걸음 5). 꼴과 검사는 schemas/situation-schema.ts
// 자리는 사용자 폴더의 situations/<id>.json (situationsDirOf). readSituations는 부르는 쪽이 준 폴더만 읽는다 — 기본 자리로 몰래 가지 않는다.
// API(apps/core-api/src/situations.ts)와 pnpm schema:check가 함께 쓴다
// 읽기만 한다: 폴더도 파일도 만들지 않는다. 연결 파일 · 보통 파일이 아닌 것 · 큰 파일은 읽지 않는다 (홈 카드 파일과 같은 읽기).
// 까닭 글에는 경로 · 파일의 글을 통째로 싣지 않는다 — 파일 이름(꼴을 지난 것만 그대로)과 짧게 자른 값만
import { lstatSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { PERSONA_IDS } from '../../../schemas/persona-schema.ts'
import { checkSituation, situationIdProblems, SITUATION_LIMITS, toSituation, type LensSpace, type SituationDef } from '../../../schemas/situation-schema.ts'
import { quote, tooMany } from '../../../schemas/unknown-keys.ts'
import { readBytes } from './home-file.ts'
import { TABLE_APP_IDS } from './tables/index.ts'
import { userDir } from './user-dir.ts'

export { isDay, situationBadge, situationTextProblem } from '../../../schemas/situation-schema.ts'

export const SITUATIONS_DIR = 'situations' // 사용자 폴더 아래의 이름

// 잘못 적으면(상대 경로 · 빈 값) 던진다 — 몰래 기본 자리로 돌아가지 않게
export function situationsDirOf(raw: string | undefined, home = homedir()): string {
  if (raw === undefined) return join(userDir(home), SITUATIONS_DIR)
  if (!raw || !isAbsolute(raw)) throw new Error('MADELEINE_SITUATIONS_DIR는 절대 경로여야 한다')
  return resolve(raw)
}

// 화면 밖(API · schema:check)에서 견주는 이름 공간
export const LENS_SPACE: LensSpace = { apps: TABLE_APP_IDS, personas: PERSONA_IDS }

// seen = 그 파일의 지문. 고칠 때 그사이 바뀌었는지 견준다
export type SituationSeen = SituationDef & { seen: string }
export type SituationRead = { situations: SituationSeen[]; problems: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// 상황 하나의 까닭 (고친 글을 쓰기 전에)
export const situationProblems = (raw: unknown, id: string): string[] => checkSituation(raw, `${id}.json`, LENS_SPACE)
// 상황 하나만 읽는다. raw = 파일의 날것 (고칠 때 여기서 시작한다). 지운 것도 준다 — def.deleted로 가른다
export type SituationOne = { raw: Record<string, unknown>; def: SituationDef; seen: string }
export function openSituation(dir: string, id: string): SituationOne | 'none' | 'bad' {
  if (situationIdProblems(id, LENS_SPACE).length) return 'none' // 파일 이름이 되므로 꼴부터
  const read = readBytes(join(dir, `${id}.json`), SITUATION_LIMITS.bytes)
  if (read === null) return 'none'
  if ('why' in read) return 'bad'
  try {
    const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(read.bytes))
    if (!isObj(raw) || raw.id !== id || situationProblems(raw, id).length) return 'bad'
    return { raw, def: toSituation(raw), seen: read.print }
  } catch {
    return 'bad'
  }
}
// 없거나 · 지웠거나 · 틀렸으면 null
export function readSituation(dir: string, id: string): SituationOne | null {
  const one = openSituation(dir, id)
  return typeof one === 'string' || one.def.deleted !== undefined ? null : one
}
// 상황 폴더의 모든 .json — 틀린 것 · 지운 것 · 100개를 넘은 것까지. 읽기와 "100개까지"가 같은 것을 센다 (docs/security/security-situations.md SI20)
export const situationNames = (dir: string): string[] => readdirSync(dir).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort()

// dir = 절대 경로. 없으면 빈 목록. 잘못 적으면(상대 경로 · 빈 값) 던진다 — 몰래 다른 자리를 읽지 않게
export function readSituations(dir: string, space: LensSpace = LENS_SPACE): SituationRead {
  if (!dir || !isAbsolute(dir)) throw new Error('상황 폴더는 절대 경로여야 한다')
  const problems: string[] = []
  try {
    const st = lstatSync(dir)
    if (st.isSymbolicLink()) return { situations: [], problems: ['상황 폴더가 연결(심볼릭 링크)이다 — 읽지 않는다'] }
    if (!st.isDirectory()) return { situations: [], problems: ['상황 폴더 자리에 폴더가 아닌 것이 있다'] }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' ? { situations: [], problems: [] } : { situations: [], problems: [`상황 폴더를 열지 못했다 (${code ?? '까닭 모름'})`] }
  }
  let names: string[]
  try {
    names = situationNames(dir)
  } catch (e) {
    return { situations: [], problems: [`상황 폴더를 열지 못했다 (${(e as NodeJS.ErrnoException).code ?? '까닭 모름'})`] }
  }
  const many = tooMany(names.length, SITUATION_LIMITS.files)
  if (many) problems.push(`상황 파일 ${many} — 이름 차례로 앞의 것만 읽었다`)

  // 1. 파일 이름 = id. 꼴을 지난 이름만 연다 (이름 공간 검사는 글을 읽은 뒤 id로)
  const files: { name: string; id: string }[] = []
  for (const name of names.slice(0, SITUATION_LIMITS.files)) {
    const id = name.slice(0, -'.json'.length)
    const why = situationIdProblems(id, { apps: [], personas: [] })
    if (why.length) problems.push(`${quote(name)}: 읽지 않는다 — 파일 이름은 <상황 id>.json (${why[0].replace(/^id /, '')})`)
    else files.push({ name, id })
  }
  const own = files.map((f) => f.id)

  // 2. 읽고 검사한다
  const situations: SituationSeen[] = []
  for (const { name, id } of files) {
    const read = readBytes(join(dir, name), SITUATION_LIMITS.bytes)
    if (read === null) continue // 읽는 사이에 없어짐
    if ('why' in read) {
      problems.push(`${name}: ${read.why}`)
      continue
    }
    let raw: unknown
    try {
      raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(read.bytes))
    } catch (e) {
      const line = /\(line (\d+) column \d+\)/.exec(String(e))?.[1]
      problems.push(e instanceof TypeError ? `${name}: UTF-8 글이 아니다` : `${name}: JSON이 아니다${line ? ` (${line}번째 줄 근처)` : ''}. 쉼표 · 따옴표 · 괄호를 본다`)
      continue
    }
    const bad = checkSituation(raw, name, space, own)
    if (isObj(raw) && typeof raw.id === 'string' && raw.id !== id) bad.push(`${name}: id ${quote(raw.id)}가 파일 이름과 다르다 — "${id}"여야 한다`)
    if (bad.length) problems.push(...bad)
    else situations.push({ ...toSituation(raw as Record<string, unknown>), seen: read.print })
  }
  return { situations, problems }
}
