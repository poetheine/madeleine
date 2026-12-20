// 내장 DB를 백업에서 되돌린다 (docs/security/security-public-start.md ST9 ~ ST11). 명령은 ../scripts/restore.ts.
// 지금 자료는 지우지 않고 <폴더>.before-restore-<때>로 남긴다. 차례: 자물쇠 → 곁(<폴더>.restoring)에 풀기 → 열어 판 보기 → 지금 폴더의 이름 바꾸기 → 새 폴더를 제자리로.
// 어디서 끊겨도 지금 자료는 한 곳에 온전하다. 이름을 바꾸는 둘 사이에서 끊기면 다음에 켤 때 남긴 폴더를 알려 준다 (embedded.ts stopIfLost)
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, rmdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { prepareBackupDir } from '../scripts/backup-perms.ts'
import { DbStop, stopOf } from './db-stop.ts'
import { lockDir } from './dir-lock.ts'
import { BACKUP_NAME, backupsIn, freshBeside, kindAt, KEPT, lookAt, MIGRATIONS, nextOf, removeHalf, settle } from './embedded.ts'
import { moveDir } from './file-moves.ts'

const UNPACKED_MAX = 2 ** 31 - 1 // 2GB

export type Backup = { name: string; at: Date; before: string; size: number }

// 새것부터. 우리 백업 폴더의, 우리가 지은 이름의 보통 파일만
export const backupsOf = (dir: string): Backup[] =>
  backupsIn(`${dir}-backups`)
    .reverse()
    .map((name) => {
      const [day, time] = name.split('Z')[0].split('T')
      const [h, m, s, ms] = time.split('-')
      return { name, at: new Date(`${day}T${h}:${m}:${s}.${ms}Z`), before: BACKUP_NAME.exec(name)![1], size: statSync(join(`${dir}-backups`, name)).size }
    })

// 돌려주는 것: 남긴 폴더 (지금 자료가 없었으면 null). migrations · between은 시험이 바꿔 끼운다
export async function restoreBackup(where: string, name: string, { migrations = MIGRATIONS, between = () => {} } = {}): Promise<string | null> {
  let unlock: (() => void) | undefined
  let half: string | undefined
  try {
    const dir = settle(where)
    unlock = lockDir(dir)
    if (!backupsIn(`${dir}-backups`).includes(name)) throw new DbStop('목록에 없는 백업이다')
    const now = lookAt(dir)
    const beside = `${dir}.restoring`
    freshBeside(beside) // 남의 것이 있으면 던진다
    half = beside // 이제부터 우리 것이라 끝에 치워도 된다
    // tar 명령이 아니라 PGlite가 푼다: 폴더 밖에 쓰지 않고 링크를 만들지 않는다
    // 압축은 여기서 푼다: PGlite에 맡기면 깨진 파일의 오류가 잡을 수 없는 곳에서 난다. 통째로 메모리에 들므로 크기에 한도를 둔다
    const tar = gunzipSync(readFileSync(join(`${dir}-backups`, name)), { maxOutputLength: UNPACKED_MAX })
    if (tar.toString('latin1', 257, 262) !== 'ustar') throw new DbStop('백업에 자료가 없다')
    const pg = await PGlite.create({ dataDir: half, loadDataDir: new File([tar], 'backup.tar', { type: 'application/x-tar' }) })
    try {
      await nextOf(pg, migrations)
    } finally {
      await pg.close()
    }
    if (lookAt(half) !== 'ours') throw new DbStop('백업에 자료가 없다')
    prepareBackupDir(half)
    const kept = now === 'ours' ? `${dir}${KEPT}${new Date().toISOString().replace(/[:.]/g, '-')}` : null
    if (kept) {
      prepareBackupDir(dir)
      await moveDir(dir, kept)
    } else if (kindAt(dir)) rmdirSync(dir) // 빈 폴더다
    between()
    try {
      await moveDir(half, dir)
    } catch (e) {
      if (kept)
        await moveDir(kept, dir).catch((e) => {
          throw stopOf(`되돌리다 멈췄다. 앞의 자료는 온전하다: ${kept} → 이름을 원래대로 바꾼다`, e)
        })
      throw e
    }
    half = undefined
    return kept
  } catch (e) {
    throw stopOf('되돌리지 못했다. 지금 자료는 그대로다', e)
  } finally {
    if (half && unlock) clean(half)
    unlock?.()
  }
}

// 치우지 못해도 까닭을 덮지 않는다 — 다음 되돌리기가 치운다
function clean(half: string) {
  try {
    removeHalf(half)
  } catch {
    // 위
  }
}
