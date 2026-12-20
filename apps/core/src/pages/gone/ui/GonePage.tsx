import { Link } from 'react-router'

// 이 판에 싣지 않은 기능의 주소를 직접 열었을 때. 말없이 홈으로 보내면 고장으로 보인다
export function GonePage({ bare }: { bare: boolean /* 셸 밖 — 여백을 줄 틀이 없다 */ }) {
  return (
    <div className="page" style={bare ? { padding: 'var(--space-6)' } : undefined}>
      <header className="page__head">
        <h2>이 판에는 없는 화면</h2>
      </header>
      <p>
        <Link to="/">홈으로</Link>
      </p>
    </div>
  )
}
