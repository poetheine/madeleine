// pnpm db:backup: pg_dump로 neurolens 백업 → gliam/out/backup/neurolens-<시각>.dump (git 밖). 마이그레이션 전에 돌린다
// 접속 정보는 .env.local의 PG* 환경 변수를 pg_dump가 그대로 읽는다
import './only-postgres.ts'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lockBackupFile, prepareBackupDir } from './backup-perms.ts'
import { timeText } from './done.ts'

// pg_dump 자리 (두 OS에서 다 돌게):
//   PG_BIN 환경 변수가 있으면 그 폴더만 본다 → 없으면 PATH → 없으면 OS마다 아는 자리
// 실행 파일 이름의 .exe는 Windows에서만 붙인다
const isWin = process.platform === 'win32'
const binName = `pg_dump${isWin ? '.exe' : ''}`
const knownBins = isWin
  ? ['C:\\Program Files\\PostgreSQL\\18\\bin']
  : ['/usr/local/opt/postgresql@18/bin', '/opt/homebrew/opt/postgresql@18/bin'] // 맥 Homebrew: Intel 자리 · Apple 칩 자리
const inDir = (dir: string) => {
  const f = path.join(dir, binName)
  return existsSync(f) ? f : null
}
const pathDirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
const looked: string[] = [] // 못 찾았을 때 어디를 봤는지 적기 위해
let pgDump: string | null = null
if (process.env.PG_BIN) {
  looked.push(`PG_BIN=${process.env.PG_BIN}`)
  pgDump = inDir(process.env.PG_BIN)
} else {
  for (const dir of pathDirs) {
    pgDump = inDir(dir)
    if (pgDump) break
  }
  if (!pgDump) {
    looked.push(`PATH의 ${pathDirs.length}곳`)
    for (const dir of knownBins) {
      looked.push(dir)
      pgDump = inDir(dir)
      if (pgDump) break
    }
  }
}
if (!pgDump) {
  console.error(`db:backup: ${binName}을 찾지 못했다 — 본 자리: ${looked.join(' · ')}`)
  console.error(`db:backup: PostgreSQL bin 폴더를 PG_BIN 환경 변수에 넣거나 ${binName}을 PATH에 둔다`)
  process.exit(1)
}

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'out', 'backup')
prepareBackupDir(dir) // 폴더 0700 (S19) — 이미 있어도 맞춘다
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')
const file = path.join(dir, `neurolens-${stamp}.dump`)
// PGCLIENTENCODING=UTF8: 한국어 콘솔 기본(UHC)이면 서버가 utf8_and_uhc.dll을 부르는데, Windows의 앱 제어 정책이 그 DLL을 막을 수 있다
const r = spawnSync(pgDump, ['--format=custom', `--file=${file}`], {
  stdio: 'inherit',
  env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
})
if (r.status !== 0) process.exit(r.status ?? 1)
lockBackupFile(file) // 덤프 0600 (S19) — 맥 · 리눅스에서 실패하면 오류로 멈춘다
console.log(`백업: ${file}`)
console.log('상황의 이름 · 홈 · 문서는 자료 폴더에 있다. 따로 복사한다')
console.log(`백업을 마쳤다: ${timeText(new Date())}`)
