// 나만 읽고 쓰는 폴더와 파일을 만든다. 링크는 따라가지 않고, 있는 파일은 덮지 않는다
import { closeSync, constants, fchmodSync, fsyncSync, lstatSync, mkdirSync, openSync, writeSync } from 'node:fs'

export const isWin = (os: NodeJS.Platform) => os === 'win32'
export const me = () => process.getuid?.()

// 자리 하나: 없으면 0700으로 만들고, 링크 · 폴더 아님 · (맥) 주인이 다르면 거절
export function ensureDir(dir: string, os: NodeJS.Platform): 'ok' | 'link' | 'notdir' | 'owner' | 'failed' {
  try {
    const st = lstatSync(dir)
    if (st.isSymbolicLink()) return 'link'
    if (!st.isDirectory()) return 'notdir'
    if (!isWin(os) && st.uid !== me()) return 'owner'
    return 'ok'
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return 'failed'
  }
  try {
    mkdirSync(dir, { mode: 0o700 })
    return 'ok'
  } catch {
    return 'failed'
  }
}

// 새 파일 하나를 0600으로 (있으면 실패 · 링크를 따라가지 않음) — 쓰고 fsync
export function writeExclusive(path: string, data: Buffer | string, os: NodeJS.Platform): void {
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600)
  try {
    if (!isWin(os)) fchmodSync(fd, 0o600)
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data
    let off = 0
    while (off < buf.length) off += writeSync(fd, buf, off, buf.length - off)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}
