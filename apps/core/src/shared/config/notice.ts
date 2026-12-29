// 안내 쪽이 쓰는 값 (docs/plan/plan-notice-pages.md 5절): 판 · 사이트마다 다른 명령과 문서 자리. 값만 — 요청하지 않는다
import { PUBLIC } from '@madeleine/db/user-folder'
import { SITE } from './index'

export const PUBLIC_EDITION = PUBLIC // 받은 사람의 판인가 (덮는 파일 user-folder.ts가 참으로 바꾼다)
export const HOME_ORIGIN = `http://127.0.0.1:${SITE.web}`

// 새 한 번 주소를 찍는 명령: 받은 사람의 판은 pnpm open, 이 저장소는 사이트마다 (package.json)
export const OPEN_COMMAND = PUBLIC ? 'pnpm open' : SITE.id === 'author' ? 'pnpm site:open' : 'pnpm api:open'
// 앱 서버를 다시 켜는 명령
export const START_COMMAND = PUBLIC ? 'pnpm start' : SITE.id === 'author' ? 'pnpm site:api' : 'pnpm api:dev'

// 문서의 첫 쪽: 받은 사람의 판은 안내가 /docs/madeleine/에 서고(/docs/는 문서 묶음의 목록 — apps/docs-server/place.ts), 이 저장소의 문서는 /docs/에 바로 선다
export const DOCS_HOME = PUBLIC ? '/docs/madeleine/' : '/docs/'
// 한국어 문서의 자리: 받은 사람의 판은 뿌리가 영어라 ko/, 이 저장소의 문서는 한 언어다
export const docsKo = (page = '') => `${DOCS_HOME}${PUBLIC ? 'ko/' : ''}${page}`
