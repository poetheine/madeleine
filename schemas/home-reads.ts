// 홈 섹션이 읽는 표 가운데 `/api/data`에 없는 것 (docs/plan/plan-persona-home.md 8절 단위 4).
// DATA_TABLES에 넣으면 쓰기 · 휴지통 길까지 열릴 수 있어서, 그 페르소나가 이미 쓰는 읽기 끝점으로 읽는다 — 읽는 함수는 페르소나 정의(PersonaDef.homeReads)가 준다.
// 화면(apps/core)과 홈 카드의 검사(packages/db/src/home-bind.ts — API와 schema:check)가 같이 쓴다 (의존 없는 순수 TS)
//   persona = 이 표를 읽는 페르소나 · fields = 줄에 보일 수 있는 필드 (읽는 함수가 주는 것 — 원고 본문은 없다)
//   pages = 누르면 갈 수 있는 화면 주소 · max = 카드에 보이는 줄 (없으면 공통 다섯)
// 차례 · 거름은 읽는 함수에 있다 (선언에 order · filter · counts를 두지 않는다)
import type { PageSchema } from './page-schema.ts'

export const HOME_READS = {
  'writer.books': { persona: 'writer', fields: ['title', 'status', 'posts', 'imported', 'fresh'], pages: ['/books'] },
  'writer.edits': { persona: 'writer', fields: ['post', 'book', 'field', 'at'], pages: ['/books'] },
  'writer.posts': { persona: 'writer', fields: ['no', 'title', 'book', 'published'], pages: ['/brunch', '/books'], max: 3 },
} as const satisfies Record<string, HomeRead>

// 정의가 코드에 있는 페르소나의 화면 주소 — 홈 카드의 activity는 이것이거나 그 아래 (apps/gliam/src/part.tsx · apps/core/src/app/always.tsx의 선언)
export const CODE_SCREENS: Record<string, readonly string[]> = {
  writer: ['/today', '/books', '/brunch', '/set', '/memo', '/keywords', '/links'],
}

// 공통 화면(/links · /keywords — 어느 페르소나에서나 같은 화면)의 자료를 제 홈 카드에 여는 페르소나: 그 페르소나의 화면 주소 → 화면을 그리는 페이지 스키마의 id.
// "그 페르소나에 그리는 화면이 있는 자료만"은 그대로다 — 작가의 /links는 이미 이 스키마로 그린다 (pages/schema-page CommonPage).
// 공통 화면이 있다고 저절로 열리지 않게 id를 글자 그대로 적는다. 부모에는 열지 않고, 가족 자료의 화면(parent.*)은 여기에 적지 않는다 (시험이 본다)
export const HOME_BORROWS: Record<string, Record<string, string>> = {
  writer: { '/links': 'ceo.links', '/keywords': 'ceo.keywords' },
}
// 홈 카드가 "보이는 페르소나"(lens)를 따르는 페르소나 (docs/plan/plan-persona-home-next.md 새 9-15). **따를지 말지는 여기 한 줄로만 바꾼다** — 빼면 그 홈의 링크 · 키워드 카드가 모두 보인다.
// 화면은 여기에 있을 때만 lens를 붙여 묻고, 서버도 여기에 있는 페르소나만 받는다. 판정은 packages/db/src/cue.ts의 lensShows · linkShows와 같다 (SQL은 row-filter.ts lensWhere)
export const HOME_LENS: readonly string[] = ['writer']
export const LENS_TABLES: readonly string[] = ['portal.links', 'portal.keywords']
export const homeLensOf = (persona: string, table: string | undefined): string | undefined => (table !== undefined && HOME_LENS.includes(persona) && LENS_TABLES.includes(table) ? persona : undefined)

export const borrowedPages = (persona: string, pages: readonly PageSchema[]): PageSchema[] =>
  Object.entries(Object.hasOwn(HOME_BORROWS, persona) ? HOME_BORROWS[persona] : {}).flatMap(([route, id]) => pages.filter((p) => p.id === id).map((p) => ({ ...p, persona, route })))
// 홈 카드가 이을 수 있는 화면: 제 것 + 빌린 것
export const homePages = (persona: string, pages: readonly PageSchema[]): PageSchema[] => [...pages.filter((p) => p.persona === persona), ...borrowedPages(persona, pages)]

export type HomeRead = { persona: string; fields: readonly string[]; pages: readonly string[]; max?: number }
export type HomeReadTable = keyof typeof HOME_READS
export type HomeReadRow<T extends HomeReadTable> = Record<(typeof HOME_READS)[T]['fields'][number], string> & { id: number }

export const homeReadOf = (table: string): HomeRead | undefined => (Object.hasOwn(HOME_READS, table) ? HOME_READS[table as HomeReadTable] : undefined)
