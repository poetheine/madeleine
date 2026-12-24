import { PUBLIC } from '@madeleine/db/user-folder'
import { formatKst } from '@madeleine/foundry/lib'
import { PLACE_LABELS, type Book } from '../model/types'
import { HowToImport } from './HowToImport'

// 책의 안내 둘: 파일에 아직 안 들어간 고침 · 파일보다 오래된 DB 사본. 책별 메인과 글 목록이 함께 쓴다. shownId = 화면에 찍을 책 id (갈무리 보기에서는 가림 글자)
export function BookNotices({ book, shownId }: { book: Book; shownId: string }) {
  return (
    <>
      {book.clash && (
        <p className="stale-note">{PLACE_LABELS.shelf}의 같은 id의 책이 가려졌다. {PLACE_LABELS.shelf} 목록의 id와 폴더 이름을 바꾸면 다시 보인다</p>
      )}
      {book.pendingEdits > 0 && (
        <p className="stale-note">
          화면에서 고친 것 중 파일에 아직 안 들어간 것이 <strong>{book.pendingEdits}개</strong> 있다 → 책 화면의
          “고친 것을 파일에 적기”를 누른다
          {!PUBLIC && book.place !== 'shelf' && (
            <>
              . 터미널로는 이 앱의 저장소에서 <code>pnpm db:export {shownId} --candidate</code> · 책 폴더에서 <code>pnpm manifest:apply</code> · 다시{' '}
              <code>pnpm db:import {shownId}</code>
            </>
          )}
        </p>
      )}
      {book.fresh === false && (
        <p className="stale-note">
          DB 사본이 <code>{book.manifest}</code> 파일보다 오래됐다 (들여온 시각 {formatKst(book.importedAt)}) → <HowToImport shownId={shownId} />
        </p>
      )}
    </>
  )
}
