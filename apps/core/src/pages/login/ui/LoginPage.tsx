import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { loginNow, logoutOthers, removePassword, setPassword, takeOut, type LoginNow, type LoginTerms, type TermsNow } from '@/entities/login'
import { memosLeft } from '@/entities/memo'
import { OPEN_COMMAND } from '@/shared/config/notice'
import { keyLogout, useFetch } from '@madeleine/foundry/api'
import { Button } from '@madeleine/foundry/ui'
import { PasswordForm } from './PasswordForm'
import './login.css'

// 톱니 메뉴의 `로그인 설정` (이슈 #18, docs/plan/plan-login.md A3 · A4). 비밀번호 · 이 브라우저 · 다른 브라우저 셋.
// 브라우저의 이름과 접속 주소는 모으지 않는다 — 들어온 때와 쓴 때만 보인다. 다른 브라우저를 모두 내보내는 글은 무엇이 끝나고 무엇이 남는지부터 말한다.
// terms = 웹 터미널이 있는 판의 조각. 없으면 터미널 말이 한 줄도 없다
export function LoginPage({ terms }: { terms?: LoginTerms }) {
  const { state, reload } = useFetch(loginNow, [])
  const [last, setLast] = useState<LoginNow | null>(null) // 다시 읽는 동안에도 화면과 알린 글이 그대로 서 있게
  if (state.status === 'ready' && state.data !== last) setLast(state.data)
  // 메뉴의 `로그아웃`을 눌러 왔다: 아래의 단추를 누른 것과 같다. 읽지 못했으면 그 누름은 버린다
  const at = useLocation()
  const [out, setOut] = useState(0)
  useEffect(() => {
    if (takeOut(at.state)) setOut((n) => n + 1)
  }, [at.key])
  useEffect(() => {
    if (state.status === 'error') setOut(0)
  }, [state.status])
  return (
    <div className="page login">
      <header className="page__head">
        <h2>로그인 설정</h2>
      </header>
      {state.status === 'loading' && !last && <p className="muted">읽는 중…</p>}
      {state.status === 'error' && (
        <p>
          로그인을 읽지 못했습니다. <Button label="다시 읽기" size="sm" onClick={reload} />
        </p>
      )}
      {last && <Desk now={last} terms={terms} reload={reload} out={out} />}
    </div>
  )
}

type Step = 'rest' | 'set' | 'change' | 'drop' | 'out' | 'others'
const DAY = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' })
const dayOf = (at: number, on: string) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
  return days <= 0 ? '오늘' : days === 1 ? '어제' : DAY.format(at) + on
}

function Desk({ now, terms, reload, out: pressedOut }: { now: LoginNow; terms?: LoginTerms; reload: () => void; out: number }) {
  const [step, setStep] = useState<Step>('rest')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ bad?: boolean; text: string } | null>(null)
  const [cut, setCut] = useState(true) // 비밀번호를 바꿀 때 다른 브라우저도
  const [endToo, setEndToo] = useState(true) // 그 브라우저들이 연 터미널도
  const [open, setOpen] = useState<TermsNow | null>(null)
  const [needOld, setNeedOld] = useState(false) // 폼을 연 사이 옛 비밀번호가 있어야 하게 됐다
  const [memos, setMemos] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const aim = useRef<string | null>(null)
  const id = useId()
  useEffect(() => {
    if (!aim.current) return
    const to = box.current?.querySelector<HTMLElement>(`[data-spot='${aim.current}']`)
    aim.current = null
    to?.focus()
  })
  const rest = (spot: string) => {
    aim.current = spot
    setStep('rest')
  }
  const start = (next: Step) => {
    setNote(null)
    setCut(true)
    setEndToo(true)
    setOpen(null)
    setNeedOld(false)
    setStep(next)
    if (next === 'change' || next === 'drop' || next === 'others') void terms?.read().then(setOpen)
  }
  const count = now.others.length

  // 다른 브라우저를 내보낸 뒤에 목록을 다시 읽어 터미널을 끝낸다 — 먼저 끝내면 그사이 거기서 새로 연다.
  // 내보내기 바로 앞에도 읽는다: 그때 이미 로그인이 끝나 있던 브라우저의 것은 두어야 한다. 화면에 보인 목록은 낡았거나 아직 없을 수 있다
  const before = () => (endToo && terms ? terms.read() : Promise.resolve(null))
  const wrap = async (did: string, gone: number, was: TermsNow | null) => {
    const trouble = was && terms ? await terms.endOthers(was) : null
    aim.current = 'said'
    setNote({ bad: !!trouble, text: [did, gone > 0 && `다른 브라우저 ${gone}곳을 로그아웃했습니다.`, trouble].filter(Boolean).join(' ') })
    setStep('rest')
    reload()
  }
  const doing = async (work: () => Promise<void>) => {
    setBusy(true)
    try {
      await work()
    } finally {
      setBusy(false)
    }
  }
  const change = (old: string | undefined, fresh: string) =>
    doing(async () => {
      const others = (now.set || needOld) && cut
      const was = others ? await before() : null
      const { cut: gone } = step === 'drop' ? await removePassword(old, others) : await setPassword(fresh, old, others)
      if (others) return wrap(step === 'drop' ? '비밀번호를 지웠습니다.' : '비밀번호를 바꿨습니다.', gone, was)
      aim.current = 'said'
      setNote({ text: step === 'drop' ? '비밀번호를 지웠습니다.' : now.set ? '비밀번호를 바꿨습니다.' : '비밀번호를 정했습니다. 다음부터 다른 브라우저에서도 이 비밀번호로 로그인합니다.' })
      setStep('rest')
      reload()
    })
  const others = () =>
    doing(async () => {
      try {
        const was = await before()
        const { cut: gone } = await logoutOthers()
        await wrap(gone ? '' : '로그인한 다른 브라우저가 없습니다.', gone, was)
      } catch (e) {
        setNote({ bad: true, text: e instanceof Error ? e.message : '하지 못했습니다.' })
      }
    })

  const leave = async (keepTerms: boolean) => {
    if (!keepTerms && open && terms) {
      const trouble = await terms.endMine(open)
      if (trouble) return setNote({ bad: true, text: trouble })
    }
    try {
      await keyLogout(keepTerms) // 된 뒤에는 열쇠 판이 화면을 덮고 쪽을 새로 읽는다
    } catch (e) {
      setNote({ bad: true, text: e instanceof Error ? e.message : '로그아웃하지 못했습니다.' })
    }
  }
  // 물을 것이 없으면 바로 나간다 (plan-login.md A9절)
  const askOut = () =>
    doing(async () => {
      setNote(null)
      const [left, got] = await Promise.all([memosLeft(), terms ? terms.read() : null])
      setMemos(left)
      setOpen(got)
      const terminals = got !== null && got.known && got.mine.length + got.shells > 0
      if (now.set && !left && !terminals) return leave(got !== null && !got.known) // 세지 못했으면 두고 나간다 — 다시 로그인하면 이어진다
      setStep('out')
    })
  const heardOut = useRef(0)
  useEffect(() => {
    if (pressedOut === heardOut.current) return
    heardOut.current = pressedOut
    if (pressedOut && now.allowed && !busy) void askOut()
  }, [pressedOut])
  const out = (keepTerms: boolean) => void doing(() => leave(keepTerms))
  const asksTerms = terms && open && open.known && open.mine.length + open.shells > 0

  const old = needOld || (now.set && !now.byLink)
  // 10분이 지났거나 다른 탭이 먼저 정했다: 칸을 보이고 지금 것을 다시 읽는다
  const askOld = () => {
    setNeedOld(true)
    reload()
  }
  const endTerms = terms && !open?.off && <terms.Others now={open} on={endToo} onChange={setEndToo} />
  const cutToo = (now.set || needOld) && (
    <div className="login__more">
      <label className="login__check">
        <input type="checkbox" checked={cut} onChange={(e) => setCut(e.target.checked)} /> 다른 브라우저 모두 로그아웃{count > 0 && ` (${count}곳)`}
      </label>
      {cut && endTerms}
      <p className="login__note">이 브라우저는 로그인한 그대로입니다.</p>
    </div>
  )

  return (
    <div ref={box} className="login__desk">
      <p className={note?.bad ? 'login__bad' : 'login__said'} role="status" tabIndex={-1} data-spot="said">
        {note?.text}
      </p>
      {now.missed ? <p className="login__warn">그사이 틀린 시도가 {now.missed}번 있었습니다. 내가 한 것이 아니면 비밀번호를 바꿉니다.</p> : null}
      {!now.allowed && <p className="login__warn">개발 사이트에서는 비밀번호를 정하거나 로그아웃하지 않습니다.</p>}

      <section className="login__box" aria-labelledby={`${id}-p`}>
        <h3 id={`${id}-p`}>비밀번호</h3>
        <p>{now.set ? '정해 두었습니다.' : '정하지 않았습니다. 정해 두면 다른 브라우저에서 비밀번호로 로그인할 수 있습니다.'}</p>
        {now.set && now.byLink && now.allowed && step === 'rest' && <p className="login__note">방금 {OPEN_COMMAND}의 주소로 들어와, 10분 안에는 지금 비밀번호 없이 새로 정하거나 지울 수 있습니다.</p>}
        {now.allowed && step === 'rest' && (
          <div className="login__acts">
            {now.set ? (
              <>
                <Button label="비밀번호 바꾸기" data-spot="change" disabled={busy} onClick={() => start('change')} />
                <Button label="비밀번호 지우기" data-spot="drop" disabled={busy} onClick={() => start('drop')} />
              </>
            ) : (
              <Button label="비밀번호 정하기" kind="primary" data-spot="set" disabled={busy} onClick={() => start('set')} />
            )}
          </div>
        )}
        {(step === 'set' || step === 'change') && (
          <PasswordForm old={old} fresh go={now.set ? '바꾸기' : '정하기'} doing={now.set ? '바꾸는 중' : '정하는 중'} busy={busy} onGo={change} onAskOld={askOld} onCancel={() => rest(now.set ? 'change' : 'set')}>
            {cutToo}
          </PasswordForm>
        )}
        {step === 'drop' && (
          <PasswordForm old={old} fresh={false} go="지우기" doing="지우는 중" danger busy={busy} onGo={change} onAskOld={askOld} onCancel={() => rest('drop')}>
            <p>
              지우면 새 브라우저는 {OPEN_COMMAND}의 주소로만 들어옵니다.
            </p>
            {cutToo}
          </PasswordForm>
        )}
        <p className="login__note">비밀번호는 앱을 여는 문입니다. 자료 파일은 잠그지 않습니다. 이 컴퓨터의 내 계정으로 도는 프로그램은 파일을 바로 읽을 수 있습니다. 다른 곳에서 쓰는 비밀번호는 쓰지 마세요.</p>
      </section>

      <section className="login__box" aria-labelledby={`${id}-m`}>
        <h3 id={`${id}-m`}>이 브라우저</h3>
        <p>{now.keep ? '계속 로그인합니다. 30일 넘게 쓰지 않으면 다시 묻습니다.' : '잠깐 로그인했습니다. 브라우저를 닫을 때, 늦어도 로그인한 지 12시간 뒤에 끝납니다.'}</p>
        {now.allowed && step !== 'out' && (
          <div className="login__acts">
            <Button label="로그아웃" data-spot="out" disabled={busy} onClick={() => void askOut()} />
          </div>
        )}
        {step === 'out' && (
          <div className="login__ask" role="group" aria-label="로그아웃" onKeyDown={(e) => e.key === 'Escape' && !busy && (e.stopPropagation(), rest('out'))}>
            {!now.set && (
              <p>
                비밀번호를 정하지 않아, 로그아웃하면 {OPEN_COMMAND}의 주소로만 다시 들어옵니다. <Button label="비밀번호 정하기" size="sm" disabled={busy} onClick={() => start('set')} />
              </p>
            )}
            {memos > 0 && <p>앱에 옮기지 못한 메모 {memos}개가 이 브라우저에 있습니다. 지우지 않으니 다시 로그인하면 그대로 있습니다.</p>}
            {asksTerms ? (
              <terms.Out now={open} busy={busy} onGo={out} onCancel={() => rest('out')} />
            ) : (
              <div className="login__acts">
                <First label={busy ? '로그아웃하는 중' : '로그아웃'} busy={busy} onClick={() => out(open !== null && !open.known)} />
                <Button label="취소" disabled={busy} onClick={() => rest('out')} />
              </div>
            )}
          </div>
        )}
        <p className="login__note">로그아웃해도 쓰다 만 메모와 문서는 이 브라우저에 남습니다. 빌린 컴퓨터라면 로그아웃하기 전에 지웁니다.</p>
      </section>

      <section className="login__box" aria-labelledby={`${id}-o`}>
        <h3 id={`${id}-o`}>다른 브라우저</h3>
        {count ? (
          <>
            <p>{count}곳이 로그인해 있습니다.</p>
            <ul className="login__list">
              {now.others.map((o, i) => (
                <li key={i}>
                  {dayOf(o.made, '에')} 로그인 · {dayOf(o.used, '에')} 씀
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>로그인한 다른 브라우저가 없습니다.</p>
        )}
        {now.allowed && count > 0 && step !== 'others' && (
          <div className="login__acts">
            <Button label="다른 브라우저 모두 로그아웃" data-spot="others" disabled={busy} onClick={() => start('others')} />
          </div>
        )}
        {step === 'others' && (
          <div className="login__ask" role="group" aria-label="다른 브라우저 모두 로그아웃" onKeyDown={(e) => e.key === 'Escape' && !busy && (e.stopPropagation(), rest('others'))}>
            <p>
              <strong>끝나는 것</strong>: 다른 브라우저 {count}곳의 로그인. 열려 있던 화면은 로그인 화면으로 바뀝니다.
            </p>
            <p>
              <strong>그대로인 것</strong>: 이 브라우저의 로그인, 비밀번호, 저장한 자료.
            </p>
            {endTerms}
            <div className="login__acts">
              <First label={busy ? '로그아웃하는 중' : `다른 브라우저 ${count}곳 로그아웃`} busy={busy} onClick={() => void others()} />
              <Button label="취소" disabled={busy} onClick={() => rest('others')} />
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

// 물음이 서면 초점이 여기로
function First({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return <Button ref={ref} label={label} kind="primary" disabled={busy} onClick={onClick} />
}
