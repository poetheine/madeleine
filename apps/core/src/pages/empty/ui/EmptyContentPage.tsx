import { usePersona } from '@madeleine/foundry/persona'
import { Link, useLocation } from 'react-router'

// 아직 만들지 않은 화면 (docs/design/design-persona-switch.md 2절 6): 그릴 자료가 없는 활동과 앞머리 아래의 모르는 주소.
// 가짜 숫자를 그리지 않고, 실제 화면이 다른 곳에 있으면 그것만 말한다
export function EmptyContentPage({ title, app, href }: { title: string; app: string; href?: string }) {
  const { home } = usePersona()
  const here = useLocation().pathname === home // 홈 자체가 빈 페르소나에는 돌아갈 곳이 없다
  return (
    <div className="page">
      <header className="page__head">
        <h2>
          {title}
          <span className="page__sub">{app}</span>
        </h2>
      </header>
      <div className="empty-content">
        <p>아직 만들지 않은 화면이다.</p>
        {!here && (
          <p>
            <Link to={home}>홈으로</Link>
          </p>
        )}
        {href && (
          <p>
            실제 화면:{' '}
            <a href={href} target="_blank" rel="noreferrer">
              {app} 대시보드 ↗
            </a>
          </p>
        )}
      </div>
    </div>
  )
}
