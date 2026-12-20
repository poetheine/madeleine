// 상황 정의 파일 읽기 (docs/plan/plan-route-rule.md 5-7절 · 정할 것 5, 이슈 #96 걸음 5). 꼴과 검사는 schemas/situation-schema.ts
// 자리는 사용자 폴더의 situations/<id>.json으로 정했지만, 이 함수는 부르는 쪽이 준 폴더만 읽는다 — 기본 자리를 짓지 않는다.
// 화면 · API · schema:check에는 아직 잇지 않는다 (읽어 들이는 길은 보류 55를 꺼낼 때).
// 읽기만 한다: 폴더도 파일도 만들지 않는다. 연결 파일 · 보통 파일이 아닌 것 · 큰 파일은 읽지 않는다 (홈 카드 파일과 같은 읽기).
// 까닭 글에는 경로 · 파일의 글을 통째로 싣지 않는다 — 파일 이름(꼴을 지난 것만 그대로)과 짧게 자른 값만
import { lstatSync, readdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { checkSituation, situationIdProblems, SITUATION_LIMITS, toSituation, type LensSpace, type SituationDef } from '../../../schemas/situation-schema.ts'
import { quote, tooMany } from '../../../schemas/unknown-keys.ts'
import { readBytes } from './home-file.ts'

export const SITUATIONS_DIR = 'situations' // 사용자 폴더 아래의 이름

export type SituationRead = { situations: SituationDef[]; problems: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// dir = 절대 경로. 없으면 빈 목록. 잘못 적으면(상대 경로 · 빈 값) 던진다 — 몰래 다른 자리를 읽지 않게
export function readSituations(dir: string, space: LensSpace): SituationRead {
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
    names = readdirSync(dir).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort()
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
  const situations: SituationDef[] = []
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
    else situations.push(toSituation(raw as Record<string, unknown>))
  }
  return { situations, problems }
}
