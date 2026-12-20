// 자료 폴더는 한 번에 한 프로그램만 연다. 둘이 함께 열면 둘째가 쓴 것이 조용히 사라진다 (docs/security/security-embedded-db.md E1).
// 자물쇠는 SQLite 파일의 잠금 = 운영체제의 파일 잠금이다. 쥔 프로그램이 어떻게 끝나든 운영체제가 푼다 —
// 남은 잠금을 알아보는 일도, 프로세스 번호가 다시 쓰였는지 볼 일도 없다. 번호는 다른 파일에 적고 알리는 글에만 쓴다.
// 잠금 파일은 지우지 않고, fs로 열거나 읽지 않는다: 같은 프로세스가 그 파일을 열었다 닫기만 해도 잠금이 풀린다
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { DbStop } from './db-stop.ts'

const BUSY = 5 // SQLITE_BUSY
const held = new Map<string, DatabaseSync>() // 쥐고 있는 동안 손잡이가 치워지지 않게

export const lockFiles = (dir: string) => ({ lock: `${dir}.lock`, pid: `${dir}.lock.pid` })

function holderOf(file: string): string {
  try {
    const pid = readFileSync(file, 'utf8').trim()
    return /^\d{1,10}$/.test(pid) ? ` (프로세스 ${pid})` : ''
  } catch {
    return ''
  }
}

// SQLite가 파일을 만들기 전에 0600으로 만들어 둔다 — 곁에 생기는 -journal도 이 파일의 권한을 따른다.
// 여는 것은 파일이 없을 때뿐이라(wx) 쥐고 있는 잠금을 풀 일이 없다
function ownFile(lock: string) {
  try {
    writeFileSync(lock, '', { mode: 0o600, flag: 'wx' })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    if (process.platform !== 'win32') for (const f of [lock, `${lock}-journal`]) if (existsSync(f)) chmodSync(f, 0o600) // 앞의 판이 만든 것
  }
}

// 쥐지 못하면 던진다. 돌려주는 것은 푸는 함수
export function lockDir(dir: string): () => void {
  const { lock, pid } = lockFiles(dir)
  ownFile(lock)
  const db = new DatabaseSync(lock, { timeout: 0 })
  try {
    db.exec('BEGIN EXCLUSIVE')
  } catch (e) {
    db.close()
    if ((e as { errcode?: number }).errcode !== BUSY) throw e
    throw new DbStop(`내장 DB가 이미 켜져 있다${holderOf(pid)}: ${dir} → 그 프로그램을 끈 뒤 다시 켠다. 방금 껐으면 몇 초 뒤 다시 켠다. ${lock} 파일은 지우지 않는다 (지우면 둘이 함께 열려 자료가 사라진다)`)
  }
  held.set(dir, db)
  const unlock = () => {
    try {
      rmSync(pid, { force: true })
    } catch {
      // 번호는 알리는 글에만 쓴다 — 못 지워도 잠금은 푼다
    }
    held.delete(dir)
    db.close()
  }
  try {
    rmSync(pid, { force: true })
    writeFileSync(pid, `${process.pid}\n`, { mode: 0o600, flag: 'wx' })
  } catch (e) {
    unlock()
    throw e
  }
  return unlock
}
