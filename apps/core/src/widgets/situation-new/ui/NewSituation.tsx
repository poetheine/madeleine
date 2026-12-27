import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { useOwnPersona, useOwnUnread, usePersona } from '@madeleine/foundry/persona'
import { Button, ButtonProvider, CaptureHidden } from '@madeleine/foundry/ui'
import { ALL_SITUATIONS, createSituation, homeOfSituation, landOn, madeSituation, nameProblem, takeLanding, useSituations } from '@/entities/situation'
import { useHomePieces } from '@/widgets/persona-home'
import { Modal } from '@/widgets/persona-home/ui/Modal'

// 상황 만들기: 이름 하나만 묻는다. 만들면 바로 들어간다 (docs/spec/spec-situations.md 5-2절). 여는 것은 배지 메뉴와 `모든 상황…`의 단추 (useSituations().make).
// 갈무리 보기에서는 칸을 그리지 않는다 — 쓰던 이름은 끄면 이어진다 (docs/security/security-situations.md SI9)
export function NewSituation() {
  const { making, make, edit } = useSituations()
  const { on } = useMock()
  const { button } = useHomePieces()
  const { id: at } = usePersona()
  const own = useOwnPersona()
  const unread = useOwnUnread() // 빌린 페르소나를 from으로 보내지 않는다
  const navigate = useNavigate()
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [opened, setOpened] = useState(making) // 한 번도 열지 않은 화면에는 빈 창도 두지 않는다. 닫은 뒤에는 남겨 둔다 — dialog가 초점을 되돌리게
  if (making && !opened) setOpened(true)
  // 새 상황에 들어왔으면 초점은 배지에 — 지금 어디인지 읽히고, 나오는 메뉴도 거기 있다
  useEffect(() => {
    if (takeLanding('badge')) document.querySelector<HTMLElement>('.persona-badge')?.focus()
  }, [at])
  const name = label.trim()
  const why = name && nameProblem(name)
  const close = () => {
    setError('')
    setLabel('')
    make(false)
  }
  const go = async () => {
    if (!name || why || busy || on || unread) return
    setBusy(true)
    setError('')
    try {
      const made = await createSituation({ label: name, from: own.id })
      edit((list) => [...list, madeSituation(made, name)])
      close()
      landOn({ at: 'badge' })
      navigate(homeOfSituation(made.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ButtonProvider value={button}>
      {opened && (
        <Modal
          open={making}
          small
          locked={busy} // 만드는 동안 닫으면 닫은 뒤에 새 상황으로 옮겨 간다
          title="새 상황"
          onClose={close}
          onSubmit={() => void go()}
          actions={
            <>
              <Button label="그만두기" disabled={busy} onClick={close} />
              <Button label="만들기" kind="primary" submit disabled={!name || !!why || busy || on || unread} />
            </>
          }
        >
          <div className="sit-new">
            {error && <p className="error" role="alert">{errorReason(error, on) || '만들지 못했다'}</p>}
            {unread && <p className="muted" role="status">만든 페르소나를 아직 읽지 못해 지금은 만들 수 없다</p>}
            <p>하던 일 하나에 필요한 링크와 키워드만 모아 본다. 있던 자료는 그대로다.</p>
            {on ? (
              <CaptureHidden what="상황의 이름" />
            ) : (
              <label className="sit-field">
                <span>이름</span>
                <input type="text" autoComplete="off" value={label} aria-invalid={why ? true : undefined} aria-describedby={why ? 'sit-new-why' : undefined} onChange={(e) => setLabel(e.target.value)} />
              </label>
            )}
            {why && <p className="error" id="sit-new-why">{why}</p>}
            <p>
              <Link to={ALL_SITUATIONS} aria-disabled={busy || undefined} onClick={(e) => (busy ? e.preventDefault() : close())}>치워 둔 것과 지운 것 보기</Link>
            </p>
          </div>
        </Modal>
      )}
    </ButtonProvider>
  )
}
