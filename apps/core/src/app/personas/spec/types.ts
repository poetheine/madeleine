import { checkPersonaFile, type PersonaMessage } from '@schemas/persona-schema'
import { ACTIVITY_ICONS, type ActivityIcon } from './icons'

// 껍데기 스키마: 페르소나 정의를 데이터로 (JSON으로 옮길 수 있는 모양). 화면 부품(컴포넌트)은 하나도 들어 있지 않다.
// 부모는 이미 JSON 파일(gliam 루트 schemas/personas/parent.json)이고, 나머지는 아직 specs.ts 안의 값 (design-persona-switch.md 9절)
export type PersonaSpec = {
  id: string // Lens id (schemas/persona-schema.ts LENS_ID)
  app: string // 주소의 앱 (app/apps.ts). 앞머리는 적지 않는다 — baseOf가 계산
  brand?: string // 보이는 앱 이름 (없으면 Gliam)
  label: string // 배지 메뉴 · 상태바에 보이는 이름
  badge: string // 배지 글자 하나
  group: string // 정의 쪽 묶음 (학생 → 초등학생의 윗단). 배지 메뉴에는 보이지 않는다 (끝 단만)
  accent: string // 배지 색
  // 깊이 2: 데이터가 오는 곳 (학교 · 회사 · 우리 집 …)
  scope: { label: string; items: { id: string; label: string; note?: string; badge?: string }[] }
  // 활동 막대. 첫 활동의 path는 '' (깊이 2의 첫 화면). area = 설정의 "맡는 영역" 값 (맡지 않으면 흐려짐)
  activities: { path: string; label: string; icon: ActivityIcon; area?: string }[]
  // 옆 패널 몸: 이름과 항목 (path는 깊이 2 아래 주소)
  side: { label: string; items: { path: string; label: string }[] }
  // 옆 패널의 다음 묶음들 — side 아래에 차례대로 (CEO의 "링크", #201 · docs/spec/spec-received-grid-keyword-tabs.md 2절 3)
  sideMore?: { label: string; items: { path: string; label: string }[] }[]
  tabs: string[] // 위 탭 줄 (지금은 모두 막힘)
  note: string // 활동 막대 ⓘ: 이 페르소나가 지키는 선
  privacy?: string // 민감한 원천이 따로 있으면 그 이름 (상태바 오른쪽 끝)
  source?: string // 정의가 있는 곳 (JSON에서 읽으면 asSpec이 파일 이름을 적는다)
  pages?: boolean // 페이지 스키마(schemas/pages/<id>/*.json)로 그리는 화면이 있다
  messages?: PersonaMessage[] // 메시지 줄 (없으면 note 한 줄 — 다른 페르소나의 메시지 데이터는 보류 큐 7)
  // 사용자 설정이 사는 표 (줄 하나). 설정 화면 자체는 페이지 스키마(form)가 그린다
  settings?: {
    table: string
    role?: { key: string; labels: Record<string, string> } // 상태바 · 배지 이름에 쓰는 값 (부모 → 엄마 · 아빠)
    areas?: string // 맡는 영역 목록이 든 필드
  }
}

// JSON에서 읽은 값 → PersonaSpec. 모양(schemas/persona-schema.ts, schema:check와 같은 검사) · 활동 아이콘 이름이 틀리면 바로 알린다 (조용히 빈 칸이 되지 않게)
export function asSpec(raw: unknown, where = '껍데기 스키마'): PersonaSpec {
  const errors = checkPersonaFile(raw, where)
  if (errors.length) throw new Error(`껍데기 스키마 문제 (pnpm schema:check):\n${errors.join('\n')}`)
  const spec = { ...(raw as PersonaSpec), source: where }
  for (const a of spec.activities) if (!ACTIVITY_ICONS.includes(a.icon)) throw new Error(`껍데기 스키마 ${spec.id}: 없는 아이콘 "${a.icon}" (spec/icons.ts)`)
  return spec
}
