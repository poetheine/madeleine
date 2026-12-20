// db:backup의 권한 정하기 (보안 S19 · G6, docs/security/security-services-db.md): 덤프 파일 0600 · 폴더 0700
// backup.ts에서 떼어 둔 까닭: backup.ts는 불러오기만 해도 pg_dump를 돌리므로, 시험은 이 파일만 부른다
// (apps/core/test/services-backup.test.ts — 세션 임시 폴더에서만, out/backup은 건드리지 않음)
import { chmodSync, mkdirSync } from 'node:fs'

export const BACKUP_DIR_MODE = 0o700
export const BACKUP_FILE_MODE = 0o600

// Windows에서는 chmod가 읽기 전용 표시만 바꿀 뿐 뜻이 없다 — 실패해도 멈추지 않고 넘어간다.
// 맥 · 리눅스에서는 chmod 실패를 그대로 던진다 (덤프가 남에게 읽히는 채로 남지 않게)
function setMode(target: string, mode: number, platform: NodeJS.Platform): void {
  try {
    chmodSync(target, mode)
  } catch (e) {
    if (platform === 'win32') return
    throw e
  }
}

// 백업 폴더를 만들고(만들 때 0700) 이미 있던 폴더도 0700으로 맞춘다.
// mkdirSync의 mode는 umask를 거치고 이미 있는 폴더에는 걸리지 않으므로, 늘 chmod를 한 번 더 한다
export function prepareBackupDir(dir: string, platform: NodeJS.Platform = process.platform): void {
  mkdirSync(dir, { recursive: true, mode: BACKUP_DIR_MODE })
  setMode(dir, BACKUP_DIR_MODE, platform)
}

// pg_dump가 끝난 덤프 파일을 0600으로
export function lockBackupFile(file: string, platform: NodeJS.Platform = process.platform): void {
  setMode(file, BACKUP_FILE_MODE, platform)
}
