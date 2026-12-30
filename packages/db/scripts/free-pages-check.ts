// pnpm schema:check의 자유 페이지 몫 (이슈 #240, docs/security/security-free-pages.md FP4). schema-check.ts가 이 파일이 있을 때만 싣는다 — 이 기능이 없는 판에는 이 파일도 없다
// 정의는 수만 말한다. 까닭은 GET /api/free-pages의 답에. 카드는 페이지의 id와 카드의 까닭까지 — 페이지 이름은 어디에도 싣지 않는다
import type { PageSchema } from '../../../schemas/page-schema.ts'
import { freePageCards, freePagesDirOf, readFreePages } from '../src/free-page-file.ts'

// raw = MADELEINE_FREE_PAGES_DIR의 값
export function checkFreePages(raw: string | undefined, pages: PageSchema[]): { errors: string[]; notes: string[]; files: string[] } {
  const [errors, notes, files]: string[][] = [[], [], []]
  const dir = freePagesDirOf(raw)
  const read = readFreePages(dir)
  const live = read.pages.filter((p) => p.deleted === undefined)
  const counts = `페이지 파일: 맞음 ${live.length} · 치움 ${read.pages.length - live.length} · 틀림 ${read.wrong}`
  if (read.wrong) errors.push(counts)
  else if (read.problems.length) errors.push(`${counts} — 폴더를 다 읽지 못했다`) // 고리 · 권한 · 300개 넘음
  else notes.push(counts)
  for (const p of live) {
    const at = `페이지 카드 ${p.id}/${p.owner}.json`
    const { problems, waiting, seen } = freePageCards(dir, p, pages)
    errors.push(...problems.map((m) => `${at}: ${m}`))
    if (waiting.length) notes.push(`${at}: 사람의 확인을 기다리는 카드 ${waiting.length}`)
    if (seen) files.push(`${at}  카드 ${seen.cards} · 감춤 ${seen.hidden}`)
  }
  return { errors, notes, files }
}
