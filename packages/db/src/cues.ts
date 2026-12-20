// GET /api/cues의 읽기 (이슈 #116 덩이 3, docs/plan/plan-cue-store.md 4-4절 · 7절 덩이 3, docs/security/security-cue-store.md C8 ~ C10)
// 표 넷(키워드 · 링크 · 단축키 · 자리 메모)과 잇는 표(keyword_links)를 읽어 Cue 꼴로 합친다 — 거르기 · 차례는 순수 함수 gatherCues(cue.ts)가.
// 읽기만 한다 (쓰기는 지금처럼 표마다 데이터 길). 지운 줄은 묻지 않는다.
// - 단축키 · 자리 메모 표가 아직 없으면(마이그레이션 전 — 42P01 · 42703) 그 표만 빈 것으로 (휴지통의 isMissingTable과 같은 꼴)
import { isNull } from 'drizzle-orm'
import type { Exec } from './client.ts'
import { gatherCues, type Cue, type CueQuery, type PlaceNoteRow, type ShortcutRow } from './cue.ts'
import { isMissingRelation } from './labels.ts'
import { keywordLinks } from './tables/portal/keyword-links.ts'
import { keywords } from './tables/portal/keywords.ts'
import { links } from './tables/portal/links.ts'
import { placeNotes } from './tables/portal/place-notes.ts'
import { shortcuts } from './tables/portal/shortcuts.ts'

async function rowsOrNone<R>(read: () => Promise<R[]>): Promise<R[]> {
  try {
    return await read()
  } catch (e) {
    if (isMissingRelation(e)) return []
    throw e
  }
}

export async function listCues(db: Exec, q: CueQuery): Promise<Cue[]> {
  const [k, l, kl, s, p] = await Promise.all([
    db.select().from(keywords).where(isNull(keywords.deletedAt)),
    db.select().from(links).where(isNull(links.deletedAt)),
    db.select({ keywordId: keywordLinks.keywordId, linkId: keywordLinks.linkId }).from(keywordLinks),
    rowsOrNone<ShortcutRow>(() => db.select().from(shortcuts).where(isNull(shortcuts.deletedAt))),
    rowsOrNone<PlaceNoteRow>(() => db.select().from(placeNotes).where(isNull(placeNotes.deletedAt))),
  ])
  return gatherCues({ keywords: k, links: l, keywordLinks: kl, shortcuts: s, placeNotes: p }, q)
}
