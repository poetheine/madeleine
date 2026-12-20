// Gliam 시험의 설정 (docs/plan/plan-gliam-app.md 7절 10 · 12절 "Gliam 시험"). '@' alias는 두지 않는다 — Gliam은 '@/…'를 쓰지 않는다 (7절 1).
// '@schemas'만 앱 · 꾸러미의 tsconfig paths와 같은 값으로 (foundry · gliam이 정의 파일을 부른다)
// 돌리는 길: packages/ligand/node_modules/.bin/vitest run --globals --root apps/gliam/test
export default {
  resolve: { alias: { '@schemas': new URL('../../../schemas', import.meta.url).pathname } },
}
