// 이 판에 싣지 않은 묶음의 이름 (실을 목록: apps/core/src/app/parts.ts · apps/core-api/src/parts.ts).
// 묶음이 있어야 뜻이 있는 시험은 it.runIf(has('sessions'))처럼 달아 건너뛰고, 모든 묶음이 있어야 하는 시험은 it.runIf(WHOLE)로 단다.
export const OUT: readonly string[] = ['trader', 'voice', 'home-background', 'plan', 'studio', 'agents', 'received', 'conversations', 'session-search', 'services', 'issue-turns', 'claude-usage', 'book-info', 'relay-update', 'search', 'map', 'terminal']
export const WHOLE = OUT.length === 0
export const has = (...names: string[]) => names.every((n) => !OUT.includes(n))
