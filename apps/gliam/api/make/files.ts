// 책의 파일 만들기 (docs/security/security-first-book.md FB4 · FB7 ~ FB9): 폴더 하나를 한 번에 나타내기 · 목록 파일에 줄 하나 끼우기.
// 자리 확인 · 직전 파일 · 바꿔 끼우기는 문서와 함께 쓰는 packages/db/src/safe-files.ts에 있다. 책의 코드가 파일을 만들거나 바꾸는 길은 이 파일과 그 파일뿐이다
import { randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, renameSync, rmdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseListFile } from '@madeleine/db'
import { couldNot, keepBackup as keep, lookAt, quietly, readPlain, still, syncDir, writeNew, type Io, type Mine, type Spot } from '@madeleine/db/safe-files'
import { MakeStop } from './stop.ts'

export { leftoversIn, manifestSpot, placeIn, shelfSpot, swapFile, type Io, type Mine, type Spot, type Step } from '@madeleine/db/safe-files'

// 직전 파일은 자료 폴더의 writing-backups/<자리>-<책>/에 (FB28)
export const keepBackup = (mine: Mine, name: string, bytes: Buffer, io: Io = {}) => keep(mine, { folder: 'writing-backups', name, ext: 'json' }, bytes, io)

export const namesIn = (dir: string | null) => (dir === null ? [] : readdirSync(dir))

// ── 폴더 하나 ── files의 이름('인물/첫 인물.md')은 코드에 박은 것. undo = 이번에 만든 것만 하나씩 지우고 빈 폴더만 지운다
export type Files = ReadonlyMap<string, string>
export function makeFolder(parent: string, name: string, files: Files, io: Io = {}): { dir: string; undo: () => void } {
  const tmp = join(parent, `.making-${randomBytes(6).toString('hex')}`)
  const dir = join(parent, name)
  const folders = new Set<string>()
  const wrote: string[] = []
  let now = tmp
  const undo = () => {
    for (const f of wrote) quietly(() => unlinkSync(join(now, f)))
    for (const d of [...folders].reverse()) quietly(() => rmdirSync(join(now, d)))
  }
  try {
    still(parent)
    mkdirSync(tmp, 0o700)
    folders.add('')
    for (const [file, text] of files) {
      const sub = dirname(file)
      if (sub !== '.' && !folders.has(sub)) {
        mkdirSync(join(tmp, sub), 0o700)
        folders.add(sub)
      }
      io.at?.('write', file)
      wrote.push(file)
      writeNew(join(tmp, file), text)
    }
    for (const d of folders) syncDir(join(tmp, d))
    io.at?.('folder', name)
    still(parent)
    // 빈 폴더 위로 이름을 바꾸면 말없이 갈아 치운다 → 먼저 본다
    if (lookAt(dir)) throw new MakeStop(409, '같은 이름의 폴더가 방금 생겼다. 다시 누른다')
    renameSync(tmp, dir)
    now = dir
    syncDir(parent)
    return { dir, undo }
  } catch (e) {
    undo()
    throw couldNot('폴더를 만들지 못했다', e)
  }
}

// ── 있는 파일을 한 번에 바꾸기 ── 목록 파일 둘과, 고친 것을 적는 글 목록 파일(write-back.ts)
export type ListKind = { file: string; key: string; limit: { bytes: number; rows: number } }
export type ListFile = { bytes: Buffer | null; mode: number; rows: Record<string, unknown>[] }

export const readFileAt = ({ path }: Spot, kind: ListKind): ListFile => {
  const now = readPlain(path, kind)
  return { bytes: now?.bytes ?? null, mode: now?.mode ?? 0o600, rows: [] }
}
export function readList(dir: string | null, kind: ListKind): ListFile {
  const path = join(dir ?? '.', kind.file)
  try {
    const now = dir === null ? null : readPlain(path, kind)
    return { bytes: now?.bytes ?? null, mode: now?.mode ?? 0o600, rows: now ? parseListFile(now.bytes, kind.file, kind.key, kind.limit).rows : [] }
  } catch (e) {
    throw e instanceof Error && 'status' in e ? e : couldNot(`${kind.file}을 읽지 못했다`, e)
  }
}

// 마지막 ] 앞에 새 줄만 끼운다. 앞의 글자는 하나도 바꾸지 않고, 들여쓰기 · 줄 끝 · BOM은 있던 것을 따른다
export function withRow(list: Pick<ListFile, 'bytes'>, row: Record<string, string>, kind: ListKind): Buffer {
  if (!list.bytes) return Buffer.from(`${JSON.stringify([row], null, 2)}\n`)
  const { text, rows } = parseListFile(list.bytes, kind.file, kind.key, kind.limit)
  const end = text.lastIndexOf(']')
  const lead = /^\uFEFF?\s*\[(\s*)/.exec(text)![1]
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const oneLine = rows.length > 0 && !lead.includes('\n')
  const indent = rows.length && !oneLine ? lead.slice(lead.lastIndexOf('\n') + 1) : oneLine ? '' : '  '
  const added = oneLine ? JSON.stringify(row) : JSON.stringify(row, null, indent || '  ').replaceAll('\n', eol + indent)
  const body = text.slice(0, end)
  const head = body.trimEnd()
  const next = rows.length ? `${head},${oneLine ? ' ' : eol + indent}${added}${body.slice(head.length)}${text.slice(end)}` : `${body.includes('\n') ? head + eol : body + eol}${indent}${added}${eol}${text.slice(end)}`
  const bytes = Buffer.from(next)
  const again = parseListFile(bytes, kind.file, kind.key, kind.limit).rows
  if (again.length !== rows.length + 1 || JSON.stringify(again.slice(0, -1)) !== JSON.stringify(rows) || JSON.stringify(again.at(-1)) !== JSON.stringify(row)) throw new MakeStop(409, `${kind.file}에 줄을 더하지 못했다. 건드리지 않았다`)
  return bytes
}
