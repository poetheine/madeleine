import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { formatKst } from '@madeleine/foundry/lib'
import { bookPath } from '../../../shared/lens'
import { PLACE_LABELS, type Book } from '../model/types'
import './book-notice.css'

// 책의 안내 하나 (이슈 #247, docs/plan/plan-book-drift.md 4절): 파일과 화면이 갈라졌을 때 다음에 누를 것이 첫 줄이다. 여러 가지가 겹치면 급한 하나만:
// 같은 id의 책이 둘 → 파일을 못 읽음 → 둘 다 바뀜 → 화면만 고침 → 파일만 바뀜.
// buttons는 책 화면만 준다. 글 목록 두 화면에는 누를 것이 없어 책 화면으로 보낸다
type Buttons = { write: (label: string) => ReactNode; bring: ReactNode }
export function BookNotices({ book, buttons }: { book: Book; buttons?: Buttons }) {
  const link = useCaptureLink()
  if (book.clash) return <p className="stale-note">{PLACE_LABELS.shelf}의 같은 id의 책이 가려졌다. {PLACE_LABELS.shelf} 목록의 id와 폴더 이름을 바꾸면 다시 보인다</p>
  const at = formatKst(book.importedAt)
  const note = (first: ReactNode, why: ReactNode) => (
    <section className="stale-note book-notice" aria-label="파일과 화면이 다르다">
      <p className="book-notice__next">{first}</p>
      <p>{why}</p>
      <details>
        <summary>왜 이런가</summary>
        <p>원본은 파일이고 이 화면은 사본이다. 들이기는 사본을 통째로 새로 만들고, 적기는 고친 칸만 파일로 보낸다</p>
      </details>
    </section>
  )
  const next = (button?: ReactNode) => (
    <>
      <strong>다음:</strong> {button ?? <Link {...link(bookPath(book.id))}>책 화면에서 보기</Link>}
    </>
  )
  if (book.pendingEdits > 0 && book.differs === null) return note(<strong>글 목록 파일을 먼저 고친다</strong>, `JSON으로 읽지 못했다. 쉼표와 따옴표를 본다. 이 화면은 ${at}에 들인 것이다.`)
  if (book.differs) {
    const n = `화면에서 고친 ${book.differs}칸이`
    if (book.fresh !== false) return note(next(buttons?.write('고친 것을 파일에 적기')), `${n} 아직 파일에 없다.${buttons ? ' 누르면 무엇이 바뀌는지 먼저 보인다.' : ''}`)
    // 둘 다 바뀌었다. 들인 자리가 같을 때만 적기를 권한다 — 서버도 그때만 적는다 (docs/security/security-book-drift.md BD6)
    if (book.seat === 'same') return note(next(buttons?.write('고친 것을 파일에 적기')), `${n} 파일에 없고, 파일도 그사이 바뀌었다. 적기 전에 무엇이 바뀌는지 먼저 보이고, 파일에서도 바뀐 칸이 있으면 거기서 먼저 고른다. 적으면 파일의 바뀐 곳은 그대로 두고 그 칸만 더해 함께 들인다.`)
    if (book.seat === 'other') return note(next(buttons?.write('다른 칸 보기')), `${n} 파일에 없다. 이 화면은 다른 폴더에서 들인 것이다. 그 폴더의 고침이면 원고 폴더를 되돌린 뒤 적고, 필요 없으면 버린 뒤 다시 들인다.`)
    return note(next(buttons?.write('다른 칸 보기')), `${n} 파일에 없고, 파일도 그사이 바뀌었다. 살릴 값은 파일에 옮겨 적고 필요 없는 값은 버린 뒤, “파일에서 다시 들이기”를 누른다.`)
  }
  if (book.fresh === false) return note(next(buttons?.bring), `마지막으로 들인 뒤(${at}) 파일이 바뀌었다. 이 화면은 아직 그 전의 것이다.${buttons ? ' 누르면 이 화면이 파일의 지금 값으로 바뀐다.' : ''}`)
  return null
}
