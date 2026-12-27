// 키워드 하나를 가리키는 홈 카드 (거름 keyword — docs/plan/plan-persona-home-next.md 새 9-10): 그릴 때마다 그 키워드의 지금 이름을 읽어 붙인다.
// 파일에는 번호(keyword:12)만 있다 — 카드 이름은 적어 둔 글이라, 키워드의 이름이 바뀌었거나 번호를 잘못 적었으면 이것으로 안다. 그런 카드가 없으면 읽지 않는다
import { inArray } from 'drizzle-orm'
import type { HomeCard, HomeKeyword, HomeView } from '../../../schemas/home-cards.ts'
import { homeLensOf } from '../../../schemas/home-reads.ts'
import type { HomeSection } from '../../../schemas/page-schema.ts'
import type { Exec } from './client.ts'
import { keywordIdOf, keywordOf, type KeywordRow } from './home-pure.ts'
import { keywords } from './tables/portal/keywords.ts'

export type ReadKeywords = (ids: number[]) => Promise<KeywordRow[]>

export const readKeywordsOf =
  (db: Exec): ReadKeywords =>
  (ids) =>
    db.select({ id: keywords.id, term: keywords.term, lens: keywords.lens, deletedAt: keywords.deletedAt }).from(keywords).where(inArray(keywords.id, ids))

const idIn = (s: HomeSection | undefined) => (s?.source.kind === 'table' ? keywordIdOf(s.source) : null)

export async function withKeywords(home: HomeView, read: ReadKeywords): Promise<HomeView> {
  const ids = [...new Set(home.sections.flatMap((s) => [idIn(s), idIn(s.pending)]).filter((id) => id !== null))]
  if (!ids.length) return home
  const rows = await read(ids).then((list) => new Map(list.map((r) => [r.id, r])), () => null)
  const of = (id: number): HomeKeyword => (rows ? keywordOf(id, rows.get(id), homeLensOf(home.persona, 'portal.keywords')) : { id, why: '키워드를 읽지 못했다', unread: true })
  const sections = home.sections.map((s): HomeCard => {
    const [now, next] = [idIn(s), idIn(s.pending)]
    return { ...s, ...(now !== null && { keyword: of(now) }), ...(next !== null && { pendingKeyword: of(next) }) }
  })
  return { ...home, sections }
}
