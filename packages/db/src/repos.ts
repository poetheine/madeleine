// 저장소의 이름은 소스가 아니라 이 PC의 설정 파일에 (이슈 #45, docs/design/design-rename-madeleine.md 7-1절 라). API와 이슈 확인 스크립트가 함께 읽는다.
// 꼴: {"product": "<계정>/<저장소>", "company": "<계정>/<저장소>"} — 비밀이 아니다. 이름은 이슈 주소와 GitHub에 묻는 길이 되므로 꼴이 하나라도 다르면 통째로 쓰지 않는다 (기본값 없음)
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs'

export const REPOS_FILE = 'repos.json'
const WORDS = ['product', 'company'] as const
export type Repos = Record<(typeof WORDS)[number], string>
export type ReposRead = { ok: true; repos: Repos } | { ok: false; missing: boolean; why: string }

const MAX = 4 * 1024
const NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/

export function parseRepos(text: string): Repos | null {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v) || Object.keys(v).length !== WORDS.length) return null
  const { product, company } = v as Record<string, unknown>
  const ok = (x: unknown): x is string => typeof x === 'string' && NAME.test(x)
  return ok(product) && ok(company) ? { product, company } : null
}

const BAD: ReposRead = { ok: false, missing: false, why: `저장소 이름 설정(${REPOS_FILE})의 꼴이 틀렸다. 계정/저장소 둘을 적는다` }

// 까닭에는 경로도 파일의 글도 싣지 않는다
export function readRepos(file: string): ReposRead {
  let fd: number
  try {
    fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT'
      ? { ok: false, missing: true, why: `저장소 이름 설정(${REPOS_FILE})이 없다` }
      : { ok: false, missing: false, why: `저장소 이름 설정(${REPOS_FILE})을 열 수 없다 (링크이거나 권한이 없다)` }
  }
  try {
    const st = fstatSync(fd)
    const repos = st.isFile() && st.size <= MAX ? parseRepos(readFileSync(fd, 'utf8')) : null
    return repos ? { ok: true, repos } : BAD
  } catch {
    return BAD
  } finally {
    closeSync(fd)
  }
}
