// 글 폴더 · 결과의 자리 · 자물쇠와 임시 폴더의 약속. 짓는 쪽(make.ts)과 내주는 쪽(serve.ts · fresh.ts)이 함께 읽는다 — 짓는 코드는 여기 두지 않는다 (docs/security/security-book-reading.md BK12)
import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { DocsSite } from './sites.ts'

export const DIST = 'apps/docs-server/dist' // 저장소 맨 위에서. 결과 · 자물쇠 · 장부가 앱의 것(apps/core/dist)과 따로다
export const liveOf = (dist: string, site: DocsSite) => join(dist, site.id)
export const ledgerOf = (dist: string, site: DocsSite) => join(dist, `${site.id}-ledger.json`)

export const isPage = (f: string) => f.endsWith('.md') && !/(^|\/)\./.test(f) // 점으로 시작하는 이름은 프로그램이 글로 읽지 않는다
// 대괄호가 든 이름의 글은 곁의 [x].paths.*를 코드로 돌린다 — 어느 판에서도 싣지 않는다 (설정의 srcExclude도 늘 뺀다)
export const hasBracket = (f: string) => /[[\]]/.test(f)
export const isShipped = (f: string) => isPage(f) && !hasBracket(f)

// 글 폴더 그대로 (받은 사람의 판): 고리를 따라가지 않고 lstat으로 훑는다.
// committed = 실을 파일(점으로 시작하는 칸 · node_modules · dist · 고리를 뺀 보통 파일) · skip = 그 밖의 글 · skipDirs = 들어가지 않은 폴더(고리 폴더 포함)
// links · brackets = 건너뛴 고리 · 대괄호 이름의 수 (알리기만)
const FOLDER_SKIP = new Set(['node_modules', 'dist'])
export function folderState(src: string): { committed: string[]; skip: string[]; skipDirs: string[]; links: number; brackets: number } {
  const committed: string[] = []
  const skip: string[] = []
  const skipDirs: string[] = []
  let links = 0
  let brackets = 0
  const walk = (at: string) => {
    for (const name of readdirSync(join(src, at)).sort()) {
      const p = at ? `${at}/${name}` : name
      const st = lstatSync(join(src, p))
      if (st.isSymbolicLink()) {
        links++
        ;(name.endsWith('.md') ? skip : skipDirs).push(p)
      } else if (st.isDirectory()) {
        if (name.startsWith('.') || FOLDER_SKIP.has(name)) skipDirs.push(p)
        else walk(p)
      } else if (st.isFile()) {
        if (name.startsWith('.')) continue
        if (hasBracket(name) && name.endsWith('.md')) {
          brackets++
          skip.push(p)
        } else committed.push(p)
      }
    }
  }
  walk('')
  return { committed, skip, skipDirs, links, brackets }
}

// ── 자물쇠 (make.ts lock) ── 만든 지 이만큼 지난 것은 죽은 것으로 본다
export const LOCK_STALE = 10 * 60 * 1000

// ── 짓는 동안의 임시 폴더 ── 끝나면 지운다. 끊겨 남은 것은 다음 짓기가 치운다: 책의 것은 자물쇠가 풀리는 때부터, 우리 문서의 것은 한 시간 (docs/security/security-book-reading.md BK5)
export const TEMP = 'next-'
export const BOOK_TEMP = 'next-book-'
export function sweepTemp(dir: string, now = Date.now()): void {
  for (const d of readdirSync(dir)) {
    if (!d.startsWith(TEMP)) continue
    const st = lstatSync(join(dir, d), { throwIfNoEntry: false }) // 함께 도는 짓기가 방금 지웠을 수 있다
    if (st && now - st.mtimeMs > (d.startsWith(BOOK_TEMP) ? LOCK_STALE : 3_600_000)) rmSync(join(dir, d), { recursive: true, force: true })
  }
}
