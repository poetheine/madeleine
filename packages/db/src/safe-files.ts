// 자료 폴더 안에 파일을 만들거나 바꾸는 바탕 (docs/security/security-first-book.md FB4 · FB7 ~ FB9 · docs/security/security-documents.md DC4). 책 만들기(apps/gliam/api/make)와 문서(apps/core-api/src/documents)가 함께 쓴다.
// 한 단씩 보며 내려가고, 링크 · 남의 것 · 남이 고칠 수 있는 것은 거절한다. 있던 것은 고치거나 지우지 않는다. 자료 폴더 밖에서는 있는 매니페스트 하나만 바꾼다 (manifestSpot).
// 모두 동기 함수다: 읽기부터 바꾸기까지 이 프로세스의 다른 요청이 끼어들지 못한다
import { createHash, randomBytes } from 'node:crypto'
import { closeSync, constants, fchmodSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { MakeStop } from './make-stop.ts'
import { lookUserDir } from './user-dir.ts'

// 시험이 사이에 끼어들거나 던지는 자리
export type Step = 'backup' | 'write' | 'folder' | 'swap' | 'swapped'
export type Io = { at?: (step: Step, name: string) => void }

const posix = process.platform !== 'win32'
export const lookAt = (p: string) => lstatSync(p, { throwIfNoEntry: false })
export const codeOf = (e: unknown) => String((e as NodeJS.ErrnoException)?.code ?? '')
export const couldNot = (what: string, e: unknown) => (e instanceof MakeStop ? e : new MakeStop(409, `${what}${/^[A-Z0-9]{2,20}$/.test(codeOf(e)) ? ` (${codeOf(e)})` : ''}`))

// ── 자리 ── 자료 폴더의 실제 경로에서 한 단씩. names는 코드에 박은 이름뿐이다
function checkDir(p: string, what: string) {
  const st = lookAt(p)
  const bad = (why: string) => new MakeStop(409, `${what}: ${why}. 건드리지 않았다`)
  if (!st) throw bad('없다')
  if (st.isSymbolicLink()) throw bad('다른 곳을 가리키는 링크다')
  if (!st.isDirectory()) throw bad('폴더가 아니다')
  if (posix && st.uid !== process.getuid?.()) throw bad('다른 사용자의 폴더다')
  if (posix && st.mode & 0o022) throw bad('다른 사용자가 고칠 수 있다. 권한을 좁힌다')
}

// 자료 폴더. own = 공개판이라 폴더의 표지가 있다. 작업하는 저장소의 자료 폴더에는 표지가 없어 꼴과 주인으로만 확인하고, 표지를 만들거나 권한을 바꾸지 않는다 (FB21)
export type Mine = { dir: string; own: boolean }

// make가 거짓이면 만들지 않는다: 없으면 null, 있는데 이상하면 멈춘다
export function placeIn({ dir: userDir, own }: Mine, names: readonly string[], make: boolean): string | null {
  try {
    if (own && lookUserDir(userDir) !== 'ours') throw new MakeStop(409, '자료 폴더의 표지가 없다. 앱을 껐다 켠 뒤 다시 누른다')
  } catch (e) {
    throw e instanceof MakeStop ? e : new MakeStop(409, '자료 폴더를 쓸 수 없다. 앱을 껐다 켜면 까닭이 나온다')
  }
  checkDir(userDir, '자료 폴더')
  let now = realpathSync.native(userDir)
  for (const [i, name] of names.entries()) {
    const p = join(now, name)
    const shown = names.slice(0, i + 1).join('/')
    if (!lookAt(p)) {
      if (!make) return null
      try {
        mkdirSync(p, 0o700)
      } catch (e) {
        if (codeOf(e) !== 'EEXIST') throw couldNot(`자료 폴더에 ${shown} 폴더를 만들지 못했다`, e)
      }
    }
    checkDir(p, `자료 폴더의 ${shown}`)
    const real = realpathSync.native(p)
    if (dirname(real) !== now) throw new MakeStop(409, `자료 폴더의 ${shown}: 자리가 다르다. 건드리지 않았다`)
    now = real
  }
  return now
}
// 만들기 전에 봐 둔 자리가 쓰기 바로 앞에서도 그 자리인가
export const still = (dir: string) => {
  if (realpathSync.native(dir) !== dir) throw new MakeStop(409, '만드는 사이에 폴더의 자리가 바뀌었다. 다시 누른다')
}

// ── 확인을 지난 자리 ── swapFile은 글자로 된 경로를 받지 않는다. 자리를 만드는 함수는 아래 둘뿐이고, 여기를 지나지 않은 것은 켜진 뒤에도 거절한다 (FB1)
declare const passed: unique symbol
export type Spot = { readonly path: string; readonly make: boolean; readonly [passed]: true }
const spots = new WeakSet<object>()
const spot = (path: string, make: boolean): Spot => {
  const s = Object.freeze({ path, make }) as Spot
  spots.add(s)
  return s
}
// 자료 폴더 안. 폴더는 이미 있어야 하고 파일은 없어도 된다
export function shelfSpot(mine: Mine, names: readonly string[], file: string): Spot {
  const dir = placeIn(mine, names, false)
  if (dir === null) throw new MakeStop(409, '자료 폴더의 자리가 사라졌다. 다시 누른다')
  return spot(join(dir, file), true)
}

// 책의 매니페스트 하나. 이미 있는 것을 바꾸기만 한다. 이 함수는 write-back.ts만 부른다.
// root = 그 책이 사는 원고 자리의 실제 폴더 · inner = books.json의 manifest 칸(꼴은 부르는 쪽이 봤다). 한 단씩 내려가며 고리 · 남의 것 · 아무나 고칠 수 있는 것 · 글자가 다른 이름을 거절한다
export function manifestSpot(root: string, id: string, inner: string): Spot {
  const bad = (what: string, why: string) => new MakeStop(409, `${what}: ${why}. 건드리지 않았다`)
  const check = (p: string, what: string, kind: 'folder' | 'file') => {
    const st = lookAt(p)
    if (!st) throw bad(what, '없다')
    if (st.isSymbolicLink()) throw bad(what, '다른 곳을 가리키는 링크다')
    if (kind === 'folder' ? !st.isDirectory() : !st.isFile()) throw bad(what, kind === 'folder' ? '폴더가 아니다' : '보통 파일이 아니다')
    if (posix && st.uid !== process.getuid?.()) throw bad(what, '다른 사용자의 것이다')
    if (posix && st.mode & 0o002) throw bad(what, '아무나 고칠 수 있다. 권한을 좁힌다')
    if (kind === 'file' && st.nlink > 1) throw bad(what, '다른 이름으로도 걸려 있는 파일이다 (하드 링크)')
  }
  try {
    let now = realpathSync.native(root)
    check(now, '원고 폴더', 'folder')
    const parts = ['books', id, ...inner.split('/')]
    for (const [i, name] of parts.entries()) {
      const what = i === parts.length - 1 ? '글 목록 파일' : i === 0 ? 'books 폴더' : '책 폴더'
      // 맥 · Windows에서는 Abc와 abc가 같은 폴더다 → 디스크에 적힌 이름과 글자까지 같아야 한다 (한글의 풀어쓰기만 같게 본다)
      const same = readdirSync(now).find((n) => n.normalize('NFC') === name.normalize('NFC'))
      if (same === undefined) throw bad(what, lookAt(join(now, name)) ? '목록의 이름과 대소문자가 다르다' : '없다')
      now = join(now, same)
      check(now, what, i === parts.length - 1 ? 'file' : 'folder')
    }
    return spot(now, false)
  } catch (e) {
    throw couldNot('글 목록 파일의 자리를 확인하지 못했다', e)
  }
}

// ── 직전 파일 ── 바꾸기 앞의 바이트를 자료 폴더의 <folder>/<name>/에. 남기지 못하면 던진다 (FB28)
export type BackupPlace = { folder: string; name: string; ext: 'json' | 'md' }
const BACKUPS_KEEP = 10
const BACKUP_RE = /^\d{8}T\d{9}Z-[0-9a-f]{8}\.[a-z]+$/
export function keepBackup(mine: Mine, to: BackupPlace, bytes: Buffer, io: Io = {}): { path: string; prune: () => void } {
  try {
    io.at?.('backup', to.name)
    const dir = placeIn(mine, [to.folder, to.name], true)!
    const path = join(dir, `${new Date().toISOString().replace(/[-:.]/g, '')}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.${to.ext}`)
    writeNew(path, bytes)
    syncDir(dir)
    const prune = () =>
      quietly(() => {
        const old = readdirSync(dir).filter((n) => BACKUP_RE.test(n) && n.endsWith(`.${to.ext}`) && join(dir, n) !== path).sort()
        for (const n of old.slice(0, Math.max(0, old.length - (BACKUPS_KEEP - 1)))) if (lookAt(join(dir, n))?.isFile()) quietly(() => unlinkSync(join(dir, n)))
      })
    return { path, prune }
  } catch (e) {
    throw e instanceof MakeStop ? new MakeStop(409, `직전 파일을 남기지 못해 적지 않았다. ${e.message}`) : couldNot('직전 파일을 남기지 못해 적지 않았다', e)
  }
}
// 쓰다가 끊겨 남은 우리 임시 파일의 이름
export const leftoversIn = (dir: string) => readdirSync(dir).filter((n) => /^\.making-[0-9a-f]{12}$/.test(n))


// ── 새 파일 ── 새로 만들기만
export function writeNew(file: string, data: string | Uint8Array, mode = 0o600) {
  const fd = openSync(file, 'wx', mode)
  try {
    if (posix) fchmodSync(fd, mode)
    const bytes = Buffer.from(data as string)
    for (let done = 0; done < bytes.length; ) done += writeSync(fd, bytes, done)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}
export const quietly = (go: () => void) => {
  try {
    go()
  } catch {
    // 못 지운 것은 그대로 둔다 — 점 이름이라 읽는 쪽이 보지 않는다
  }
}
export function syncDir(dir: string) {
  quietly(() => {
    const fd = openSync(dir, constants.O_RDONLY)
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
  })
}

// ── 있는 파일을 한 번에 바꾸기 ──
export type FileKind = { file: string; limit: { bytes: number } } // file = 까닭 글에 쓸 이름
export function readPlain(path: string, kind: FileKind): { bytes: Buffer; mode: number } | null {
  const st = lookAt(path)
  if (!st) return null
  if (!st.isFile()) throw new MakeStop(409, `${kind.file}이 보통 파일이 아니다. 건드리지 않았다`)
  if (st.size > kind.limit.bytes) throw new MakeStop(409, `${kind.file}: ${kind.limit.bytes / 1024}KB를 넘는다`)
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    if (!fstatSync(fd).isFile()) throw new MakeStop(409, `${kind.file}이 보통 파일이 아니다. 건드리지 않았다`)
    return { bytes: readFileSync(fd), mode: fstatSync(fd).mode & 0o777 }
  } finally {
    closeSync(fd)
  }
}
const same = (a: Buffer | null, b: Buffer | null) => (a === null || b === null ? a === b : a.equals(b))
// was를 읽은 뒤로 파일이 그대로일 때만 next로. undo = 우리가 쓴 그대로일 때만 되돌린다
export function swapFile(to: Spot, was: { bytes: Buffer | null; mode: number }, next: Buffer, kind: FileKind, io: Io = {}): { undo: () => void } {
  const { path } = to
  if (!spots.has(to) || (!was.bytes && !to.make)) throw new MakeStop(409, `${kind.file}의 자리를 확인하지 못했다. 건드리지 않았다`)
  const dir = dirname(path)
  const put = (from: Buffer | null, bytes: Buffer) => {
    const tmp = join(dir, `.making-${randomBytes(6).toString('hex')}`)
    try {
      still(dir)
      writeNew(tmp, bytes, was.mode)
      io.at?.('swap', kind.file)
      still(dir)
      if (!same(readPlain(path, kind)?.bytes ?? null, from)) throw new MakeStop(409, `그사이 ${kind.file}이 바뀌었다. 다시 누른다`)
      if (from === null) linkSync(tmp, path) // 그사이 생긴 것을 덮지 않는다
      else renameSync(tmp, path)
    } catch (e) {
      if (codeOf(e) === 'EEXIST') throw new MakeStop(409, `그사이 ${kind.file}이 생겼다. 다시 누른다`)
      throw couldNot(`${kind.file}을 쓰지 못했다. 있던 파일은 그대로다`, e)
    } finally {
      if (lookAt(tmp)) quietly(() => unlinkSync(tmp))
    }
    syncDir(dir)
  }
  put(was.bytes, next)
  return {
    undo: () =>
      quietly(() => {
        if (was.bytes) put(next, was.bytes)
        else if (same(readPlain(path, kind)?.bytes ?? null, next)) unlinkSync(path)
      }),
  }
}

export { MakeStop }
