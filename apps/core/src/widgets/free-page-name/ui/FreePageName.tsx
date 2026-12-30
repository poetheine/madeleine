import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { changeFreePage, createFreePage, landPage, pagesOf, useFreePages, type MyPage } from '@/entities/free-page'
import { useHomePieces } from '@/widgets/persona-home'
import { Modal } from '@/widgets/persona-home/ui/Modal'
import { ApiError } from '@madeleine/foundry/api'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { Button, ButtonProvider, CaptureHidden } from '@madeleine/foundry/ui'
import { situationTextProblem } from '@schemas/situation-schema'

// 페이지의 이름 하나를 묻는 창: 새 페이지와 이름 바꾸기 (docs/plan/plan-free-pages.md 6절). 만들면 고치기를 켠 채로 바로 들어간다. 여는 것은 useFreePages().ask.
// 갈무리 보기에서는 칸을 그리지 않는다 (docs/security/security-free-pages.md FP10)
export function FreePageName() {
  const { list, asking, ask } = useFreePages()
  const persona = usePersona()
  const page = asking === null || asking === 'new' ? undefined : list.find((p) => p.id === asking)
  const [last, setLast] = useState<{ key: string; page?: MyPage } | null>(null) // 닫은 뒤에도 남겨 둔다 — dialog가 초점을 되돌리게
  const gone = asking !== null && asking !== 'new' && !page
  useEffect(() => {
    if (gone) ask(null)
  }, [gone, ask])
  useEffect(() => ask(null), [persona.id, ask])
  if (asking !== null && !gone && last?.key !== asking) setLast({ key: asking, page })
  return last && <Named key={last.key} page={page ?? last.page} open={asking === last.key && !gone} taken={pagesOf(list, persona.id)} />
}

function Named({ page, open, taken }: { page?: MyPage; open: boolean; taken: readonly MyPage[] }) {
  const { ask, edit, reload } = useFreePages()
  const { on } = useMock()
  const { button } = useHomePieces()
  const persona = usePersona()
  const navigate = useNavigate()
  const [typed, setTyped] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = typed ?? page?.label ?? ''
  const name = text.trim().normalize('NFC')
  const why = name && situationTextProblem(name, 'label') ? '이름은 40자까지고, 보이지 않는 글자는 받지 않는다' : ''
  const twin = taken.some((p) => p.id !== page?.id && p.label === name)
  const close = () => {
    setTyped(null)
    setError('')
    ask(null)
  }
  const go = async () => {
    if (!name || why || busy || on) return
    if (name === page?.label) return close()
    setBusy(true)
    setError('')
    try {
      if (page) {
        const { seen } = await changeFreePage(page, 'rename', { label: name })
        edit((all) => all.map((p) => (p.id === page.id ? { ...p, seen, label: name } : p)))
        close()
      } else {
        const made = await createFreePage(persona.id, name)
        edit((all) => [...all, made])
        close()
        landPage({ made: made.id })
        navigate(`${persona.base}/b/${made.id}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) reload()
    } finally {
      setBusy(false)
    }
  }
  return (
    <ButtonProvider value={button}>
      <Modal
        open={open}
        small
        locked={busy} // 만드는 동안 닫으면 닫은 뒤에 새 페이지로 옮겨 간다
        title={page ? '이름 바꾸기' : '새 페이지'}
        onClose={close}
        onSubmit={() => void go()}
        actions={
          <>
            <Button label="그만두기" disabled={busy} onClick={close} />
            <Button label={page ? '바꾸기' : '만들기'} kind="primary" submit disabled={!name || !!why || busy || on} />
          </>
        }
      >
        <div className="sit-new">
          {error && <p className="error" role="alert">{errorReason(error, on) || '저장하지 못했다'}</p>}
          {on ? (
            <CaptureHidden what="페이지의 이름" />
          ) : (
            <label className="sit-field">
              <span>이름</span>
              <input type="text" autoComplete="off" value={text} aria-invalid={why ? true : undefined} aria-describedby="free-page-name-say" onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} />
            </label>
          )}
          <p id="free-page-name-say" role="status" className={why ? 'error' : 'muted'}>
            {why || (!on && twin ? '같은 이름의 페이지가 있다. 그대로 써도 된다' : page ? '' : `${persona.label} 안에 생긴다. 끝나면 치울 일이면 상황이 맞다`)}
          </p>
        </div>
      </Modal>
    </ButtonProvider>
  )
}
