// 내 로컬 서비스의 구분 (이슈 #151, docs/spec/spec-services-card.md 3절). DB의 검사 · API · 화면이 이 목록 하나를 읽는다.
// 낱말을 더할 때: 여기에 한 줄 → pnpm db:generate로 검사를 바꾸는 마이그레이션 → 그것을 돌린 뒤 새 코드
export const SERVICE_KINDS = ['infra', 'docs', 'site', 'etc'] as const
export type ServiceKind = (typeof SERVICE_KINDS)[number]
export const SERVICE_KIND_NAME: Record<ServiceKind, string> = { infra: 'Infra', docs: 'Docs', site: 'Site', etc: 'Etc.' }
export const isServiceKind = (v: unknown): v is ServiceKind => (SERVICE_KINDS as readonly unknown[]).includes(v)
// 보이는 자리: 고르지 않았거나 모르는 낱말이면 Etc. 저장하는 자리는 이 함수로 낱말을 바꾸지 않는다 (docs/security/security-services-card.md SC14)
export const serviceKindOf = (v: unknown): ServiceKind => (isServiceKind(v) ? v : 'etc')
