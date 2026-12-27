import { MY_PERSONA_SHELL } from '@schemas/my-persona-home'
import type { PersonaDef } from '@madeleine/foundry/persona'
import { COLOR_VALUES, colorOf, type MyPersona } from '@/entities/my-persona'
import { fromSpec } from './spec/fromSpec'
import { asSpec } from './spec/types'

// 사용자가 만든 페르소나 하나 → 껍데기가 읽는 정의 (이슈 #21 걸음 2). 앱에 든 데이터 페르소나와 같은 길(asSpec → fromSpec)을 지난다.
// 파일에서 오는 것은 이름 · 배지 · 색의 이름뿐이고, 색 값은 entities/my-persona의 표에서 고른다 (docs/security/security-persona-create.md PC4)

// 갈무리 보기에서 이름과 배지 대신 설 것
const COVERED = { label: '내 페르소나', badge: '내' }

// covered = 갈무리 보기. 가리는 곳은 여기 하나다 — 화면마다 가리지 않는다 (PC8)
export function myPersonaDef(p: MyPersona, covered: boolean): PersonaDef {
  const { label, badge } = covered ? COVERED : p
  return fromSpec(asSpec({ ...MY_PERSONA_SHELL, id: p.id, label, badge, accent: COLOR_VALUES[colorOf(p)] }, '자료 폴더의 personas'))
}
