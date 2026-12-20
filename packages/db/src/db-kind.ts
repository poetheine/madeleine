// 따로 고르지 않았을 때 쓰는 DB: 앱 안에서 도는 내장 DB. PostgreSQL 서버를 쓰려면 MADELEINE_DB=postgres (open.ts)
export type DbKind = 'postgres' | 'embedded'
export const DEFAULT_DB: DbKind = 'embedded'
