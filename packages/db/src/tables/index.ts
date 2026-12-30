// 페이지 스키마가 바인딩할 수 있는 표 (docs/spec/spec-parent-data.md 2 · 5절)
// 이름 = 'Postgres 이름 공간.표'. 페이지 스키마의 source.table · options.from이 이 이름을 쓴다
import { foods } from './portal/foods.ts'
import { keywordLinks } from './portal/keyword-links.ts'
import { keywords } from './portal/keywords.ts'
import { labels } from './portal/labels.ts'
import { library } from './portal/library.ts'
import { links } from './portal/links.ts'
import { members } from './portal/members.ts'
import { placeNotes } from './portal/place-notes.ts'
import { shortcuts } from './portal/shortcuts.ts'
import { portalEdits } from './portal/edits.ts'
import { edits } from './parent/edits.ts'
import { meals } from './parent/meals.ts'
import { recipeIngredients } from './parent/recipe-ingredients.ts'
import { recipes } from './parent/recipes.ts'
import { settings } from './parent/settings.ts'
import { shopping } from './parent/shopping.ts'

export { portal, members } from './portal/members.ts'
export { foods } from './portal/foods.ts'
export { personaPrefs } from './portal/personas.ts'
export { keywords } from './portal/keywords.ts'
export { links } from './portal/links.ts'
export { labels } from './portal/labels.ts'
export { library } from './portal/library.ts'
export { keywordLinks } from './portal/keyword-links.ts'
export { shortcuts } from './portal/shortcuts.ts'
export { placeNotes } from './portal/place-notes.ts'
export { portalEdits } from './portal/edits.ts'
// 내 로컬 서비스 등록(#120): 내보내기만 — 아래 DATA_TABLES · EDIT_LOGS에 넣지 않는다. 명령 · 폴더 · env가 든 표라 /api/data 길 · 페이지 스키마 · 휴지통으로 열리면 안 됨 (security-services-db.md S2)
export { localBuiltinOverrides, localMine, localServices } from './portal/local-services.ts'
// 받은 것(#43 덩이 3): 내보내기만 — DATA_TABLES · EDIT_LOGS에 넣지 않는다. 넣으면 /api/data 길 · 개발 사이트로 줄이 열려 code를 막은 뜻이 새어 나간다 (plan-vps-relay.md 4-2)
export { received, RECEIVED_TEXT_MAX, RECEIVED_TITLE_MAX, RECEIVED_URL_MAX } from './portal/received.ts'
// 제안(#125 덩이 2): 내보내기만 — 받은 것에서 나온 자료라 받은 것과 같게 닫는다 (security-n8n-proposals.md P5)
export { proposals, type Applied, type ProposalState, type TagFrom, type TagsBody } from './portal/proposals.ts'
// 세션 폴더(#138): 내보내기만 — DATA_TABLES · EDIT_LOGS에 넣지 않는다. 폴더 이름 · 세션 id가 든 표 (security-session-folders.md SF3)
export { sessionFolders, sessionMarks, sessionRepos } from './portal/session-desk.ts'
// 메모(#170): 내보내기만 — DATA_TABLES · TABLE_APPS · EDIT_LOGS에 넣지 않는다 (security-memos.md M2)
export { memos } from './portal/memos.ts'
export { parent } from './parent/schema.ts'
export { edits as parentEdits } from './parent/edits.ts'
export { meals } from './parent/meals.ts'
export { recipeIngredients } from './parent/recipe-ingredients.ts'
export { recipes } from './parent/recipes.ts'
export { settings as parentSettings } from './parent/settings.ts'
export { shopping } from './parent/shopping.ts'

export const DATA_TABLES = {
  'portal.members': members,
  'portal.foods': foods,
  'portal.keywords': keywords,
  'portal.links': links,
  'portal.keyword_links': keywordLinks,
  'portal.labels': labels, // 페이지 스키마 화면이 없다 — 설정 화면이 그린다. 쓰는 칸은 data.ts의 CODE_FIELDS
  'portal.shortcuts': shortcuts, // 단축키 Cue (#116 덩이 2)
  'portal.place_notes': placeNotes, // 자리 메모 Cue (#116 덩이 2) — 키워드 · 링크와 같은 보통 Cue (plan-cue-store.md 11-6의 26 (나))
  'portal.library': library, // 책장 (#211)
  'parent.settings': settings,
  'parent.meals': meals,
  'parent.shopping': shopping,
  'parent.recipes': recipes,
  'parent.recipe_ingredients': recipeIngredients,
} as const

export type DataTableName = keyof typeof DATA_TABLES

// 표 → 앱 (docs/plan/plan-route-rule.md 5-6절 · 10절 정한 것 2 (나)): 휴지통이 그 표의 지운 줄을 어느 앱에 보이나.
// '*' = 공통 표 — 모든 앱의 휴지통에. 앱 하나 = 그 앱의 휴지통에만 (되살리기도 그 앱에서만 — data.ts restoreRow의 app)
// 앱 id는 화면의 앱 목록(apps/core/src/app/apps.ts APPS)과 같다 — 시험(trash-apps.test.ts)이 견준다.
// DATA_TABLES에 표를 더하면 여기에도 한 줄 — 빠지면 타입 검사와 시험이 떨어진다. 묶음이 보태는 줄(받은 것)의 앱은 그 묶음이 정한다
export const TABLE_APP_IDS = ['cns', 'gliam', 'studio'] as const // studio만의 표는 없다 — Director의 휴지통에는 공통 줄만 (security-studio-app.md ST3)
export type TableApp = (typeof TABLE_APP_IDS)[number] | '*'
export const TABLE_APPS: { readonly [K in DataTableName]: TableApp } = {
  'portal.members': 'cns', // 부모 페르소나의 식구 (schemas/pages/parent)
  'portal.foods': 'cns', // 부모 페르소나의 식품 · 영양
  'portal.keywords': '*', // 공통: 키워드
  'portal.links': '*', // 공통: 링크
  'portal.keyword_links': '*', // 공통: 키워드 ↔ 링크 (지운 때 칸 없음 — 휴지통에 들지 않는다)
  'portal.labels': '*', // 공통: 레이블
  'portal.shortcuts': '*', // 공통: 단축키 Cue
  'portal.place_notes': '*', // 공통: 자리 메모 Cue
  'portal.library': 'gliam', // 작가 페르소나의 책장
  'parent.settings': 'cns', // 부모 (지운 때 칸 없음)
  'parent.meals': 'cns',
  'parent.shopping': 'cns',
  'parent.recipes': 'cns',
  'parent.recipe_ingredients': 'cns',
}

export const isTableApp = (v: unknown): v is (typeof TABLE_APP_IDS)[number] => (TABLE_APP_IDS as readonly unknown[]).includes(v)
// DATA_TABLES 밖의 표면 undefined
export const appOfTable = (table: string): TableApp | undefined => (Object.hasOwn(TABLE_APPS, table) ? TABLE_APPS[table as DataTableName] : undefined)
// 그 앱의 휴지통에 드는 줄인가 — 공통('*')은 어느 앱에서나
export const inApp = (rowApp: TableApp, app: string) => rowApp === '*' || rowApp === app

// 어느 표의 고침이 어느 기록 표에 남나 (docs/plan/plan-ceo-keyword-board.md 16-2 "고친 기록")
// - 키워드 게시판 표 → portal.edits (CEO의 고침이 parent.edits에 쌓이지 않게)
// - 그 밖 → parent.edits (portal.members · portal.foods는 지금 부모 화면에서만 고치므로 지금까지처럼)
// 새 페르소나의 표를 더하면 여기에 한 줄
const EDIT_LOGS: Partial<Record<DataTableName, typeof edits | typeof portalEdits>> = {
  'portal.keywords': portalEdits,
  'portal.links': portalEdits,
  'portal.keyword_links': portalEdits,
  'portal.labels': portalEdits,
  'portal.shortcuts': portalEdits, // security-cue-store.md C4 — 빠지면 parent.edits로 떨어진다
  'portal.place_notes': portalEdits,
  'portal.library': portalEdits,
}

export const editLogOf = (table: string) => EDIT_LOGS[table as DataTableName] ?? edits

// DB 오류 글을 SQLSTATE 낱말로만 바꾸는 표 (security-cue-store.md C14 — data.ts friendly). 26 (나)가 푼 조건에 C14는 없어 그대로 둔다
export const QUIET_ERROR_TABLES: ReadonlySet<string> = new Set(['portal.place_notes', 'portal.library'])
