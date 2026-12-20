import { Icon } from '@madeleine/icons'
import { useTerms } from '@madeleine/foundry/lib'
import { useEffect, useMemo, useState, type DragEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import {
  defaultPersona,
  isShellOnly,
  orderedPersonas,
  personaName,
  usePersona,
  usePersonaNavigate,
  usePersonaPrefs,
  usePersonas,
  type PersonaChoice,
  type PersonaDef,
} from '@madeleine/foundry/persona'

// 페르소나 관리 (docs/spec/spec-persona-admin.md): 내 배지 메뉴에 보일 페르소나 · 순서 · 기본을 고른다. 정의는 바꾸지 않는다 (저장소의 코드 · JSON)
// 어느 페르소나에서 열어도 같은 화면 (휴지통과 같은 길). 저장은 한 번에 (PUT /api/portal/personas)
// 순서: 끌어 옮기기. 마우스 없이도 되게 손잡이에 초점을 두고 ↑ · ↓ 키로 옮긴다

const statusOf = (p: PersonaDef) => (p.contentReady ? '데이터 있음' : p.pages ? '일부 화면에 데이터 (페이지 스키마)' : '껍데기만')
const keyOf = (rows: PersonaChoice[]) => JSON.stringify(rows.map((r) => [r.persona.id, r.enabled, r.isDefault]))

export function PersonaAdminPage() {
  const terms = useTerms()
  const list = usePersonas()
  const current = usePersona()
  const { prefs, error, save } = usePersonaPrefs()
  const switchTo = usePersonaNavigate()
  const saved = useMemo(() => orderedPersonas(list, prefs), [list, prefs])
  const [rows, setRows] = useState<PersonaChoice[]>(saved)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  useEffect(() => setRows(saved), [saved])

  const dirty = keyOf(rows) !== keyOf(saved)
  const enabledCount = rows.filter((r) => r.enabled).length
  // 지금 기본으로 열릴 페르소나 (정한 것이 없으면 메뉴 맨 위)
  const effectiveDefault = defaultPersona(
    rows.map((r) => r.persona),
    rows.map((r, i) => ({ id: r.persona.id, enabled: r.enabled, position: i, isDefault: r.isDefault })),
  )

  const moveTo = (from: number, to: number) =>
    setRows((rs) => {
      if (from === to || to < 0 || to >= rs.length) return rs
      const next = [...rs]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      return next
    })
  const toggle = (i: number) =>
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, enabled: !r.enabled, isDefault: r.enabled ? false : r.isDefault } : r))) // 끄면 기본도 풀린다
  const setDefault = (i: number) => setRows((rs) => rs.map((r, k) => ({ ...r, isDefault: k === i, enabled: k === i ? true : r.enabled })))

  const onDragStart = (i: number) => (e: DragEvent) => {
    setDragFrom(i)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(i))
  }
  const onDragOver = (i: number) => (e: DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOver !== i) setDragOver(i)
  }
  const onDrop = (i: number) => (e: DragEvent) => {
    e.preventDefault()
    const from = dragFrom ?? Number(e.dataTransfer.getData('text/plain'))
    if (Number.isInteger(from)) moveTo(from, i)
    setDragFrom(null)
    setDragOver(null)
  }
  const onHandleKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const to = e.key === 'ArrowUp' ? i - 1 : i + 1
    moveTo(i, to)
    // 옮긴 자리의 손잡이로 초점을 따라간다
    requestAnimationFrame(() => document.querySelectorAll<HTMLButtonElement>('.persona-admin__handle')[Math.max(0, Math.min(rows.length - 1, to))]?.focus())
  }

  const submit = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await save(rows.map((r, i) => ({ id: r.persona.id, enabled: r.enabled, position: i, isDefault: r.isDefault })))
      setMessage({ tone: 'ok', text: `저장함 · 메뉴에 ${enabledCount}개 · 기본 ${personaName(effectiveDefault)}` })
    } catch (e) {
      setMessage({ tone: 'error', text: `저장하지 못함: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <header className="page__head">
        <h2>
          페르소나 관리
          <span className="page__sub">
            배지 메뉴에 보일 것 · 순서 · 기본 — 켠 것 {enabledCount} / 전체 {rows.length}
          </span>
        </h2>
        <div className="page__actions">
          <button type="button" disabled={!dirty || busy} onClick={() => setRows(saved)}>
            되돌리기
          </button>
          <button type="button" className="selected" disabled={!dirty || busy || enabledCount === 0} onClick={submit}>
            {busy ? '저장 중…' : '저장'}
          </button>
        </div>
      </header>
      <p className="muted">
        손잡이(≡)를 끌어 순서를 바꾼다 (손잡이에 초점을 두고 ↑ · ↓ 키로도). <strong>기본</strong>은 처음 들어올 때 열리는 페르소나 — 정하지 않으면 메뉴 맨 위.
        {terms && (
          <>
            {' '}
            정의(활동 · 화면 · 메시지)는 저장소의 코드 · <code>schemas/personas</code>에서 고친다.
          </>
        )}
      </p>
      {error && <p className="error">고름을 읽지 못함 (모두 보이는 중): {error}</p>}
      {message && <p className={message.tone === 'ok' ? 'save-note' : 'error'}>{message.text}</p>}
      {enabledCount === 0 && <p className="error">하나는 켜야 한다</p>}
      <ol className="persona-admin" onDragEnd={() => (setDragFrom(null), setDragOver(null))}>
        {rows.map((r, i) => {
          const p = r.persona
          const isDefault = p.id === effectiveDefault.id
          return (
            <li
              key={p.id}
              className={[
                'persona-admin__row',
                r.enabled ? '' : 'is-off',
                dragFrom === i ? 'is-dragging' : '',
                dragOver === i && dragFrom !== null && dragFrom !== i ? (dragFrom < i ? 'is-drop-after' : 'is-drop-before') : '',
              ]
                .filter(Boolean)
                .join(' ')}
              draggable
              onDragStart={onDragStart(i)}
              onDragOver={onDragOver(i)}
              onDrop={onDrop(i)}
            >
              <button
                type="button"
                className="persona-admin__handle"
                aria-label={`${personaName(p)} 순서 옮기기 (${i + 1}번째, ↑ · ↓ 키)`}
                title="끌어 옮기기 · ↑ ↓ 키"
                onKeyDown={onHandleKey(i)}
              >
                <Icon name="grip" />
              </button>
              <label className="persona-admin__toggle">
                <input type="checkbox" checked={r.enabled} onChange={() => toggle(i)} aria-label={`${personaName(p)} 메뉴에 보임`} />
                <span className="side-title__badge side-title__badge--persona" style={{ background: p.accent }} aria-hidden>
                  {p.badge}
                </span>
                <strong>{personaName(p)}</strong>
                {p.id === current.id && <span className="side-title__note">지금</span>}
              </label>
              <label className={`persona-admin__default${isDefault ? ' is-default' : ''}`} title="처음 들어올 때 열리는 페르소나">
                <input type="radio" name="default-persona" checked={r.isDefault} disabled={!r.enabled} onChange={() => setDefault(i)} aria-label={`${personaName(p)} 기본으로`} />
                {isDefault ? (r.isDefault ? '기본' : '기본 (메뉴 맨 위)') : '기본으로'}
              </label>
              <span className="persona-admin__meta">
                <span>
                  <span className={isShellOnly(p) ? 'muted' : undefined}>{statusOf(p)}</span>
                  <span className="muted"> · 메시지 {p.messages?.length ?? 0}줄 · 첫 주소 {p.home}</span>
                </span>
                {terms && p.source && <span className="persona-admin__source">{p.source}</span>}
              </span>
              <Link
                className="persona-admin__open"
                to={p.home}
                draggable={false}
                onClick={(e) => {
                  // 다른 페르소나로 가는 "열기"도 같은 전환 (새 탭 · 가운데 단추는 브라우저 그대로)
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
                  e.preventDefault()
                  switchTo(p.home)
                }}
              >
                열기
              </Link>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
