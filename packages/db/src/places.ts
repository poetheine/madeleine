// 어느 자리가 어느 폴더 안인가 — 개발 사이트가 사용자의 진짜 자료 폴더를 가리키는지(apps/core-api/src/user-folder-guard.ts), 내장 DB를 두어도 되는 자리인지(open.ts)가 함께 쓴다.
// 폴더 이름이 바뀌는 앞뒤로 두 이름을 다 막는다 (이슈 #45, docs/design/design-rename-madeleine.md 7-1절 나)
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { readEnv, type Env } from './env.ts'
import { GUARDED_FOLDERS } from './user-folder.ts'

// 같은 자리인지 견줄 꼴: 있는 가장 가까운 윗폴더의 실제 길 + 나머지, 소문자로 (폴더가 아직 없거나 대소문자만 달라도 같게 — 맥 · Windows의 파일 시스템)
export function canonical(p: string): string {
  try {
    return realpathSync.native(p).toLowerCase()
  } catch {
    const up = dirname(p)
    return up === p ? p.toLowerCase() : join(canonical(up), basename(p).toLowerCase())
  }
}
// 맨 위 폴더(/)도 다른 것을 품는다
const asTop = (p: string) => (canonical(p).endsWith(sep) ? canonical(p) : canonical(p) + sep)
export const within = (p: string, top: string) => asTop(p).startsWith(asTop(top))
// 같거나 어느 쪽이든 다른 쪽을 품는다
export const overlaps = (a: string, b: string) => within(a, b) || within(b, a)

// 다른 컴퓨터로 올라가는 폴더 (security-embedded-db.md E7): 도는 중에 파일이 바뀌어 DB가 깨지고, 자물쇠는 다른 컴퓨터에 듣지 않는다
const CLOUD = /[\\/](?:dropbox|onedrive|google ?drive)[^\\/]*(?:[\\/]|$)/i
export const inCloud = (dir: string, home: string) => ['Library/Mobile Documents', 'Library/CloudStorage'].some((p) => within(dir, join(home, p))) || CLOUD.test(dir) || CLOUD.test(canonical(dir))

// 막이가 지키는 자료 폴더: 기본 두 이름과 옮긴 자리(MADELEINE_DATA_DIR, user-dir.ts)를 함께 (docs/security/security-public-start.md ST1). 옮긴 자리가 바른지는 따지지 않고 막기만 한다
export function guardedDirs(home = homedir(), env: Env = process.env): string[] {
  const moved = readEnv(env, 'DATA_DIR')
  return [...GUARDED_FOLDERS.map((name) => join(home, name)), ...(moved !== undefined && isAbsolute(moved) ? [resolve(moved)] : [])]
}
// sub를 주면 자료 폴더 안의 그 폴더만 본다
export const inUserFolder = (p: string, home = homedir(), sub = '', env: Env = process.env) => guardedDirs(home, env).some((dir) => within(p, join(dir, sub)))
