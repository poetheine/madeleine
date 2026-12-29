// 문서 사이트 표 (이슈 #176, docs/plan/plan-one-docs.md 11-1절 1): 짓기 · 내주기 · 주소 주인 표(theme/owners.ts)가 모두 이것을 읽는다.
// 책의 사이트는 여기 넣지 않는다 (books.ts). 브라우저에서도 읽으므로 값만 둔다 (Node의 것을 부르지 않는다)
import { GUIDE } from './place.ts'

export type DocsSite = {
  id: string // 결과 폴더 · 자물쇠 · 장부의 이름
  prefix: string // 주소 앞머리 — '/'로 시작하고 끝난다
  src: string // 글의 자리 (저장소 맨 위에서)
  scope: string[] // 결과를 바꾸는 자리 (저장소 맨 위에서). 여기가 바뀌면 site:build가 다시 짓는다
  policy?: string // 응답의 정책. 적지 않으면 가장 엄한 것 (STRICT_POLICY)
  edition?: object // 화면 글과 목차의 차례(edition.ts의 DocsEdition — 짓는 자식에게 그대로 건네기만 한다). 적지 않으면 이 판의 것
}

// 글은 코드가 되지 않는다는 첫 막이(guard.ts) 뒤의 두 번째 막이: 제 파일만 돌리고, 어디로도 보내지 않는다 (docs/security/security-docs-on-site.md DS5)
export const STRICT_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

// 문서 화면이 입는 것 (명세 10-5절 + 보안 검토 5절 4)
export const DRESS = ['apps/docs-server/', 'packages/shell/', 'packages/icons/', 'packages/browser-keys/', 'packages/ligand/', 'schemas/product.ts', 'pnpm-lock.yaml']

// 문서의 주소가 시작하는 자리. 우리 글이 이름을 가진 판(place.ts)에서는 문서 묶음의 목록이 선다
export const DOCS_ROOT = '/docs/'
const SRC = GUIDE ? `docs/${GUIDE}` : 'docs'
// 이름을 가진 판은 결과의 자리도 따로다 — 앞 판이 /docs/의 것으로 지어 둔 결과를 새 주소로 내주지 않게
export const SITES: readonly DocsSite[] = [{ id: GUIDE || 'docs', prefix: `/${SRC}/`, src: SRC, scope: [`${SRC}/`, ...DRESS] }]

// 책이 사는 앞머리 (이슈 #217). /docs/ 아래지만 우리 문서의 것이 아니다
export const BOOKS_PREFIX = '/docs/books/'

// Chrome 개발자 도구가 열릴 때 스스로 찾는 파일 (자동 작업 공간 폴더, Chrome 135~). 우리는 내주지 않는다(폴더 경로가 드러난다) — 404로 답한다.
// connect-src 'none'이면 이 요청이 막혀 콘솔에 오류가 뜨므로, 쪽을 내준 우리 출처의 이 경로 하나만 연다 (security-docs-on-site.md DS5-1)
export const DEVTOOLS_PATH = '/.well-known/appspecific/com.chrome.devtools.json'
const LOCAL_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost):\d{2,5}$/

// origin: 쪽을 내준 출처(http://127.0.0.1:<포트>). 맞는 꼴이면 connect-src 'none'을 그 출처의 DEVTOOLS_PATH 하나로 바꾼다. 아니면 그대로
export const policyOf = (site: DocsSite, origin: string | null = null) => {
  const policy = site.policy ?? STRICT_POLICY
  return origin !== null && LOCAL_ORIGIN.test(origin) ? policy.replace("connect-src 'none'", `connect-src ${origin}${DEVTOOLS_PATH}`) : policy
}
