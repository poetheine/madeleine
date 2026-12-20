import { useId, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { STATUS_LABELS, useBooks } from '../../../entities/book'
import { sceneAt, setsOfBook, useSets, useShownSet, type Scene } from '../../../entities/character-set'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { MASK, useMock } from '@madeleine/foundry/lib'
import { CaptureHidden } from '@madeleine/foundry/ui'
import { bookPath, postsPath, setPath, writerPath, type WriterPlace } from '../../../shared/lens'
import { SideLink } from '@madeleine/shell'
import './writer-side.css'

// 책 안의 옆 패널 = 그 책의 차례 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-2절): ← 책 목록 · 책 이름과 상태 · 메인 · 글 · 세트(연 세트 아래에 장면)
export function BookSide({ bookId, at, set }: { bookId: string } & Pick<WriterPlace, 'at' | 'set'>) {
  const { state } = useBooks()
  const { on } = useMock()
  const link = useCaptureLink()
  const shown = useShownSet()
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
          <SideLink {...link(setPath(bookId))} active={!!set && (on || (!set.name && !shown))}>
            세트
          </SideLink>
          <li>{on ? <CaptureHidden what="세트 목록" /> : <BookSets key={bookId} bookId={bookId} set={set} />}</li>
        </ul>
      </div>
    </>
  )
}

const Note = ({ children }: { children: ReactNode }) => <p className="side-nest__note">{children}</p>

// 이 책의 세트. 연 세트의 장면은 본문이 읽은 것을 그대로 본다 (entities/character-set/model/shown.ts)
function BookSets({ bookId, set }: { bookId: string; set: WriterPlace['set'] }) {
  const { state } = useSets()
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
