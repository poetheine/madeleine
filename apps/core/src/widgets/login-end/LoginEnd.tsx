import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { loginNow, type LoginTerms } from '@/entities/login'
import { keyLeftUntil, keyLogin, watchKey } from '@madeleine/foundry/api'
import { Button } from '@madeleine/foundry/ui'
import './login-end.css'

export const TELL_MS = 10 * 60 * 1000
const LOOK_MS = 5000 // 이 컴퓨터의 시계만 본다. 서버에는 묻지 않는다
const waitOf = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec}초`)

// 짧은 로그인이 끝나기 10분 전의 알림 — 앱에 하나 (이슈 #18, docs/security/security-login.md LG25). 비밀번호를 치면 하던 화면 그대로 12시간 늘어난다.
// 초점을 빼앗지 않는다. 화면이 움직이거나 글쇠를 누른 것으로는 늘리지 않는다
export function LoginEnd({ terms }: { terms?: LoginTerms }) {
  const until = useSyncExternalStore(watchKey, keyLeftUntil)
  const [near, setNear] = useState(false)
  const [closed, setClosed] = useState<number | null>(null)
  useEffect(() => {
    setNear(false)
    if (until === null) return
    let asked = false
    const look = () => {
      if (until - Date.now() > TELL_MS) return
      setNear(true)
      // 다른 탭이 늘렸을 수 있다 → 한 번만 묻는다. 답이 남은 때를 고친다
      if (!asked) void loginNow().catch(() => undefined)
      asked = true
    }
    look()
    const timer = window.setInterval(look, LOOK_MS)
    return () => window.clearInterval(timer)
  }, [until])
  const on = until !== null && near && closed !== until
  return (
    <div role="status" className="login-end-place">
      {on && <Line until={until} terms={terms} onClose={() => setClosed(until)} />}
    </div>
  )
}

function Line({ until, terms, onClose }: { until: number; terms?: LoginTerms; onClose: () => void }) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const at = new Date(until).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
  const send = async (e: FormEvent) => {
    e.preventDefault()
    const input = field.current
    if (!input || busy) return
    if (!input.value) return setSaid('비밀번호를 칩니다.'), input.focus()
    setBusy(true)
    setSaid('')
    const got = await keyLogin(input.value, false)
    input.value = ''
    setBusy(false)
    if (got.is === 'in' || got.is === 'ask') return // 남은 때가 늘어 이 알림이 스스로 걷힌다
    setSaid(got.is === 'rest' ? `여러 번 틀렸습니다. ${waitOf(got.wait)} 뒤에 다시 할 수 있습니다.` : { wrong: '비밀번호가 맞지 않습니다.', busy: '다른 로그인을 확인하는 중입니다. 다시 누릅니다.', none: '비밀번호를 정하지 않은 앱이라 여기서 늘릴 수 없습니다.', away: '앱 서버에 닿지 못했습니다. 다시 누릅니다.' }[got.is])
    input.focus()
  }
  return (
    <section className="login-end" aria-label="로그인이 곧 끝납니다">
      <p>
        <strong>{at}에 로그인이 끝납니다.</strong> 비밀번호를 치면 하던 화면 그대로 12시간 늘어납니다. 그대로 두면 로그인 화면이 덮고, 다시 로그인하면 치던 글이 그대로 있습니다.
      </p>
      {terms && <terms.Ending />}
      <form method="post" noValidate onSubmit={(e) => void send(e)}>
        <input className="login-end__who" type="text" autoComplete="username" value="madeleine" readOnly tabIndex={-1} aria-hidden="true" />
        <label htmlFor={`${id}-p`}>비밀번호</label>
        <input ref={field} id={`${id}-p`} type="password" autoComplete="current-password" spellCheck={false} aria-describedby={`${id}-s`} />
        <Button label={busy ? '늘리는 중' : '늘리기'} kind="primary" size="sm" submit disabled={busy} />
        <Button label="닫기" size="sm" onClick={onClose} />
      </form>
      <p id={`${id}-s`} className="login-end__said" role="alert">
        {said}
      </p>
    </section>
  )
}
