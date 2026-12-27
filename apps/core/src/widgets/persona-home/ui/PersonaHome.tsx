import type { HomeView } from '@schemas/home-cards'
import { looksLikeSituation } from '@schemas/situation-schema'
import type { ReactNode } from 'react'
import { useMock } from '@madeleine/foundry/lib'
import { personaMark } from '@madeleine/foundry/persona'
import { HomeBoard, type BoardProps } from './HomeBoard'
import './persona-home.css'

// 페르소나 홈 = 페이지 스키마의 home 뷰 (docs/plan/plan-persona-home.md 3절 · 13-3절, 이슈 #54). 카드는 12칸 격자에 선다 (plan-persona-home-next.md 새 7, 이슈 #56 · #57 — HomeBoard)
// 배치를 정한 적이 없으면 전과 같은 두 줄: 왼쪽 = 메모 + 작은 카드(aside), 오른쪽 = 먼저 볼 것(lead) + 보통(normal) (model/grid.ts arrange)
// 메모 자리는 밖(페이지 층)이 넣는다 — 이 위젯은 메모 칸이 무엇인지 모른다

type Props = Omit<BoardProps, 'view' | 'sections' | 'sectionsOf' | 'covered' | 'ready' | 'header' | 'children' | 'sample'> & {
  sample?: ReactNode // 예시로 채운 홈의 띠 — 있으면 page가 예시다
  page?: HomeView // 없으면(아직 안 읽음 · 읽지 못함) 카드 자리에 rest
  rest?: ReactNode
  subtitle: string // 머리 곁글: 페르소나 이름 · 오늘 날짜
  offAreas?: { area: string; label: string }[] // 맡지 않는 영역 — 그 카드는 그리지 않고 맨 아래 한 줄로 (정한 것 9)
}

export function PersonaHome({ page, rest, subtitle, offAreas = [], sample, ...board }: Props) {
  const { on } = useMock()
  const { persona, focus } = board
  const off = new Set(offAreas.map((a) => a.area))
  const sectionsOf = (v: HomeView) => v.sections.filter((s) => !s.area || !off.has(s.area))
  // 풀린 감춤 · 없어진 카드는 "확인할 카드"가 하나씩 말한다
  const notes = page?.notes?.filter((m) => !m.includes('화면 밖에서')) ?? []
  return (
    <div className="page home" data-view="home" data-persona={looksLikeSituation(persona) ? 'situation' : personaMark(persona, on)}>{/* 상황의 id는 문서에 적지 않는다 (SI9) */}
      <HomeBoard
        {...board}
        header={
          <h2>
            {page?.title ?? '\u00a0'}
            <span className="page__sub">{subtitle}</span>
          </h2>
        }
        view={page ?? EMPTY}
        sections={page ? sectionsOf(page) : []}
        sectionsOf={sectionsOf}
        covered={on}
        ready={!!page}
        sample={!!sample}
        pageNote={page?.note}
      >
        {sample}
        {page?.problems && (
          <div className="home__problems" role="status" data-home-problems data-focus-rest inert={focus}>
            {on ? (
              '내 카드 파일에 고칠 것이 있다'
            ) : (
              <ul>
                {page.problems.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {notes.length > 0 && (
          <ul className="home__notes" role="status" data-home-notes data-focus-rest inert={focus}>
            {(on ? ['내 카드에 확인할 것이 있다'] : notes).map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
      </HomeBoard>
      {!page && (
        <div data-focus-rest inert={focus}>
          {rest}
        </div>
      )}
      {page && offAreas.length > 0 && (
        <p className="home__off" data-off-areas data-focus-rest inert={focus}>
          맡지 않는 영역: {offAreas.map((a) => a.label).join(' · ')} — 설정에서 바꿀 수 있다
        </p>
      )}
    </div>
  )
}
const EMPTY: HomeView = { id: '', persona: '', route: '', title: '', view: 'home', sections: [] }
