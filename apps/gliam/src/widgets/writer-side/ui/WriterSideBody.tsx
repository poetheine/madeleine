import { useBooks } from '../../../entities/book'
import { useSets } from '../../../entities/character-set'
import { getManifest, groupId, mockManifest } from '../../../entities/manifest'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { useFetch } from '@madeleine/foundry/api'
import { BRUNCH_BOOK } from '../../../shared/config'
import { useMock } from '@madeleine/foundry/lib'
import { CaptureHidden } from '@madeleine/foundry/ui'
import { type ScopeItem } from '@madeleine/foundry/persona'
import { bookPath, setPath, writerPath, writerPlace } from '../../../shared/lens'
import { PUBLIC } from '@madeleine/db/user-folder'
import { SideGroup, SideLink, type SideLinkProps } from '@madeleine/shell'
import { BookSide } from './BookSide'
import { WorksBody } from './WorksBody'

// 작가 옆 패널 몸: 책 안이면 그 책의 차례(BookSide), 밖이면 작업 공간(깊이 2)에 따라 Books = books.json의 책 · Brunch = 매거진 · 브런치북

// 책 · 묶음 고리: 갈무리 보기에서는 href가 촬영용 주소(<앞머리>/books · <앞머리>/brunch)이고 누르면 실제 주소로 간다 (features/capture-view useCaptureLink)
function PrivateSideLink({ to, ...rest }: SideLinkProps) {
  return <SideLink {...useCaptureLink()(to)} {...rest} />
}

// 고리 뒤의 점
const Dot = ({ label }: { label: string }) => <span className="side-book__dot" aria-label={label} title={label} />

function BooksBody({ pathname }: { pathname: string }) {
  const { state } = useBooks()
  return (
    <SideGroup label="책">
      <SideLink to={writerPath('/books')} active={pathname === writerPath('/books')}>
        전체 목록
      </SideLink>
      {state.status === 'loading' && <p className="side-panel__title">읽는 중…</p>}
      {state.status === 'error' && <p className="side-panel__title error">목록을 읽지 못함</p>}
      {state.status === 'ready' &&
        state.data.books.map((b) => (
          <PrivateSideLink key={b.id} to={bookPath(b.id)} active={false} title={`${b.title} — ${b.path}`} mark={b.hasManifest && <Dot label="매니페스트 있음" />}>
            {b.title}
          </PrivateSideLink>
        ))}
    </SideGroup>
  )
}

function BrunchBody({ pathname, book }: { pathname: string; book: string }) {
  const manifest = useFetch(() => getManifest(book), [book])
  const { seed } = useMock()
  return (
    <SideGroup label="매거진 · 브런치북">
      <SideLink to={writerPath('/brunch')} active={pathname === writerPath('/brunch')}>
        전체 목록
      </SideLink>
      {manifest.state.status === 'loading' && <p className="side-panel__title">읽는 중…</p>}
      {manifest.state.status === 'error' && <p className="side-panel__title error">목록을 읽지 못함</p>}
      {manifest.state.status === 'ready' &&
        (seed !== null ? mockManifest(manifest.state.data, seed) : manifest.state.data).groups.map((g, i) => {
          const id = groupId(g, i)
          return (
            <PrivateSideLink key={id} to={writerPath(`/brunch/${id}`)} active={pathname === writerPath(`/brunch/${id}`)} mark={g.include && <Dot label="책에 넣음" />}>
              {g.title ?? '(이름 없음)'}
            </PrivateSideLink>
          )
        })}
    </SideGroup>
  )
}

// 책 밖의 세트 (<앞머리>/set, 이슈 #85): 옆 패널 = 세트 목록 (~/.gliam/sets.json). 원고 자리와 겹친 세트는 막힘 + 까닭 (누를 수 없음)
function SetsBody({ current }: { current?: string }) {
  const { state } = useSets()
  return (
    <SideGroup label="세트">
      <SideLink to={setPath()} active={!current}>
        전체 목록
      </SideLink>
      {state.status === 'loading' && <p className="side-panel__title">읽는 중…</p>}
      {state.status === 'error' && <p className="side-panel__title error">목록을 읽지 못함</p>}
      {state.status === 'ready' &&
        state.data.sets.map((s) =>
          s.status === 'ready' ? (
            <SideLink key={s.name} to={setPath(undefined, s.name)} active={current === s.name}>
              {s.title}
            </SideLink>
          ) : (
            <p key={s.name} className="side-panel__title muted" title={s.reason}>
              {s.title} — {s.status === 'refused' ? '막힘' : '없음'}
            </p>
          ),
        )}
    </SideGroup>
  )
}

export function WriterSideBody({ pathname, scope }: { pathname: string; scope: ScopeItem }) {
  const { on } = useMock()
  const { bookId, at, set } = writerPlace(pathname)
  if (bookId !== undefined) return <BookSide bookId={bookId} at={at} set={set} />
  // 세트는 아직 갈무리 준비가 안 된 화면 (app/capture-ready.ts) — 켬이면 옆 패널의 세트 이름도 숨김 한 줄
  if (set) return on ? <CaptureHidden what="세트 목록" /> : <SetsBody current={set.name} />
  if (import.meta.env.DEV && !PUBLIC && scope.id === 'works') return <WorksBody pathname={pathname} />
  return scope.id === 'brunch' && BRUNCH_BOOK ? <BrunchBody pathname={pathname} book={BRUNCH_BOOK} /> : <BooksBody pathname={pathname} />
}
