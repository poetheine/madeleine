// 어느 DB를 여나 (docs/spec/spec-embedded-db.md · docs/security/security-embedded-db.md E3 ~ E5 · E7 · E10). API와 명령은 이 함수로만 연다.
// 고르는 것은 켤 때 한 번이다. 붙지 못했다고 다른 쪽으로 물러나지 않는다 — 빈 내장 DB가 대신 열리면 자료가 모두 사라진 것처럼 보인다
import { homedir } from 'node:os'
import { isAbsolute, join, parse, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connect, type Db } from './client.ts'
import { dbKindOf } from './db-choice.ts'
import { DbStop } from './db-stop.ts'
import { DEFAULT_DB } from './db-kind.ts'
import { readEnv, type Env } from './env.ts'
import { canonical, guardedDirs, inCloud, inUserFolder, within } from './places.ts'
import { claimUserDir, userDir } from './user-dir.ts'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

type Site = 'author' | 'team'
export type DbPlace = { kind: 'postgres' } | { kind: 'embedded'; dir: string; notice: string | null }

// 어느 DB이고 어디인가. 파일을 만들지 않는다 — 안 되는 자리는 여기서, 폴더가 생기기 전에 멈춘다
export function dbPlaceOf(env: Env, site: Site, { fallback = DEFAULT_DB, home = homedir(), root = ROOT, platform = process.platform as string } = {}): DbPlace {
  if (dbKindOf(readEnv(env, 'DB'), fallback) === 'postgres') return { kind: 'postgres' }
  const raw = readEnv(env, 'DB_DIR')
  if (raw !== undefined && !isAbsolute(raw)) throw new DbStop('MADELEINE_DB_DIR는 절대 경로여야 한다')
  // PostgreSQL을 쓰는 저장소에서 남은 환경 변수 하나로 빈 DB가 열리지 않게 (E3)
  if (fallback === 'postgres') {
    if (site !== 'team') throw new DbStop('쓰는 사이트는 내장 DB로 켜지 않는다: 이 저장소의 자료는 PostgreSQL에 있다 → MADELEINE_DB를 지운다')
    if (raw === undefined) throw new DbStop('이 저장소에서 내장 DB를 켜려면 MADELEINE_DB_DIR도 준다 (내 자료 폴더와 저장소 밖의 절대 경로)')
    if (inUserFolder(raw, home, '', env)) throw new DbStop('MADELEINE_DB_DIR가 내 자료 폴더 안이다 → 다른 자리를 준다')
  }
  // 자리를 하나 주어도 두 사이트는 다른 폴더를 쓴다 — 개발 사이트의 쓰기를 푼 까닭이 이것이다 (docs/security/security-public-start.md 7-2절 2).
  // 기본값이 postgres인 저장소에서는 내장 DB를 여는 것이 개발 사이트뿐이라 준 자리 그대로다
  const given = raw === undefined ? join(userDir(home, env), 'db') : resolve(raw)
  const dir = site === 'team' && fallback === 'embedded' ? `${given}-dev` : given
  for (const d of new Set([given, dir])) {
    const at = canonical(d)
    if ([parse(d).root, home, ...guardedDirs(home, env)].some((p) => canonical(p) === at)) throw new DbStop(`내장 DB를 둘 수 없는 자리다: ${d} → 그 안의 빈 폴더를 준다`)
    if (within(d, root)) throw new DbStop(`내장 DB를 저장소 안에 두지 않는다: ${d}`)
    if (inCloud(d, home)) throw new DbStop(`다른 컴퓨터로 올라가는 폴더에는 내장 DB를 두지 않는다 (자료가 깨진다): ${d}`)
  }
  const maybe = platform === 'darwin' && ['Desktop', 'Documents'].some((p) => within(dir, join(home, p)))
  return { kind: 'embedded', dir, notice: maybe ? '내장 DB가 Desktop · Documents 안에 있다. iCloud가 이 폴더를 올리도록 켜 두었으면 자료가 깨질 수 있다' : null }
}

// embedded = 내장 DB일 때만. close는 하던 것을 마치고 닫는다
export type OpenDb = { db: Db; close: () => Promise<void>; embedded: { dir: string; made: boolean } | null }

export async function openDb(site: Site, { readOnly = false, say = (line: string) => console.log(line) } = {}): Promise<OpenDb> {
  const place = dbPlaceOf(process.env, site)
  if (place.kind === 'postgres') {
    const { sql, db } = connect({ readOnly })
    claimUserDir() // 홈 카드는 여기에 쓴다
    return { db, close: () => sql.end(), embedded: null }
  }
  claimUserDir() // 자료 폴더에 무엇이든 쓰기 전에 — DB를 다른 곳에 두어도
  if (place.notice) say(place.notice)
  const { openEmbedded } = await import('./embedded.ts') // 고른 때만 — PostgreSQL을 쓰는 API가 WASM을 읽지 않게
  const { db, close, dir, made } = await openEmbedded(place.dir, { readOnly, say, restore: site === 'team' ? 'pnpm restore --dev' : 'pnpm restore' })
  return { db, close, embedded: { dir, made } }
}
