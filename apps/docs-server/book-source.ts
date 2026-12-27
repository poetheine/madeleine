// 책의 글: 어디서 읽고 무엇을 싣고 지난번과 같은가 (이슈 #217, docs/security/security-book-reading.md BK2 · BK13 · BK14). 읽기만 한다.
// 짓는 명령(scripts/site-books.mjs)과 화면 서버(fresh.ts)가 같은 지문으로 "바뀌었나"를 본다
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { overlaps } from '../../packages/db/src/places.ts'
import type { BookSite } from './books.ts'
import { folderState, isPage } from './folder.ts'

// 화면에 내도 되는 까닭만 싣는다 (BK6)
export class BookStop extends Error {}
// drawn = 원문을 뽑은 때 (원문만)
export type State = { committed: string[]; skip: string[]; skipDirs: string[]; drawn?: number }
// 책을 지을 때 커밋돼 있어야 하는 이 저장소의 코드 (BK1 ④): 문서 화면의 코드와, 짓는 명령(scripts/site.mjs docs --book)이 읽는 파일 모두 — 쪽을 여는 것만으로 돌기 때문이다
const COMMAND = [
  ...['site', 'site-books', 'site-docs', 'site-check', 'site-swap'].map((f) => `scripts/${f}.mjs`),
  ...['env', 'places', 'book-places', 'user-folder', 'user-dir', 'db-stop', 'tilde'].map((f) => `packages/db/src/${f}.ts`),
]
export const codeOf = (site: BookSite) => [...site.scope, ...COMMAND]

// 실을 것: 맨 위의 글과 표에 적은 폴더만 (BK13). 적은 폴더 안의 폴더도 따로 적어야 실린다 ('handoff/shots')
export function bookState(src: string, folders: readonly string[]): State {
  const s = folderState(src)
  const listed = (f: string) => !f.includes('/') || folders.includes(f.slice(0, f.lastIndexOf('/')))
  return { committed: s.committed.filter(listed), skip: [...s.skip, ...s.committed.filter((f) => isPage(f) && !listed(f))], skipDirs: s.skipDirs }
}
// 원문은 지금 책에 있는 것만 (BK14): 책의 도구가 남긴 목록(out/.current.json)에 있고 글 폴더 안에 있는 파일. 도구는 거둔 장의 파일을 지우지 않는다.
// 목록도 믿지 않는 글이다 — 조금이라도 이상하면 고쳐 읽지 않고 멈춘다. 이름은 폴더를 훑어 나온 것과 글자까지 같아야 한다 (고리 · 숨은 파일 · 대괄호 이름은 거기 없다)
const LIST_MAX = 1024 * 1024
export function draftState(src: string, site: Pick<BookSite, 'src'>): State {
  const out = dirname(src)
  const read = (name: string) => {
    const st = lstatSync(join(out, name), { throwIfNoEntry: false })
    if (!st?.isFile() || st.size > LIST_MAX) throw new BookStop('뽑은 글의 목록이 없거나 읽을 수 없다')
    return st
  }
  read('.current.json')
  const drawn = read('.built.json').mtimeMs // 뽑을 때마다 맨 마지막에 새로 쓰인다. 때만 본다
  let list: { version?: unknown; files?: unknown } | null | undefined
  try {
    list = JSON.parse(readFileSync(join(out, '.current.json'), 'utf8'))
  } catch {
    // 아래에서 멈춘다
  }
  const files = list?.version === 1 ? list.files : null
  if (!Array.isArray(files) || !files.length) throw new BookStop('뽑은 글의 목록이 없거나 읽을 수 없다')
  const odd = (f: unknown) => typeof f !== 'string' || /[\\:\u0000-\u001f]/.test(f) || f.split('/').some((p) => p === '' || p === '.' || p === '..')
  if (files.some(odd)) throw new BookStop('뽑은 글의 목록에 받지 않는 경로가 있다')
  const at = `${site.src}/`
  const wanted = new Set((files as string[]).filter((f) => f.startsWith(at)).map((f) => f.slice(at.length)))
  const s = folderState(src)
  const committed = s.committed.filter((f) => wanted.has(f))
  if (committed.length !== wanted.size) throw new BookStop(`목록에 있는데 실을 수 없는 파일이 ${wanted.size - committed.length}개 있다 (없음 · 심볼릭 링크 · 쓰지 않는 이름)`)
  return { committed, skip: [...s.skip, ...s.committed.filter((f) => isPage(f) && !wanted.has(f))], skipDirs: s.skipDirs, drawn }
}
export const stateOf = (src: string, site: BookSite): State => (site.edition.draft ? draftState(src, site) : bookState(src, site.edition.groups.map((g) => g.dir)))
export const printOf = (src: string, { committed, skip, skipDirs, drawn }: State): string => {
  const h = createHash('sha256').update(JSON.stringify([committed, skip, skipDirs, drawn]))
  for (const f of committed) h.update(readFileSync(join(src, f))).update('\0')
  return h.digest('hex')
}

// 책 폴더 안의 바로 그 자리인가: 원고 폴더 아래로 고리가 하나도 없고, 이 저장소와 겹치지 않는다 (BK1 ② · BK2)
export function sourceOf({ root, writing, site }: { root: string; writing: string; site: BookSite }): string {
  let at: string
  try {
    at = join(realpathSync(writing), site.dir, site.src)
    if (!lstatSync(at).isDirectory()) throw new Error()
  } catch {
    throw new BookStop('실을 글 폴더가 없다')
  }
  if (realpathSync(at) !== at) throw new BookStop('글 폴더로 가는 길에 심볼릭 링크가 있다')
  if (overlaps(at, root)) throw new BookStop('이 저장소와 겹치는 폴더는 책으로 싣지 않는다')
  return at
}
