// 문서 파일 하나를 읽고 바꾼다 (docs/security/security-documents.md DC4 ~ DC9). 자리 확인 · 직전 파일 · 바꿔 끼우기는 책과 같은 함수(packages/db/src/safe-files.ts)다.
// 이름이 맞는 파일 하나와 우리 꼴의 임시 파일만 만진다. 목록을 답하지 않고, 있던 것의 권한을 바꾸지 않고, 다른 파일을 지우지 않는다.
// 모두 동기 함수다: 읽기부터 바꾸기까지 이 프로세스의 다른 요청이 끼어들지 못한다
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync, unlinkSync } from 'node:fs'
import { basename, join } from 'node:path'
import { DOC_MAX, DOC_TOO_BIG, DOCS_BACKUPS, DOCS_FOLDER, type DocPut, type DocSaved, type DocView, type DocWhy } from '@madeleine/db/documents'
import { codeOf, keepBackup, leftoversIn, lookAt, MakeStop, placeIn, quietly, shelfSpot, swapFile, type Io, type Mine } from '@madeleine/db/safe-files'
import { bytesFor, onlyFewChecks, textOf } from './bytes.ts'

const KIND = { file: '문서 파일', limit: { bytes: DOC_MAX } }
const STALE_MS = 60 * 60 * 1000 // 이보다 묵은 임시 파일은 끊겨 남은 것이다
const fileOf = (name: string) => `${name}.md`

type Read = { state: 'ready'; bytes: Buffer; mode: number; view: Extract<DocView, { state: 'ready' }> } | Exclude<DocView, { state: 'ready' }>
const bad = (why: DocWhy): Read => ({ state: 'unreadable', why })

function readRaw(mine: Mine, name: string): Read {
  let dir: string | null
  try {
    if (!lookAt(mine.dir)) return { state: 'none' }
    dir = placeIn(mine, [DOCS_FOLDER], false)
  } catch {
    return bad('place')
  }
  if (dir === null) return { state: 'none' }
  const path = join(dir, fileOf(name))
  let fd: number
  try {
    const st = lookAt(path)
    if (!st) return { state: 'none' }
    if (st.isSymbolicLink()) return bad('link')
    if (!st.isFile()) return bad('not-file')
    if (basename(realpathSync.native(path)) !== fileOf(name)) return bad('other-name') // 맥 · Windows에서는 대소문자만 다른 이름도 열린다
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  } catch (e) {
    return codeOf(e) === 'ENOENT' ? { state: 'none' } : codeOf(e) === 'ELOOP' ? bad('link') : bad('failed')
  }
  // 글 · 지문 · 고친 때는 연 손잡이에서 한 번 읽은 같은 것에서 온다
  try {
    const st = fstatSync(fd)
    if (!st.isFile()) return bad('not-file')
    if (st.nlink > 1) return bad('hard-link')
    if (st.size > DOC_MAX) return bad('big')
    const bytes = readFileSync(fd)
    if (bytes.length > DOC_MAX) return bad('big')
    const text = textOf(bytes)
    if (text === null) return bad('not-text')
    return { state: 'ready', bytes, mode: st.mode & 0o777, view: { state: 'ready', text, print: printOf(bytes), editedAt: st.mtime.toISOString() } }
  } catch {
    return bad('failed')
  } finally {
    closeSync(fd)
  }
}
const printOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const viewOf = (r: Read): DocView => (r.state === 'ready' ? r.view : r)

export const readDocument = (mine: Mine, name: string): DocView => viewOf(readRaw(mine, name))

// conflict = 본 것과 지금이 다르다 (now = 지금의 상태). 덮지 않았다
export type Saved = { state: 'saved'; now: DocSaved } | { state: 'conflict'; now: DocView }
// 그 밖에 멈춘 것은 MakeStop을 던진다 (413 = 너무 김 · 409 = 자리나 직전 파일의 까닭). 어느 쪽이든 문서는 그대로다
export function saveDocument(mine: Mine, name: string, { text, base }: DocPut, io: Io = {}): Saved {
  const was = readRaw(mine, name)
  // 읽을 수 없는 파일은 어떤 요청으로도 덮지 않는다
  if (was.state === 'unreadable' || (was.state === 'none' ? base !== null : base !== was.view.print)) return { state: 'conflict', now: viewOf(was) }
  const old = was.state === 'ready' ? was : null
  if (old && old.view.text === text) return { state: 'saved', now: { print: old.view.print, editedAt: old.view.editedAt } }
  const next = bytesFor(text, old?.bytes ?? null)
  if (!next) throw new MakeStop(400, '맨 앞에 보이지 않는 글자(U+FEFF)가 있어 그대로 저장할 수 없다')
  if (next.length > DOC_MAX) throw new MakeStop(413, DOC_TOO_BIG)

  const dir = placeIn(mine, [DOCS_FOLDER], true)!
  sweep(dir)
  // 할 일 상자 몇 개만 누른 저장은 남기지 않는다 — 글을 고친 때의 것이 밀려나지 않게 (docs/spec/spec-document-checkbox.md 9절)
  const kept = old && !onlyFewChecks(old.bytes, next) && keepBackup(mine, { folder: DOCS_BACKUPS, name, ext: 'md' }, old.bytes, io)
  try {
    swapFile(shelfSpot(mine, [DOCS_FOLDER], fileOf(name)), { bytes: old?.bytes ?? null, mode: old?.mode ?? 0o600 }, next, KIND, io)
  } catch (e) {
    // 직전 파일을 남기는 사이에 다른 편집기가 저장했으면 409와 지금의 글
    const now = readRaw(mine, name)
    if (now.state !== was.state || (now.state === 'ready' && now.view.print !== base)) return { state: 'conflict', now: viewOf(now) }
    throw e
  }
  if (kept) kept.prune()
  return { state: 'saved', now: { print: printOf(next), editedAt: (lookAt(join(dir, fileOf(name)))?.mtime ?? new Date()).toISOString() } }
}

// 쓰다가 끊겨 남은 우리 임시 파일에는 글 전체가 들었다 → 묵은 것만 치운다
function sweep(dir: string) {
  quietly(() => {
    for (const n of leftoversIn(dir)) {
      const p = join(dir, n)
      const st = lookAt(p)
      if (st?.isFile() && Date.now() - st.mtimeMs > STALE_MS) quietly(() => unlinkSync(p))
    }
  })
}
