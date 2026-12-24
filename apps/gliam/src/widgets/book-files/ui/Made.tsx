import { PUBLIC } from '@madeleine/db/user-folder'
import type { ReactNode, Ref } from 'react'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { Button, CaptureHidden } from '@madeleine/foundry/ui'
import type { Made } from '../../../entities/book'
import './book-files.css'

// 만든 뒤: 어느 파일이 생겼나 · 그다음에 할 것. 자리의 글에는 제목이 들어 있어 갈무리 보기에서는 통째로 숨긴다
export function MadeFiles({ made, next, onClose, ref }: { made: Made; next: ReactNode; onClose: () => void; ref?: Ref<HTMLElement> }) {
  const { on } = useMock()
  const [first, ...rest] = made.made
  return (
    <section ref={ref} tabIndex={-1} className="book-files book-files--done" role="status" aria-label="만든 파일">
      {made.imported === false && (
        <p className="error">
          {first ? '파일은 생겼고, ' : ''}DB에 들이지 못했다{errorReason(made.detail ?? '', on) && `: ${made.detail}`}. 고친 뒤 “파일에서 다시 들이기”를 누른다
        </p>
      )}
      {!first ? (
        <p>이미 있던 책이다. 새로 만든 파일은 없다</p>
      ) : on ? (
        <CaptureHidden what="만든 파일의 자리" />
      ) : (
        <p>
          파일을 만들었다: <code>{first}</code>
        </p>
      )}
      {first && <p>{next}</p>}
      {first && <p className="muted">치우려면 {PUBLIC ? '자료 폴더의 writing/books/books.json과 sets.json' : 'Spring의 books.json과 자료 폴더의 sets.json'}에서 그 줄을 빼고 폴더를 지운다. 이 파일들은 git과 DB 백업에 들어가지 않는다.</p>}
      {!on && rest.length > 0 && (
        <details>
          <summary>함께 만든 파일 {rest.length}</summary>
          <ul>
            {rest.map((f) => (
              <li key={f}>
                <code>{f}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Button label="닫기" size="sm" onClick={onClose} />
    </section>
  )
}
