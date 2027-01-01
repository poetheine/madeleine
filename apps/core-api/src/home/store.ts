// 내 카드 파일 · 저장 직전의 파일 · 확인 사본 쓰기 (docs/security/security-home-cards.md HC10 ~ HC15 · HC34 ~ HC39). 이 폴더에 쓰는 곳은 여기뿐이다.
// 한 번에 바꿔 쓰기: 같은 폴더의 임시 파일(O_EXCL · O_NOFOLLOW · 0600) → fsync → 지문을 다시 견줌 → 저장 직전의 파일을 남김 → rename (없던 파일이면 link — 그사이 생긴 것을 덮지 않게) → 되읽어 확인.
// 모두 동기 함수다: 읽기부터 rename까지 다른 요청이 끼어들지 못한다 = 프로세스 안의 자물쇠 (HC13). 다른 프로그램은 이 자물쇠를 모른다 —
// 마지막 견줌과 rename 사이의 아주 짧은 틈은 남는다. 까닭은 낱말로만 돌려준다 (경로 · 오류 글을 싣지 않음)
import { randomBytes } from 'node:crypto'
import { chmodSync, closeSync, constants, fsyncSync, linkSync, lstatSync, openSync, readdirSync, renameSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BACKUPS_DIR, bytesPrint, CONFIRMED_DIR, CONFIRMED_MAX, fileText, HOME_FILE_MAX, NO_FILE, printAt, readConfirmed, readHomeFile, type Confirmed } from '@madeleine/db'
import { ensureDir, writeExclusive } from '../common/safe-file.ts'
import type { HomePlace } from './gate.ts'

export const WRITE_REASONS = {
  changed: '그사이 파일이 바뀌었다 — 다시 읽고 고친다',
  'dir-link': '내 카드 폴더가 링크라 화면에서 저장하지 못한다 — 진짜 폴더로 둔다',
  'dir-open': '내 카드 폴더를 다른 사용자가 고칠 수 있어 저장하지 않는다 — 폴더 권한을 좁힌다',
  dir: '내 카드 폴더를 쓸 수 없다',
  backup: '저장 직전의 파일을 남기지 못해 저장하지 않았다',
  write: '파일을 쓰지 못했다 — 있던 파일은 그대로다',
  verify: '쓴 파일이 보낸 것과 다르다 — 다시 읽고 확인한다',
} as const
export type WriteWhy = keyof typeof WRITE_REASONS

// 시험이 사이에 끼어드는 자리
export type Io = { write: typeof writeExclusive; rename: typeof renameSync; link: typeof linkSync; beforeSwap?: (file: string) => void; beforeConfirm?: () => void }
export const REAL_IO: Io = { write: writeExclusive, rename: renameSync, link: linkSync }

const isWin = process.platform === 'win32'

// 폴더의 처지만 본다 (HC11). 없으면 null — 저장할 때 만든다
export function dirProblem(dir: string): WriteWhy | null {
  try {
    const st = lstatSync(dir)
    if (st.isSymbolicLink()) return 'dir-link'
    if (!st.isDirectory() || (!isWin && st.uid !== process.getuid?.())) return 'dir'
    return !isWin && st.mode & 0o022 ? 'dir-open' : null
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : 'dir'
  }
}

// 없으면 0700으로 만들고, tighten이면 읽기가 열려 있던 것을 0700으로 좁힌다
export function readyDir(dir: string, tighten: boolean): WriteWhy | null {
  const why = dirProblem(dir)
  if (why) return why
  if (ensureDir(dir, process.platform) !== 'ok') return 'dir'
  try {
    if (tighten && !isWin && lstatSync(dir).mode & 0o077) chmodSync(dir, 0o700)
  } catch {
    return 'dir'
  }
  return null
}

function drop(p: string) {
  try {
    unlinkSync(p)
  } catch {
    // 이미 없음
  }
}

// 쓰는 도중에 꺼져 남은 임시 파일: 우리 이름 꼴 · 보통 파일 · 한 시간 넘은 것만 치운다
const TMP_RE = /^\.[0-9a-f]{18}\.tmp$/
const TMP_OLD_MS = 3_600_000
function sweep(dir: string) {
  try {
    for (const n of readdirSync(dir)) {
      if (!TMP_RE.test(n)) continue
      const st = lstatSync(join(dir, n))
      if (st.isFile() && Date.now() - st.mtimeMs > TMP_OLD_MS) drop(join(dir, n))
    }
  } catch {
    // 다음 차례에
  }
}

// expect = 읽을 때의 지문. 지금 파일이 그것과 다르면 쓰지 않는다. 상황 파일도 이 함수로 쓴다 (../situation-store.ts)
export function swap(file: string, data: string | Uint8Array, expect: string, max: number, io: Io, keep?: () => WriteWhy | null): WriteWhy | null {
  sweep(dirname(file))
  const tmp = join(dirname(file), `.${randomBytes(9).toString('hex')}.tmp`)
  try {
    try {
      io.write(tmp, typeof data === 'string' ? data : Buffer.from(data), process.platform)
    } catch {
      return 'write'
    }
    io.beforeSwap?.(file)
    if (printAt(file, max) !== expect) return 'changed'
    const kept = keep?.() ?? null
    if (kept) return kept
    if (keep && printAt(file, max) !== expect) return 'changed' // 남기는 사이에 바뀌었나 한 번 더
    try {
      if (expect === NO_FILE) io.link(tmp, file)
      else io.rename(tmp, file)
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === 'EEXIST' ? 'changed' : 'write'
    }
  } finally {
    drop(tmp) // rename했으면 이미 없다
  }
  try {
    const fd = openSync(dirname(file), constants.O_RDONLY)
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
  } catch {
    // 폴더 fsync를 못 하는 파일 시스템 — 파일은 이미 fsync했다
  }
  return printAt(file, max) === bytesPrint(data) ? null : 'verify'
}

// ── 저장 직전의 파일 (HC34 ~ HC39): .backups/<페르소나>-<때>-<무작위>.json, 페르소나마다 최근 20개 ──
// 되살리기는 사람이 파일을 옮겨서 한다 — 목록도 내용도 API로 열지 않고, 답과 터미널에 이름을 싣지 않는다. 확인 사본의 바탕으로 쓰지 않는다
export const BACKUPS_KEEP = 20
const backupRe = (persona: string) => new RegExp(`^${persona}-\\d{8}T\\d{9}Z-[0-9a-f]{8}\\.json$`)

const backupName = (persona: string) => `${persona}-${new Date().toISOString().replace(/[-:.]/g, '')}-${randomBytes(4).toString('hex')}.json`

// 지문을 견준 바로 그 바이트를 남긴다. 못 남기면 저장하지 않는다
function keepBackup(dir: string, persona: string, name: string, expect: string, io: Io): WriteWhy | null {
  const f = readHomeFile(dir, persona)
  const now = f.state === 'ok' ? f : f.state === 'bad' ? f.over : undefined
  if (!now?.bytes || now.print !== expect) return 'changed'
  const at = join(dir, BACKUPS_DIR)
  if (readyDir(at, true)) return 'backup'
  try {
    io.write(join(at, name), Buffer.from(now.bytes), process.platform)
    return null
  } catch {
    drop(join(at, name))
    return 'backup'
  }
}

// 저장이 된 뒤에만. 우리 이름 꼴과 글자 그대로 맞는 보통 파일만 지운다. 실패해도 저장은 된 것이다.
// made = 방금 남긴 것 — 시계가 뒤로 가 이름이 앞서더라도 지우지 않는다
function pruneBackups(dir: string, persona: string, made: string) {
  const at = join(dir, BACKUPS_DIR)
  try {
    const names = readdirSync(at).filter((n) => n !== made && backupRe(persona).test(n)).sort()
    for (const n of names.slice(0, Math.max(0, names.length - (BACKUPS_KEEP - 1)))) if (lstatSync(join(at, n)).isFile()) drop(join(at, n))
  } catch {
    // 다음 차례에
  }
}

// persona는 저장소의 홈 목록에서 고른 것만 (HC10). data = 읽는 쪽의 판정까지 지난 글 (home-edit.ts checkEdited), 또는 되돌릴 앞 바이트
export function writeHome(place: HomePlace, persona: string, data: string | Uint8Array, expect: string, io: Io = REAL_IO): WriteWhy | null {
  if (place.own && ensureDir(dirname(place.dir), process.platform) !== 'ok') return 'dir' // .gliam — 없으면 만들기만 하고 권한은 바꾸지 않는다
  const name = backupName(persona)
  const keep = expect === NO_FILE ? undefined : () => keepBackup(place.dir, persona, name, expect, io)
  const why = readyDir(place.dir, place.own) ?? swap(join(place.dir, `${persona}.json`), data, expect, HOME_FILE_MAX, io, keep)
  if (!why && keep) pruneBackups(place.dir, persona, name)
  return why
}

export const confirmedPath = (dir: string, persona: string) => join(dir, CONFIRMED_DIR, `${persona}.json`)

// 확인 사본 (HC15). 내 파일을 쓴 뒤에만 부른다 (HC19). 빈칸 없이 적는다. 한도를 넘으면 파일에서 없어진 카드의 줄부터 뺀다 (keep = 지금 파일에 있는 카드)
export function writeConfirmed(dir: string, persona: string, copy: Confirmed, keep: ReadonlySet<string>, io: Io = REAL_IO): WriteWhy | null {
  const was = readConfirmed(dir, persona)
  if (was.state === 'bad' && !was.replace) return 'write'
  const textOf = (c: Confirmed) => {
    try {
      return fileText(c, CONFIRMED_MAX, 0)
    } catch {
      return null
    }
  }
  // 센 색부터 뺀다: 없으면 화면이 어떤 그림에서도 읽히는 색을 쓸 뿐이다. 지문은 뺄 수 없다
  const light = { ...copy, cards: Object.fromEntries(Object.entries(copy.cards).map(([id, e]) => [id, e.files ? { ...e, files: e.files.map(({ dots: _dots, ...f }) => f) } : e])) }
  const text = textOf(copy) ?? textOf(light) ?? textOf({ ...light, cards: Object.fromEntries(Object.entries(light.cards).filter(([id]) => keep.has(id))) })
  return text === null ? 'write' : writeConfirmedBytes(dir, persona, text, io)
}

export function writeConfirmedBytes(dir: string, persona: string, data: string | Uint8Array, io: Io = REAL_IO): WriteWhy | null {
  const file = confirmedPath(dir, persona)
  return readyDir(dir, false) ?? readyDir(dirname(file), true) ?? swap(file, data, printAt(file, CONFIRMED_MAX), CONFIRMED_MAX, io)
}
