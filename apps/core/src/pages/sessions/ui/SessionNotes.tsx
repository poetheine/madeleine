import { mockSessionFolder, useMock } from '@madeleine/foundry/lib'
import type { SessionRow } from '../model/desk-view'
import { Note, personaLabel, type PersonaLite } from './parts'

// 고른 세션 위의 한 줄 (이슈 #139 단위 8): 다른 페르소나의 세션 · 보관한 세션. 막지 않고 알리기만 한다
export function SessionNotes({
  row,
  folderName,
  persona,
  personas,
  onPersona,
  onManage,
}: {
  row: SessionRow
  folderName: string | null
  persona: PersonaLite
  personas: readonly PersonaLite[]
  onPersona: (p: PersonaLite) => void
  onManage: () => void
}) {
  const { seed } = useMock()
  const home = personas.find((p) => p.id === row.persona)
  const shown = seed !== null && row.folder ? mockSessionFolder(seed, row.folder) : folderName
  const manage = (label: string) => (
    <button type="button" onClick={onManage}>
      {label}
    </button>
  )
  return (
    <>
      {row.persona !== persona.id &&
        (home ? (
          <Note
            action={
              <button type="button" onClick={() => onPersona(home)}>
                {home.label}에서 보기
              </button>
            }
          >
            {home.label}의 <strong>{shown}</strong> 폴더에 있는 세션이다. 주소로 열어 그대로 보인다.
          </Note>
        ) : (
          <Note action={manage('관리에서 보기')}>
            {shown ? (
              <>
                <strong>{shown}</strong> 폴더의 세션인데, 그 폴더가 {personaLabel(personas, null)}이라 목록에는 없다.
              </>
            ) : (
              '폴더가 없는 세션이라 목록에는 없다.'
            )}
          </Note>
        ))}
      {row.state === 'archived' && (
        <Note action={manage('관리에서 Live로')}>
          <strong>보관한 세션</strong>이다. {row.reopened ? '보관한 뒤에 다시 쓰였다.' : '다시 쓰이기 전에는 새 글을 기다리지 않는다.'}
        </Note>
      )}
    </>
  )
}
