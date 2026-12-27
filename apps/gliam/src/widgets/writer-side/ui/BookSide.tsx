import { useId, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { STATUS_LABELS, useBooks } from '../../../entities/book'
import { sceneAt, setsOfBook, useHidesSets, useSets, useShownSet, type Scene } from '../../../entities/character-set'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { captureAddress, MASK, useMock } from '@madeleine/foundry/lib'
import { CaptureHidden } from '@madeleine/foundry/ui'
import { bookDocsPath, bookPath, postsPath, setPath, writerPath, type WriterPlace } from '../../../shared/lens'
import { SideLink } from '@madeleine/shell'
import './writer-side.css'

// 책 안의 옆 패널 = 그 책의 차례 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-2절): ← 책 목록 · 책 이름과 상태 · 메인 · 글 · 세트(연 세트 아래에 장면)
export function BookSide({ bookId, at, set }: { bookId: string } & Pick<WriterPlace, 'at' | 'set'>) {
  const { state } = useBooks()
  const { on } = useMock()
  const link = useCaptureLink()
  const title = useId()
  const book = state.status === 'ready' ? state.data.books.find((b) => b.id === bookId) : undefined
  return (
    <>
      <div className="side-group">
        <ul aria-label="책 밖으로">
          <SideLink to={writerPath('/books')} active={false}>
            <span aria-hidden>← </span>책 목록
          </SideLink>
        </ul>
      </div>
      <div className="side-group">
        <div className="side-book">
          <span className="side-book__title" id={title}>
            {book?.title ?? (on ? MASK : bookId)}
          </span>
          {book && (
            <span className="side-book__status">
              {STATUS_LABELS[book.status] ?? book.status} · v{book.version}
            </span>
          )}
        </div>
        <ul aria-labelledby={title}>
          <SideLink {...link(bookPath(bookId))} active={at === 'main'}>
            메인
          </SideLink>
          <SideLink {...link(postsPath(bookId))} active={at === 'posts'}>
            글
          </SideLink>
          {on ? (
            <>
              <SideLink {...link(setPath(bookId))} active={!!set}>
                세트
              </SideLink>
              <li>
                <CaptureHidden what="세트 목록" />
              </li>
            </>
          ) : (
            <SetRows key={bookId} bookId={bookId} set={set} noSet={book && !!book.noSet} />
          )}
          {book?.docs?.draft && <DocsLink to={bookDocsPath(bookId, 'draft')}>원문</DocsLink>}
          {book?.docs?.desk && <DocsLink to={bookDocsPath(bookId, 'desk')}>데스크</DocsLink>}
        </ul>
      </div>
    </>
  )
}

// 책의 문서로 가는 줄 (이슈 #217 걸음 5). 다른 앱의 쪽이라 라우터를 지나지 않고 통째로 옮긴다. 갈무리 보기에서는 useCaptureLink처럼 촬영용 주소를 보이고, 누르면 실제 주소로 간다
function DocsLink({ to, children }: { to: string; children: string }) {
  const { on } = useMock()
  const shown = (on && captureAddress(to)) || to
  return (
    <li>
      <a
        className="side-link"
        href={shown}
        title={children}
        onClick={(e) => {
          if (shown === to || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
          e.preventDefault()
          window.location.assign(to)
        }}
      >
        <span className="side-link__text">
          {children}
          <span aria-hidden> ↗</span>
        </span>
      </a>
    </li>
  )
}

const Note = ({ children }: { children: ReactNode }) => <p className="side-nest__note">{children}</p>

// 세트 줄과 그 아래의 목록. 세트를 쓰지 않는 책이고 묶인 것도 없으면 둘 다 서지 않는다 (이슈 #218)
function SetRows({ bookId, set, noSet }: { bookId: string; set: WriterPlace['set']; noSet: boolean | undefined }) {
  const { state } = useSets()
  const shown = useShownSet()
  if (useHidesSets(noSet, state, bookId)) return null
  return (
    <>
      <SideLink to={setPath(bookId)} active={!!set && !set.name && !shown}>
        세트
      </SideLink>
      <li>
        <BookSets bookId={bookId} set={set} state={state} />
      </li>
    </>
  )
}

// 이 책의 세트. 연 세트의 장면은 본문이 읽은 것을 그대로 본다 (entities/character-set/model/shown.ts)
function BookSets({ bookId, set, state }: { bookId: string; set: WriterPlace['set'] } & Pick<ReturnType<typeof useSets>, 'state'>) {
  const shown = useShownSet()
  if (state.status === 'loading') return <Note>세트를 읽는 중…</Note>
  if (state.status === 'error') return <Note>세트 목록을 읽지 못함</Note>
  const sets = setsOfBook(state.data.sets, bookId)
  if (!sets.length) return <Note>묶인 세트 없음</Note>
  return (
    <ul className="side-nest" aria-label="이 책의 세트">
      {sets.map((s) => {
        const scenes = set && shown?.name === s.name ? shown.scenes : []
        const open = shown ? shown.name === s.name : set?.name === s.name
        return [
          // 무대에서는 고른 장면 줄이 밝다 — 밝은 줄은 하나
          <SideLink key={s.name} to={setPath(bookId, s.name)} active={!!set && open && !(set.view === '' && scenes.length)}>
            {s.title}
          </SideLink>,
          scenes.length > 0 && (
            <li key={`${s.name}/`}>
              <SceneLinks label={`${s.title}의 장면`} base={setPath(bookId, s.name)} scenes={scenes} stage={set?.view === ''} />
            </li>
          ),
        ]
      })}
    </ul>
  )
}

// 장면 줄: 누르면 그 장면을 고른 무대. 인물은 적지 않는다 — 무대가 그 장면의 첫 인물을 고른다
function SceneLinks({ label, base, scenes, stage }: { label: string; base: string; scenes: Scene[]; stage: boolean }) {
  const now = sceneAt(scenes, new URLSearchParams(useLocation().search).get('scene'))
  return (
    <ul className="side-nest" aria-label={label}>
      {scenes.map((s) => (
        <SideLink key={s.order} to={`${base}?scene=${s.order}`} active={stage && s.order === now?.order} title={`${s.order}. ${s.title}`}>
          {s.order}. {s.title}
        </SideLink>
      ))}
    </ul>
  )
}
