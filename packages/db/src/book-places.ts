// 책이 사는 자리 둘 (이슈 #162 둘째 덩이, docs/security/security-first-book.md FB1 · FB2 · FB20). 짓는 곳은 여기 하나 — 책 읽기(writing.ts)와 세트의 막이(apps/gliam/api/sets.ts)가 함께 쓴다.
// Spring = 자료 폴더의 writing/. 앱이 만들고 줄을 더한다 · 원고 폴더 = 사용자의 것. 책이나 파일을 만들지 않고, 화면에서 고친 것을 확인하고 적을 때만 그 책의 매니페스트 하나를 바꾼다 (apps/gliam/api/make/write-back.ts).
// 원고 폴더는 환경 변수 MADELEINE_WRITING_ROOT → (공개판) 자료 폴더 config.json의 writing → (이 저장소) 저장소 옆의 writing 차례로 고른다
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DbStop } from './db-stop.ts'
import { readEnv, type Env } from './env.ts'
import { guardedDirs, overlaps } from './places.ts'
import { configOf, lookUserDir, userDir } from './user-dir.ts'
import { PUBLIC } from './user-folder.ts'

export type PlaceName = 'shelf' | 'given'
export type GivenFrom = 'env' | 'config' | 'beside'
export type BookPlaces = { shelf: string; given: string | null; from: GivenFrom | null }
export const SHELF_NAME = PUBLIC ? '자료 폴더' : 'Spring' // 사람이 읽는 글에서. 받은 사람의 판은 안내 글과 같은 말로
export const FROM_TEXT: Record<GivenFrom, string> = { env: '환경 변수에서', config: '설정에서', beside: '저장소 옆' }

// 문서 서버로 읽게 지은 책의 자리 (이슈 #217): <자료 폴더>/docs-books/<책>/<desk · draft>. 짓고 내주는 것은 apps/docs-server, 있나만 보는 것은 apps/gliam/api/books.ts
export const BOOKS_FOLDER = 'docs-books'

const HERE = dirname(fileURLToPath(import.meta.url))

// 적은 값을 자리로. 켤 때 멈춘다 — 조용히 다른 폴더를 읽지 않게. 글에 값을 싣지 않는다
function givenAt(raw: string, what: string, home: string, env: Env): string {
  const stop = (why: string) => new DbStop(`${what}: ${why}`)
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) throw stop('쓸 수 없는 글자가 있다 → 폴더 사이를 /로 적거나 \\\\로 두 번 적는다')
  if (/^[\\/]{2}/.test(raw)) throw stop('네트워크 폴더는 받지 않는다 (답이 없으면 앱이 함께 멈춘다)')
  const path = raw === '~' ? home : raw.startsWith('~/') ? join(home, raw.slice(2)) : raw
  if (!isAbsolute(path)) throw stop('절대 경로나 ~/로 시작하는 경로여야 한다')
  const dir = resolve(path)
  if (guardedDirs(home, env).some((own) => overlaps(dir, own))) throw stop(`앱의 자료 폴더와 겹친다 → 그 밖의 폴더를 적는다. 앱이 만든 책(${SHELF_NAME})은 적지 않아도 읽는다`)
  return dir
}

export function bookPlacesOf(home = homedir(), env: Env = process.env, { own = PUBLIC, root }: { own?: boolean; root?: string } = {}): BookPlaces {
  const mine = userDir(home, env, { own, root })
  const shelf = join(mine, 'writing')
  const given = readEnv(env, 'WRITING_ROOT')
  if (given) return { shelf, given: givenAt(given, '환경 변수 MADELEINE_WRITING_ROOT', home, env), from: 'env' } // 빈 글은 안 준 것이다
  if (!own) return { shelf, given: resolve(root ?? join(HERE, '../../..'), '..', 'writing'), from: 'beside' }
  const set = lookUserDir(mine) === 'none' ? undefined : configOf(mine).writing
  if (set === undefined) return { shelf, given: null, from: null }
  if (!set) throw new DbStop('config.json의 writing: 비어 있다 → 폴더의 경로를 적거나 그 칸을 지운다')
  return { shelf, given: givenAt(set, 'config.json의 writing', home, env), from: 'config' }
}

// 켤 때 한 번 읽어 이 프로세스의 모든 곳이 같은 값을 쓴다
let now: BookPlaces | undefined
export const bookPlaces = (): BookPlaces => (now ??= bookPlacesOf())

// 세트를 둘 수 없는 자리. 폴더가 아직 없어도 빼지 않는다
export const manuscriptRoots = ({ shelf, given }: BookPlaces): string[] => [...(given === null ? [] : [given]), shelf]
