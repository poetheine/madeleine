import { useMock } from '../../../shared/lib'

// "목업 데이터로 교체": 갈무리 보기를 켜고 끄는 바로가기 (plan-capture-safe 정한 것 15 (가) — 머리 단추와 같은 값, 앱 전체에 하나).
// 단추의 글은 처음 이름 그대로 둔다 (쓰던 사람이 이 자리를 안다). 켤 때마다 새 가짜 값. 시안 공간의 늘 켬 안에서는 다시 섞기
export function MockToggle() {
  const { seed, available, toggle } = useMock()
  if (!available) return null
  return (
    <button type="button" className={seed !== null ? 'selected' : undefined} onClick={toggle} title="갈무리 보기 — 화면 표시만 바꾼다 (앱 전체 · DB · 파일은 그대로)">
      {seed === null ? '목업 데이터로 교체' : '실제 데이터로'}
    </button>
  )
}
