import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { LoginNo } from '@/entities/login'
import { Button } from '@madeleine/foundry/ui'

// 비밀번호 칸: 지금 것 · 새것 · 새것 한 번 더. 두 새것이 다르면 보내지 않는다. 친 글은 화면의 상태에 두지 않는다 — 보낼 때 꺼내고, 답을 받으면 비운다 (security-login.md LG14 · LG16)
export function PasswordForm({ old, fresh, go, doing, danger, busy, onGo, onAskOld, onCancel, children }: {
  old: boolean // 지금 비밀번호를 묻는다
  fresh: boolean // 새 비밀번호를 받는다
  go: string
  doing: string
  danger?: boolean
  busy: boolean
  onGo: (old: string | undefined, fresh: string) => Promise<void>
  onAskOld?: () => void // 지금 비밀번호도 있어야 한다고 한다 → old를 켜 준다
  onCancel?: () => void
  children?: ReactNode
}) {
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const was = useRef<HTMLInputElement>(null)
  const next = useRef<HTMLInputElement>(null)
  const twice = useRef<HTMLInputElement>(null)
  const [seen, setSeen] = useState(false)
  const [said, setSaid] = useState<{ text: string; at: 'old' | 'fresh' | 'again' | 'go' } | null>(null)
  const [wait, setWait] = useState(0)
  const mounted = useRef(false)
  useEffect(() => {
    // 단추를 눌러 선 폼이면 첫 칸으로. 처음부터 서 있는 폼(정하지 않은 앱)은 초점을 가져가지 않는다
    if (onCancel && !mounted.current) (was.current ?? next.current ?? form.current?.querySelector<HTMLElement>('button[type=submit]'))?.focus()
    mounted.current = true
  }, [onCancel])
  // 폼을 연 뒤에 생긴 칸으로
  const asks = useRef(false)
  useEffect(() => {
    if (!old || !asks.current) return
    asks.current = false
    was.current?.focus()
  }, [old])
  useEffect(() => {
    if (!wait) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || wait) return
    const [a, b] = [was.current?.value, next.current?.value ?? '']
    setSeen(false)
    if (old && !a) return setSaid({ text: '지금 비밀번호를 칩니다.', at: 'old' }), was.current?.focus()
    if (fresh && !b) return setSaid({ text: '새 비밀번호를 칩니다.', at: 'fresh' }), next.current?.focus()
    const c = twice.current?.value
    if (fresh && c !== b) return setSaid({ text: c ? '두 비밀번호가 다릅니다. 다시 칩니다.' : '새 비밀번호를 한 번 더 칩니다.', at: 'again' }), twice.current?.focus()
    setSaid(null)
    try {
      await onGo(a, b)
      form.current?.reset()
    } catch (err) {
      const no = err instanceof LoginNo ? err : new LoginNo('away', '하지 못했습니다. 다시 누릅니다.')
      if (no.no === 'wrong') {
        if (was.current) was.current.value = ''
        setSaid({ text: '지금 비밀번호가 맞지 않습니다.', at: 'old' })
        was.current?.focus()
      } else if (no.no === 'ask') {
        asks.current = true
        onAskOld?.()
        setSaid({ text: '그사이 10분이 지났거나 다른 곳에서 비밀번호를 정했습니다. 지금 비밀번호도 칩니다.', at: 'old' })
      } else if (no.no === 'weak') {
        setSaid({ text: no.message, at: 'fresh' })
        next.current?.focus()
      } else {
        if (no.no === 'rest') setWait(no.wait || 30)
        setSaid({ text: no.no === 'rest' ? '여러 번 틀렸습니다. 잠시 쉬었다가 다시 할 수 있습니다.' : no.message, at: 'go' })
      }
    }
  }
  const field = (which: 'old' | 'fresh' | 'again', label: string) => (
    <div className="login__field">
      <label htmlFor={`${id}-${which}`}>{label}</label>
      <input ref={{ old: was, fresh: next, again: twice }[which]} id={`${id}-${which}`} type={seen ? 'text' : 'password'} autoComplete={which === 'old' ? 'current-password' : 'new-password'} autoCapitalize="off" spellCheck={false} aria-invalid={said?.at === which || undefined} aria-describedby={`${id}-said`} />
    </div>
  )
  return (
    <form ref={form} className="login__form" method="post" noValidate onSubmit={(e) => void send(e)} onKeyDown={(e) => e.key === 'Escape' && onCancel && !busy && (e.stopPropagation(), onCancel())}>
      <input className="login__who" type="text" autoComplete="username" value="madeleine" readOnly tabIndex={-1} aria-hidden="true" />
      {old && field('old', '지금 비밀번호')}
      {fresh && field('fresh', '새 비밀번호 (10자 이상)')}
      {fresh && field('again', '새 비밀번호 한 번 더')}
      <p id={`${id}-said`} className="login__bad" role="alert">
        {said?.text}
      </p>
      {children}
      <div className="login__acts">
        <Button label={busy ? doing : go} kind={danger ? 'danger' : 'primary'} submit disabled={busy || wait > 0} />
        {(old || fresh) && <Button label={seen ? '비밀번호 가리기' : '비밀번호 보기'} kind="ghost" onClick={() => setSeen(!seen)} />}
        {onCancel && <Button label="취소" disabled={busy} onClick={onCancel} />}
      </div>
      {wait > 0 && <p className="login__note">{wait >= 60 ? `${Math.floor(wait / 60)}분 ${wait % 60}초` : `${wait}초`} 남았습니다. 들어와 있는 브라우저는 그대로 쓸 수 있습니다.</p>}
    </form>
  )
}
