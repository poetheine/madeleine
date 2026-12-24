import { Link } from 'react-router'
import { useBooks } from '../../../entities/book'
import { SetCards, unboundSets, unknownBooks, type useSets } from '../../../entities/character-set'
import { useMock } from '@madeleine/foundry/lib'
import { CaptureHidden, Loadable } from '@madeleine/foundry/ui'
import { setPath } from '../../../shared/lens'

// 책 목록 아래: 아직 어느 책에도 묶이지 않은 세트 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-3절). 모르는 책 id만 적은 세트도 여기.
// 갈무리 보기에서는 세트 이름을 가릴 줄 모르므로 묻지도 그리지도 않는다
type Sets = Pick<ReturnType<typeof useSets>, 'state'>
export function UnboundSets({ state }: Sets) {
  return useMock().on ? <CaptureHidden what="세트 목록" /> : <Unbound state={state} />
}

function Unbound({ state }: Sets) {
  const books = useBooks().state
  if (books.status === 'loading' || state.status === 'loading') return null
  if (state.status === 'ready' && state.data.from === 'none' && !state.data.sets.length) return null // 세트를 쓰지 않는 사람에게는 칸도 없다
  // 책 목록을 못 읽으면 어느 것이 묶였는지 모른다 → 모두 보인다 (세트로 가는 길은 남게)
  const known = books.status === 'ready' ? books.data.books.map((b) => b.id) : null
  return (
    <section aria-labelledby="unbound-sets">
      <h3 className="section-title" id="unbound-sets">
        {known ? '아직 책에 묶이지 않은 세트' : '세트'}
      </h3>
      <Loadable state={state}>
        {({ from, sets }) => {
          const list = known ? unboundSets(sets, known) : sets
          if (from === 'broken') return <p className="error">세트 목록 파일을 읽지 못했다 (JSON 배열이 아님)</p>
          if (!list.length) return <p className="muted">{sets.length ? '없음 — 세트가 모두 책에 묶여 있다' : '없음 — 세트 목록 파일이 비어 있다'}</p>
          return (
            <SetCards
              sets={list}
              label="아직 책에 묶이지 않은 세트"
              hrefOf={(name) => setPath(undefined, name)}
              note={(s) => (known && s.books.length ? `모르는 책: ${unknownBooks(s.books, known).join(' · ')}` : '')}
            />
          )
        }}
      </Loadable>
      <p className="muted">
        <Link to={setPath()}>세트 전체 목록</Link> · 세트 노트 Frontmatter의 <code>books</code> 칸에 책 id를 적으면 그 책 안으로 들어간다
      </p>
    </section>
  )
}
