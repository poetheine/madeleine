import { useNavigate } from 'react-router'
import { usePersona, usePersonaNavigate, usePersonas } from '@madeleine/foundry/persona'
import { PRODUCT_NAME } from '@/shared/config'

// 입구에 있던 셋 — 지우지 않고 숨김 (docs/spec/spec-entrance-modeling.md 9절).
// 다시 켜려면 여기를 true로. 꺼진 것은 그리지 않는다 (화면 · 화면 읽기 · Tab에서 빠짐)
const SHOW: Record<'title' | 'picker' | 'goHome', boolean> = { title: false, picker: false, goHome: false }

const SELECT_ID = 'entrance-persona'

// 칸 위: 타이틀 · 페르소나 선택부. 고르면 그 페르소나의 홈으로 (홈에서는 주소가 페르소나를 정한다)
export function EntranceHead() {
  const list = usePersonas()
  const current = usePersona()
  const switchTo = usePersonaNavigate()
  return (
    <>
      {SHOW.title && <h1>{PRODUCT_NAME}</h1>}
      {SHOW.picker && (
        <div>
          <label htmlFor={SELECT_ID}>페르소나</label>{' '}
          <select
            id={SELECT_ID}
            name="persona"
            value={current.id}
            onChange={(e) => {
              const next = list.find((p) => p.id === e.target.value)
              if (next) switchTo(next.home)
            }}
          >
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.badge} {p.label}
                {p.id === current.id ? ' (지금)' : ''}
              </option>
            ))}
          </select>
        </div>
      )}
    </>
  )
}

// 안내 글 아래: "○○ 홈으로"
export function EntranceGoHome() {
  const current = usePersona()
  const navigate = useNavigate()
  if (!SHOW.goHome) return null
  return (
    <button type="button" onClick={() => navigate(current.home)}>
      {current.label} 홈으로
    </button>
  )
}
