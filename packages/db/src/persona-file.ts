// 사용자가 만든 페르소나의 파일 읽기 (이슈 #21 걸음 1, docs/security/security-persona-create.md PC2 · PC5 · PC7). 꼴과 검사는 schemas/my-persona-schema.ts
// 자리는 사용자 폴더의 personas/<id>.json (personasDirOf). readPersonas는 부르는 쪽이 준 폴더만 읽는다. API(apps/core-api/src/personas.ts)와 pnpm schema:check가 함께 쓴다
// 까닭 글에는 꼴이 맞는 id와 칸의 자리까지만 싣는다. 꼴이 틀린 파일은 이름을 적지 않고 몇 개인지만
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { checkMyPersona, isAppPersona, isMyPersonaId, MY_PERSONA_LIMITS, toMyPersona, type MyPersonaDef } from '../../../schemas/my-persona-schema.ts'
import { lookFolder, readJson } from './json-folder.ts'
import { userDir } from './user-dir.ts'

export const PERSONAS_DIR = 'personas' // 사용자 폴더 아래의 이름

// 잘못 적으면(상대 경로 · 빈 값) 던진다 — 몰래 기본 자리로 돌아가지 않게
export function personasDirOf(raw: string | undefined, home = homedir()): string {
  if (raw === undefined) return join(userDir(home), PERSONAS_DIR)
  if (!raw || !isAbsolute(raw)) throw new Error('MADELEINE_PERSONAS_DIR는 절대 경로여야 한다')
  return resolve(raw)
}

// personas에는 지운 것도 든다 — deleted로 가른다. wrong = 틀린 파일의 수 (까닭의 수와 다를 수 있다)
// seen = 그 파일의 지문. 고칠 때 그사이 바뀌었는지 견준다
export type PersonaRead = { personas: (MyPersonaDef & { seen: string })[]; wrong: number; problems: string[] }

export function readPersonas(dir: string): PersonaRead {
  const { names, problems } = lookFolder(dir, '페르소나', MY_PERSONA_LIMITS.files)
  const ids = names.map((n) => n.slice(0, -'.json'.length)).filter(isMyPersonaId)
  const odd = names.length - ids.length
  if (odd) problems.push(`이름이 틀린 파일 ${odd}개는 읽지 않았다 — 파일 이름은 p- + 소문자나 숫자 여덟 자.json`)
  let wrong = odd
  const personas: PersonaRead['personas'] = []
  for (const id of ids) {
    const read = readJson(join(dir, `${id}.json`), MY_PERSONA_LIMITS.bytes)
    if (read === null) continue // 읽는 사이에 없어짐
    const why = 'why' in read ? [read.why] : checkMyPersona(read.raw, id)
    if (why.length) {
      wrong++
      problems.push(`${id}.json: ${why.join(' / ')}`)
    } else {
      const { raw, print } = read as { raw: Record<string, unknown>; print: string }
      personas.push({ ...toMyPersona(raw), seen: print })
    }
  }
  return { personas, wrong, problems }
}

// 하나의 까닭 (고친 글을 쓰기 전에)
export const personaProblems = (raw: unknown, id: string): string[] => checkMyPersona(raw, id)
// 하나만 읽는다. raw = 파일의 날것 (고칠 때 여기서 시작한다). 지운 것도 준다 — def.deleted로 가른다
export type PersonaOne = { raw: Record<string, unknown>; def: MyPersonaDef; seen: string }
export function openPersona(dir: string, id: string): PersonaOne | 'none' | 'bad' {
  if (!isMyPersonaId(id)) return 'none' // 파일 이름이 되므로 꼴부터
  const read = readJson(join(dir, `${id}.json`), MY_PERSONA_LIMITS.bytes)
  if (read === null) return 'none'
  if ('why' in read || personaProblems(read.raw, id).length) return 'bad'
  const raw = read.raw as Record<string, unknown>
  return { raw, def: toMyPersona(raw), seen: read.print }
}

// 지금 있는(읽히고 지우지 않은) 만든 페르소나의 id. dir = null이면 만든 것이 없는 사이트
export const livePersonaIds = (dir: string | null): string[] => (dir === null ? [] : readPersonas(dir).personas.flatMap((p) => (p.deleted === undefined ? [p.id] : [])))

// 지금 있는 페르소나인가: 앱에 들었거나, 읽히고 지우지 않은 것 (PC7의 셋째 물음). 새로 만들거나 파일에 쓸 자리를 볼 때만 — 저장된 값은 isPersonaId로 본다
export const isLivePersona = (dir: string | null, id: unknown): boolean =>
  isAppPersona(id) || (isMyPersonaId(id) && livePersonaIds(dir).includes(id))
