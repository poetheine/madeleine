import { LENS_ID } from '@schemas/persona-schema'

// 앱 목록 (docs/plan/plan-route-rule.md 5-1절): 주소의 첫 자리를 가진 화면 묶음. 규칙 /<앱>/<Lens>/<Page>/…
// 차례 = 둘 다 Lens가 없을 때 고르는 차례. 묶음(parts.ts의 app) · Lens 정의(PersonaDef.app)가 이 id를 가리킨다
export const APPS = [{ id: 'cns' }, { id: 'gliam' }, { id: 'studio' }] as const satisfies readonly AppEntry[]
export type AppEntry = { id: string }
export type AppId = (typeof APPS)[number]['id']
// 묶음 · 화면이 서는 앱: 앱 하나 또는 '*' (모든 앱 — 세션 기록처럼 모든 Lens에 같은 화면)
export type AppName = AppId | '*'

// 첫 자리에 앱이 아닌 것이 서는 이름 — 앱 id로 쓰지 못한다 (5-5절): 문서 서버 · API · 빌드가 내는 파일 자리 · public/의 이름
// public/에 파일을 더하면 여기에도 (시험이 견준다)
export const FIRST_TAKEN = ['docs', 'api', 'assets', 'favicon.svg']
// 앱 id의 글자: Lens id와 같은 꼴 (주소 한 칸)
export const APP_ID = LENS_ID
