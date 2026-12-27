import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { situationBadge } from '@schemas/situation-schema'
import { ApiError, isUnreachable, keyBlocked, stamp, useReachAgain, type Stamps } from '@madeleine/foundry/api'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { useOwnUnread } from '@madeleine/foundry/persona'
import { Button, ButtonProvider, CaptureHidden, Reads } from '@madeleine/foundry/ui'
import { badgeProblem, changeSituation, getGone, homeOfSituation, landOn, nameProblem, openSituations, SituationBadge, takeLanding, today, useSituations, veiled, type Gone, type Situation } from '@/entities/situation'
import { useHomePieces } from '@/widgets/persona-home'
import './situations-page.css'

// `모든 상황…` /cns/situations (docs/spec/spec-situations.md 5-2절): 쓰는 중 · 치워 둔 것 · 지운 것 · 읽지 못한 파일. 정말 없애는 단추는 두지 않는다.
// 지운 것은 여기를 열 때만 읽는다. 갈무리 보기에서는 이름 · 배지 · id를 가린다 (docs/security/security-situations.md SI9)

const day = (at: Date) => at.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
const awayDay = (ymd: string) => day(new Date(`${ymd}T00:00:00`))
const heldText = ({ links, keywords }: Situation['held']) => `링크 ${links} · 키워드 ${keywords}`
const latest = (key: 'away' | 'deleted') => (a: Situation & { deleted?: string }, b: Situation & { deleted?: string }) => (b[key] ?? '').localeCompare(a[key] ?? '')

type GoneState = ({ status: 'loading' } | { status: 'error'; why: string; unreachable: boolean } | { status: 'ready'; list: Gone[] }) & Stamps
type Doing = { id: string; what: 'delete' | 'rename' }
type Said = { of: Situation; text: (name: string) => string } // 이름은 그릴 때 넣는다 — 갈무리 보기를 켜면 떠 있던 글에서도 빠지게

export function SituationsPage() {
  const all = useSituations()
  const unread = useOwnUnread() // 돌아갈 페르소나를 아직 모르면 만들지 않는다 (widgets/situation-new)
  const { edit, reload } = all
  const { on } = useMock()
  const { button } = useHomePieces()
  const navigate = useNavigate()
  const [gone, setGone] = useState<GoneState>({ status: 'loading' })
  const [doing, setDoing] = useState<Doing | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const turn = useRef(0) // 나중에 부른 것의 답만 받는다
  const readGone = useCallback(() => {
    const mine = ++turn.current
    const asked = stamp()
    setGone((g) => (g.status === 'error' ? { status: 'loading' } : g))
    getGone().then(
      (list) => turn.current === mine && setGone({ status: 'ready', list, asked, at: stamp() }),
      (e: unknown) => turn.current === mine && setGone({ status: 'error', why: e instanceof Error ? e.message : String(e), unreachable: isUnreachable(e), asked, ...(!isUnreachable(e) && { at: stamp() }) }),
    )
  }, [])
  useReachAgain(gone.status === 'error' && gone.unreachable, readGone)
  useEffect(() => {
    readGone()
    return () => void turn.current++
  }, [readGone])

  // 다음에 초점이 갈 줄. DOM에 id를 적지 않으려고 요소를 들고 있는다
  const rows = useRef(new Map<string, HTMLElement>())
  const next = useRef<{ id: string; at: string } | null>(null)
  useEffect(() => {
    const land = takeLanding('row')
    if (land) next.current = { id: land.id, at: 'first' }
    const want = next.current
    const el = want && rows.current.get(want.id)?.querySelector<HTMLElement>(`[data-${want.at}]`)
    if (!el) return
    next.current = null
    el.focus()
  })

  const run = async (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    setSaid(null)
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        setDoing(null)
        reload()
        readGone()
      }
    } finally {
      setBusy(false)
    }
  }
  const dropGone = (id: string) => {
    turn.current++ // 앞서 부른 답이 고친 목록을 덮지 않게
    setGone((g) => (g.status === 'ready' ? { ...g, list: g.list.filter((x) => x.id !== id) } : g))
  }
  const put = (s: Situation) => edit((list) => list.map((x) => (x.id === s.id ? s : x)))

  const putAway = (s: Situation) =>
    run(async () => {
      const { seen, away } = await changeSituation(s, 'away', { day: today() })
      next.current = { id: s.id, at: 'first' }
      put({ ...s, seen, away })
      setSaid({ of: s, text: (n) => `${n} 상황을 치워 두었다` })
    })
  const reopen = (s: Situation) =>
    run(async () => {
      const { seen } = await changeSituation(s, 'open', {})
      const { away: _, ...rest } = s
      put({ ...rest, seen })
      landOn({ at: 'badge' })
      navigate(homeOfSituation(s.id))
    })
  const remove = (s: Situation) =>
    run(async () => {
      const { seen, deleted = new Date().toISOString() } = await changeSituation(s, 'delete', {})
      setDoing(null)
      next.current = { id: s.id, at: 'first' }
      edit((list) => list.filter((x) => x.id !== s.id))
      if (gone.status === 'ready') {
        turn.current++
        setGone({ status: 'ready', list: [...gone.list.filter((x) => x.id !== s.id), { ...s, seen, deleted }] })
      } else readGone()
      setSaid({ of: s, text: (n) => `${n} 상황을 지웠다. "지운 것"에서 되돌릴 수 있다` })
    })
  const restore = (s: Gone) =>
    run(async () => {
      const { seen, away = s.away } = await changeSituation(s, 'restore', {})
      const { deleted: _, ...rest } = s
      next.current = { id: s.id, at: 'first' }
      dropGone(s.id)
      edit((list) => [...list.filter((x) => x.id !== s.id), { ...rest, seen, away }])
      setSaid({ of: s, text: (n) => `${n} 상황을 되돌렸다. 치워 둔 것에 있다` })
    })
  const rename = (s: Situation, label: string, badge?: string | null) =>
    run(async () => {
      const { seen } = await changeSituation(s, 'rename', { label, ...(badge !== undefined && { badge }) })
      const had = s.badge === situationBadge({ label: s.label }) ? undefined : s.badge
      const now = { ...s, seen, label, badge: situationBadge({ label, badge: badge === undefined ? had : (badge ?? undefined) }) }
      setDoing(null)
      next.current = { id: s.id, at: 'rename' }
      put(now)
      setSaid({ of: now, text: (n) => `이름을 바꾸었다: ${n}` })
      reload() // 배지를 파일에 적었는지는 목록이 안다
    })
  const ask = (s: Situation, what: Doing['what'] | null) => {
    next.current = { id: s.id, at: what === 'delete' ? 'stay' : what === 'rename' ? 'name' : (doing?.what ?? 'first') }
    setError('')
    setDoing(what && { id: s.id, what })
  }

  const row = (s: Situation, before: string, buttons: ReactNode, below?: ReactNode) => {
    const v = veiled(s, on)
    return (
      <li key={s.id} ref={(el) => void (el ? rows.current.set(s.id, el) : rows.current.delete(s.id))}>
        <div className="sit-line">
          <SituationBadge of={v} />
          <span className="sit-line__text">
            {s.away === undefined ? <Link to={homeOfSituation(s.id)}>{v.label}</Link> : <b>{v.label}</b>}
            <small>
              {before}담긴 것 {heldText(s.held)}
            </small>
          </span>
          {buttons}
        </div>
        {below}
      </li>
    )
  }
  const nameOf = (s: Situation) => `「${veiled(s, on).label}」`
  const renameButton = (s: Situation) => (
    <Button label={`${nameOf(s)} 이름 바꾸기`} size="sm" data-rename onClick={() => ask(s, 'rename')}>
      이름 바꾸기
    </Button>
  )
  const renameForm = (s: Situation) => doing?.id === s.id && doing.what === 'rename' && <Rename of={s} on={on} busy={busy} onStop={() => ask(s, null)} onSave={(label, badge) => void rename(s, label, badge)} />

  const open = openSituations(all.list)
  const away = all.list.filter((s) => s.away !== undefined).sort(latest('away'))
  const dead = gone.status === 'ready' ? [...gone.list].sort(latest('deleted')) : []
  const reads = [{ status: all.status === 'off' ? 'ready' : all.status, unreachable: all.unreachable, ...all.stamps }, gone] as const
  return (
    <ButtonProvider value={button}>
      <div className="page sit-page">
        <header className="page__head">
          <h2>
            상황<span className="page__sub">담은 것은 제자리에 있고, 상황은 무엇을 담았는지만 안다</span>
          </h2>
          <div className="page__actions">
            <Button label="새 상황…" disabled={unread} onClick={() => all.make(true)} />
          </div>
        </header>
        <p className="sr-only" role="status">
          {said?.text(nameOf(said.of))}
        </p>
        {error && (
          <p className="error" role="alert">
            {errorReason(error, on) || '하지 못했다'}
          </p>
        )}
        <Reads states={reads}>
          {(reach) => (
            <>
              {(all.status === 'loading' || reach === 'waiting') && <p className="muted" role="status">읽는 중…</p>}
              {all.status === 'error' && failedShown(reach, all.unreachable) && <Failed what="상황의 목록을" why={errorReason(all.why, on)} onAgain={reload} />}
              {all.status === 'ready' && (
                <>
                  <section aria-labelledby="sit-open">
                    <h3 id="sit-open">쓰는 중</h3>
                    {open.length === 0 && <p className="sit-note">쓰는 중인 상황이 없다.</p>}
                    <ul>
                      {open.map((s) =>
                        row(
                          s,
                          '',
                          <>
                            {renameButton(s)}
                            <Button label={`${nameOf(s)} 치워 두기`} size="sm" disabled={busy} onClick={() => void putAway(s)}>
                              치워 두기
                            </Button>
                          </>,
                          renameForm(s),
                        ),
                      )}
                    </ul>
                  </section>
                  {away.length > 0 && (
                    <section aria-labelledby="sit-away">
                      <h3 id="sit-away">치워 둔 것</h3>
                      <ul>
                        {away.map((s) =>
                          row(
                            s,
                            `${awayDay(s.away!)}에 치워 둠 · `,
                            <>
                              <Button label={`${nameOf(s)} 다시 열기`} size="sm" data-first disabled={busy} onClick={() => void reopen(s)}>
                                다시 열기
                              </Button>
                              {renameButton(s)}
                              <Button label={`${nameOf(s)} 지우기…`} size="sm" kind="ghost" data-delete onClick={() => ask(s, 'delete')}>
                                지우기…
                              </Button>
                            </>,
                            doing?.id === s.id && doing.what === 'delete' ? <BeforeDelete of={s} on={on} busy={busy} onStop={() => ask(s, null)} onDelete={() => void remove(s)} /> : renameForm(s),
                          ),
                        )}
                      </ul>
                    </section>
                  )}
                </>
              )}
              {(dead.length > 0 || (gone.status === 'error' && failedShown(reach, gone.unreachable))) && (
                <section aria-labelledby="sit-gone">
                  <h3 id="sit-gone">지운 것</h3>
                  {gone.status === 'error' && <Failed what="지운 것을" why={errorReason(gone.why, on)} onAgain={readGone} />}
                  {dead.length > 0 && <p className="sit-note">이름 · 카드 · 문서의 파일과 담긴 값은 이 PC에 남아 있다. 되돌리면 치워 둔 것으로 돌아온다.</p>}
                  <ul>
                    {dead.map((s) =>
                      row(
                        s,
                        `${day(new Date(s.deleted))}에 지움 · `,
                        <Button label={`${nameOf(s)} 되돌리기`} size="sm" data-first disabled={busy} onClick={() => void restore(s)}>
                          되돌리기
                        </Button>,
                      ),
                    )}
                  </ul>
                </section>
              )}
              {all.problems.length > 0 && (
                <section aria-labelledby="sit-bad">
                  <h3 id="sit-bad">읽지 못한 파일</h3>
                  <p className="sit-note">담긴 값은 그대로다. 파일을 고치면 돌아온다.</p>
                  {on ? <CaptureHidden what="까닭" /> : <ul className="sit-bad">{all.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
                </section>
              )}
            </>
          )}
        </Reads>
      </div>
    </ButtonProvider>
  )
}

// 닿지 못한 것은 서버가 답하고 있을 때만 제 칸에 적는다 (foundry의 Reads)
const failedShown = (reach: string, unreachable?: boolean) => !keyBlocked() && (!unreachable || reach === 'open')

const Failed = ({ what, why, onAgain }: { what: string; why: string; onAgain: () => void }) => (
  <p className="error" role="alert">
    {what} 읽지 못했다{why && ` — ${why}`} <Button label="다시 읽기" size="sm" onClick={onAgain} />
  </p>
)

// Esc = 그만두기. 한글을 짜는 중의 Esc는 짜던 것만 거둔다
const onEsc = (stop: () => void) => (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
  e.stopPropagation()
  stop()
}

// 지우기 전에: 사라지는 것 · 그대로 쓰는 것 · 이 PC에 남는 것 (docs/security/security-situations.md SI21)
function BeforeDelete({ of, on, busy, onStop, onDelete }: { of: Situation; on: boolean; busy: boolean; onStop: () => void; onDelete: () => void }) {
  return (
    <div className="sit-ask" role="group" aria-label="지우기 전에" onKeyDown={onEsc(onStop)}>
      <dl>
        <dt>화면에서 사라지는 것</dt>
        <dd>상황의 이름 · 홈 · 담긴 표시</dd>
        <dt>그대로 쓰는 것</dt>
        <dd>{heldText(of.held)} · 거기 붙은 레이블</dd>
        <dt>이 PC에 남는 것</dt>
        <dd>이름 · 카드 · 문서{on ? '' : `(${of.id}.md)`}의 파일과 DB의 담긴 값. 나중에 “모든 상황…”에서 되돌릴 수 있다</dd>
      </dl>
      <Button label="상황만 지우기" kind="danger" size="sm" disabled={busy} onClick={onDelete} />
      <Button label="그만두기" size="sm" data-stay onClick={onStop} />
    </div>
  )
}

function Rename({ of, on, busy, onStop, onSave }: { of: Situation; on: boolean; busy: boolean; onStop: () => void; onSave: (label: string, badge?: string | null) => void }) {
  const was = of.badge === situationBadge({ label: of.label }) ? '' : of.badge // 이름의 첫 글자면 적지 않은 것으로 보인다
  const [label, setLabel] = useState(of.label)
  const [badge, setBadge] = useState(was)
  const name = label.trim()
  const mark = badge.trim()
  const why = nameProblem(name) || badgeProblem(mark)
  return (
    <form
      className="sit-ask"
      aria-label="이름 바꾸기"
      onKeyDown={onEsc(onStop)}
      onSubmit={(e) => {
        e.preventDefault()
        if (!why && !busy && !on) onSave(name, mark === was ? undefined : mark || null)
      }}
    >
      {on ? (
        <CaptureHidden what="상황의 이름" />
      ) : (
        <>
          <label className="sit-field">
            <span>이름</span>
            <input type="text" autoComplete="off" data-name value={label} onChange={(e) => setLabel(e.target.value)} onFocus={(e) => e.target.select()} />
          </label>
          <label className="sit-field sit-field--badge">
            <span>배지 (두 글자까지)</span>
            <input type="text" autoComplete="off" value={badge} placeholder={name ? situationBadge({ label: name }) : ''} onChange={(e) => setBadge(e.target.value)} />
          </label>
        </>
      )}
      <Button label="바꾸기" kind="primary" size="sm" submit disabled={!!why || busy || on} describedBy={why ? 'sit-rename-why' : undefined} />
      <Button label="그만두기" size="sm" onClick={onStop} />
      {why && <small id="sit-rename-why">{why}</small>}
    </form>
  )
}
