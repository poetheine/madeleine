import { Icon } from '@madeleine/icons'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { MY_PERSONA_APP } from '@schemas/my-persona-home'
import { situationBadge } from '@schemas/situation-schema'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { baseOf, orderedPersonas, usePersonaPrefs, usePersonas } from '@madeleine/foundry/persona'
import { Button } from '@madeleine/foundry/ui'
import { createPersona, freshColor, useMyPersonas } from '@/entities/my-persona'
import { landOn, nameProblem, useSituations } from '@/entities/situation'
import { Modal } from '@/widgets/persona-home/ui/Modal'

// 새 페르소나: 이름 하나만 묻는다. 만들면 그 홈으로 간다 (이슈 #21 걸음 4, docs/plan/plan-persona-create.md 5절). 여는 것은 `페르소나 관리`의 단추뿐이다.
// 갈무리 보기를 켠 동안은 열리지 않는다 (docs/security/security-persona-create.md PC24)
export function NewPersona({ open, onClose, onTurnOn }: { open: boolean; onClose: () => void; onTurnOn: (id: string) => void }) {
  const { edit } = useMyPersonas()
  const situations = useSituations()
  const list = usePersonas()
  const { prefs } = usePersonaPrefs()
  const { on } = useMock()
  const navigate = useNavigate()
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const name = label.trim().normalize('NFC')
  const why = name && nameProblem(name)
  const same = orderedPersonas(list, prefs).filter((c) => c.persona.label === name)
  const resting = same.length > 0 && same.every((c) => !c.enabled) ? same[0].persona : null
  const close = () => {
    setError('')
    setLabel('')
    onClose()
  }
  const go = async () => {
    if (!name || why || busy || on) return
    setBusy(true)
    setError('')
    try {
      const color = freshColor(list.flatMap((p) => p.accent ?? []))
      const { id, seen } = await createPersona({ label: name, color })
      edit((all) => [...all, { id, seen, label: name, badge: situationBadge({ label: name }), color }])
      close()
      landOn({ at: 'badge' })
      navigate(`${baseOf({ id, app: MY_PERSONA_APP })}/home`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open && !on}
      small
      locked={busy} // 만드는 동안 닫으면 닫은 뒤에 새 홈으로 옮겨 간다
      title="새 페르소나"
      onClose={close}
      onSubmit={() => void go()}
      actions={
        <>
          <Button label="그만두기" disabled={busy} onClick={close} />
          <Button label="만들기" kind="primary" submit disabled={!name || !!why || busy || on} />
        </>
      }
    >
      <div className="sit-new">
        {error && <p className="error" role="alert">{errorReason(error, on) || '만들지 못했다'}</p>}
        <label className="sit-field">
          <span>이름</span>
          <input type="text" autoComplete="off" value={label} aria-invalid={why ? true : undefined} aria-describedby={why ? 'persona-new-why' : undefined} onChange={(e) => setLabel(e.target.value)} />
        </label>
        {why && <p className="error sit-why" id="persona-new-why"><Icon name="info-circle" />{why}</p>}
        <div role="status">
          {resting ? (
            <p>
              같은 이름을 꺼 두었다. <Button label={`${resting.label} 켜기`} size="sm" disabled={busy} onClick={() => (close(), onTurnOn(resting.id))}>켜기</Button>
            </p>
          ) : (
            same.length > 0 && <p>같은 이름이 이미 있다. 그래도 만들 수 있다.</p>
          )}
        </div>
        <p className="muted">
          끝이 있는 일이면 상황이 맞다.{' '}
          {situations.status !== 'off' && <Button label="새 상황…" size="sm" disabled={busy} onClick={() => (close(), situations.make(true))} />}
        </p>
      </div>
    </Modal>
  )
}
