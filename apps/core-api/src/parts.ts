// 실을 목록: 기능 묶음의 이름과 차례. 묶음은 parts/<이름>.ts — 파일이 없으면 빠지고, 여기 없는 파일은 있어도 싣지 않는다
export const PARTS = ['writer', 'agents', 'terminal', 'sessions', 'session-desk', 'services', 'received', 'memos', 'documents', 'situations', 'personas', 'free-pages', 'relay-update', 'issue-turns', 'search', 'voice', 'home-background', 'claude-usage', 'plan'] as const
// 앱 꾸러미의 묶음은 그 폴더의 선언 apps/<폴더>/api/part.ts (writer = apps/gliam, docs/plan/plan-gliam-app.md 12절 정할 것 1). core-api에서 앱 꾸러미를 부르는 곳은 이 줄뿐이다
// 부르지 않고 자리만 적는다 — 폴더째 뺀 판(scripts/without.mjs)에서는 파일이 없어 빠진다
export const PART_FILES: { readonly [name in (typeof PARTS)[number]]?: URL } = { writer: new URL('../../gliam/api/part.ts', import.meta.url) }
