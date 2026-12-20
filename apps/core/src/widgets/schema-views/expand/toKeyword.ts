import type { Keyword } from '@/entities/keyword'
import { labelIdsOf } from '@/entities/label'
import type { Row } from '@/entities/page-data'

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])

// 줄 → 키워드 (칸 이름은 약속: term · expansion · aliases · searchWith · note · lens · updatedAt). 키워드 · 링크 화면이 같이 쓴다
export const toKeyword = (r: Row): Keyword => ({
  id: r.id,
  term: str(r.term),
  expansion: str(r.expansion),
  searchWith: str(r.searchWith),
  aliases: list(r.aliases),
  note: str(r.note),
  lens: list(r.lens),
  labelIds: labelIdsOf(r.labelIds),
  updatedAt: str(r.updatedAt),
})
