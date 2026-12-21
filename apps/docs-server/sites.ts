// 문서 사이트 표 (이슈 #176, docs/plan/plan-one-docs.md 11-1절 1): 짓기 · 내주기 · 주소 주인 표(theme/owners.ts)가 모두 이것을 읽는다.
// 책의 사이트가 생기면 줄을 더한다. 브라우저에서도 읽으므로 값만 둔다 (Node의 것을 부르지 않는다)
export type DocsSite = {
  id: string // 결과 폴더 · 자물쇠 · 장부의 이름
  prefix: string // 주소 앞머리 — '/'로 시작하고 끝난다
  src: string // 글의 자리 (저장소 맨 위에서)
  scope: string[] // 결과를 바꾸는 자리 (저장소 맨 위에서). 여기가 바뀌면 site:build가 다시 짓는다
  policy?: string // 응답의 정책. 적지 않으면 가장 엄한 것 (STRICT_POLICY)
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
const DRESS = ['apps/docs-server/', 'packages/shell/', 'packages/icons/', 'packages/browser-keys/', 'packages/ligand/', 'schemas/product.ts', 'pnpm-lock.yaml']

export const SITES: readonly DocsSite[] = [{ id: 'docs', prefix: '/docs/', src: 'docs', scope: ['docs/', ...DRESS] }]

export const policyOf = (site: DocsSite) => site.policy ?? STRICT_POLICY
