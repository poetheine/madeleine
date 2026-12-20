// 세트 볼트 폴더 지킴과 걷기 (이슈 #85 걸음 1, docs/plan/plan-character-set.md 4절 · 11-1절 정한 것 3). 읽기만 — 볼트에 쓰지 않는다.
// 원고와의 선: 세트 폴더가 원고 자리 안이거나 원고 자리를 품으면 읽지 않는다. 원고 자리는 경로 이름으로만 견준다 — 원고 폴더를 열거나 읽지 않는다.
// 심볼릭 링크는 실제 경로로 풀어 다시 본다 (core-api vault-search.ts와 같은 꼴). 볼트 안에서는 링크 · 점 이름(.obsidian 등) · .md가 아닌 것을 건너뛴다
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { touchesDocuments } from '@madeleine/db/document-places'
import type { NoteText } from './read.ts'
import type { SetWarning } from './types.ts'

export const MAX_NOTES = 2_000
export const MAX_BYTES = 256 * 1024 // 노트 하나
export const MAX_DEPTH = 8

const realOr = (p: string) => {
  try {
    return realpathSync(p)
  } catch {
    return p
  }
}
// 견줄 꼴: 실제 경로 · NFC · 소문자 (맥 파일 시스템은 대소문자를 가리지 않는다)
const pathKey = (p: string) => realOr(resolve(p)).normalize('NFC').toLowerCase()
const within = (child: string, parent: string) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep)

export const REFUSED_REASON = '원고 자리 안(또는 원고 자리를 품은) 폴더라 세트로 읽지 않는다 — 세트 볼트는 원고 폴더 밖에 둔다'
export const CLOSED_REASON = '내 문서 폴더와 겹치는 폴더라 세트로 읽지 않는다'
export const MISSING_REASON = '세트 폴더가 없다'

export type Guard = { status: 'ready' | 'missing' | 'refused'; reason: string }

// dir = 목록 파일의 세트 경로(절대). manuscripts = 알려진 원고 자리들 (설정 · 상수, 요청에서 받지 않는다)
export function guardOf(dir: string, manuscripts: string[], closed: (dir: string) => boolean = touchesDocuments): Guard {
  if (closed(dir)) return { status: 'refused', reason: CLOSED_REASON }
  const d = pathKey(dir)
  for (const m of manuscripts) {
    const r = pathKey(m)
    if (within(d, r) || within(r, d)) return { status: 'refused', reason: REFUSED_REASON }
  }
  try {
    if (!statSync(dir).isDirectory()) return { status: 'missing', reason: MISSING_REASON }
  } catch {
    return { status: 'missing', reason: MISSING_REASON }
  }
  return { status: 'ready', reason: '' }
}

// 세트 폴더 안의 .md 노트를 모두 읽는다 (가나다순). 경로는 폴더 기준 상대 · / 로 잇고 NFC
export function readSetFolder(dir: string): { notes: NoteText[]; warnings: SetWarning[] } {
  const root = realpathSync(dir)
  const notes: NoteText[] = []
  const warnings: SetWarning[] = []
  const walk = (abs: string, rel: string, depth: number) => {
    const entries = readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const e of entries) {
      const name = e.name.normalize('NFC')
      if (name.startsWith('.')) continue // .obsidian · 표시 파일 · 숨은 것
      const relPath = rel ? `${rel}/${name}` : name
      const full = join(abs, e.name)
      if (e.isSymbolicLink()) {
        warnings.push({ path: relPath, reason: '심볼릭 링크라 읽지 않음' })
        continue
      }
      if (e.isDirectory()) {
        if (depth >= MAX_DEPTH) warnings.push({ path: relPath, reason: `폴더가 ${MAX_DEPTH}단보다 깊어 읽지 않음` })
        else walk(full, relPath, depth + 1)
        continue
      }
      if (!e.isFile() || !name.toLowerCase().endsWith('.md')) continue
      if (notes.length >= MAX_NOTES) {
        warnings.push({ path: relPath, reason: `노트가 ${MAX_NOTES}개를 넘어 나머지를 읽지 않음` })
        return
      }
      const st = lstatSync(full)
      if (st.size > MAX_BYTES) {
        warnings.push({ path: relPath, reason: `노트가 ${MAX_BYTES / 1024}KB보다 커서 읽지 않음` })
        continue
      }
      if (!within(realOr(full), root)) continue // 걷는 동안 바뀐 경우까지 — 실제 경로가 볼트 밖이면 버린다
      notes.push({ path: relPath, text: readFileSync(full, 'utf8'), mtimeMs: st.mtimeMs, size: st.size })
    }
  }
  walk(root, '', 0)
  return { notes, warnings }
}
