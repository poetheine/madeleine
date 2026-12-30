import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { awayNow, changeFreePage, getGonePages, landed, pagesOf, useFollowPages, useFreePages, type GonePage, type MyPage } from '@/entities/free-page'
import { SIDE_MAX } from '@/widgets/free-pages-side'
import { useHomePieces } from '@/widgets/persona-home'
import { ApiError, isUnreachable, useReachAgain } from '@madeleine/foundry/api'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { Button, ButtonProvider } from '@madeleine/foundry/ui'
import { NoticeView } from '@madeleine/shell'
import './free-pages.css'

// `모든 페이지` /<앱>/<Lens>/b (docs/plan/plan-free-pages.md 6절): 찾기 · 만들기 · 차례 · 이름 · 치우기 · 되돌리기. 위의 여덟이 옆 패널에 선다. 정말 없애는 단추는 두지 않는다
export function AllFreePages() {
  const persona = usePersona()
  return (
    <ButtonProvider value={useHomePieces().button}>
      <All key={persona.id} />
    </ButtonProvider>
  )
}

const day = (at: string) => {
  const [then, now] = [new Date(at), new Date()]
  return then.toDateString() === now.toDateString() ? '오늘' : `${then.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}에`
}
type Gone = { status: 'loading' | 'ready'; list: readonly GonePage[] } | { status: 'error'; list: readonly GonePage[]; unreachable: boolean }

function All() {
  const persona = usePersona()
  const { on } = useMock()
  const { status, list, problems, why, reload, edit, ask } = useFreePages()
  const [query, setQuery] = useState('')
  const [say, setSay] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [away, setAway] = useState(() => awayNow(persona.id)) // 페이지에서 바로 치우고 왔다 — 아래까지 내려가지 않고 되돌리게 제목 곁에 한 번

  const [gone, setGone] = useState<Gone>({ status: 'loading', list: [] })
  const turn = useRef(0) // 나중에 부른 것의 답만 받는다
  const readGone = useCallback(() => {
    const mine = ++turn.current
    getGonePages().then(
      (all) => turn.current === mine && setGone({ status: 'ready', list: all }),
      (e: unknown) => turn.current === mine && setGone((now) => (now.status === 'ready' ? now : { status: 'error', list: [], unreachable: isUnreachable(e) })),
    )
  }, [])
  useReachAgain(gone.status === 'error' && gone.unreachable, readGone)
  useEffect(() => {
    readGone()
    return () => void turn.current++
  }, [readGone])
  const readAll = () => {
    reload()
    readGone()
  }
  useFollowPages(readAll)

  // 그린 뒤에 초점을 받을 것: 줄(id)의 그 단추
  const lines = useRef(new Map<string, HTMLElement>())
  const next = useRef<{ id: string; at: string } | null>(away && { id: 'away', at: 'back' })
  useEffect(landed, [])
  useEffect(() => {
    const el = next.current && lines.current.get(next.current.id)?.querySelector<HTMLElement>(`[data-${next.current.at}]`)
    if (!el) return
    next.current = null
    el.focus()
  })
  const line = (id: string) => (el: HTMLElement | null) => void (el ? lines.current.set(id, el) : lines.current.delete(id))

  const run = async (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    setSay('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) readAll()
    } finally {
      setBusy(false)
    }
  }
  const pages = pagesOf(list, persona.id)
  const step = (p: MyPage, to: number, key: string) =>
    run(async () => {
      const rest = pages.filter((x) => x.id !== p.id)
      const { seen, order } = await changeFreePage(p, 'move', { before: rest[to]?.id ?? null })
      next.current = { id: p.id, at: to === 0 ? 'down' : to === pages.length - 1 ? 'up' : key } // 끝에 닿아 단추가 꺼지면 반대쪽 단추로
      edit((all) => all.map((x) => (x.id === p.id ? { ...x, seen, order } : x)))
      setSay(`${p.label} — ${to + 1}번째${to < SIDE_MAX ? ' · 옆 패널에 보인다' : ''}`)
    })
  const putAway = (p: MyPage) =>
    run(async () => {
      const { seen, deleted = new Date().toISOString() } = await changeFreePage(p, 'delete', {})
      setAway(null)
      next.current = { id: p.id, at: 'back' }
      setGone((g) => ({ status: 'ready', list: [...g.list.filter((x) => x.id !== p.id), { ...p, seen, deleted }] }))
      edit((all) => all.filter((x) => x.id !== p.id))
      readGone()
      setSay(`${p.label} — 치웠다`)
    })
  const restore = (p: GonePage) =>
    run(async () => {
      const { seen, order } = await changeFreePage(p, 'restore', {})
      const { deleted: _, ...rest } = p
      setAway(null)
      setQuery('')
      next.current = { id: p.id, at: 'open' }
      setGone((g) => ({ ...g, list: g.list.filter((x) => x.id !== p.id) }))
      edit((all) => [...all.filter((x) => x.id !== p.id), { ...rest, seen, order }])
      readGone()
      setSay(`${p.label} — 되돌렸다. 맨 끝에 있다`)
    })

  if (status === 'error')
    return <NoticeView notice={{ id: 'free-pages-failed', place: 'body', icon: 'info-circle', title: '페이지의 목록을 읽지 못했다', why: errorReason(why, on) || undefined, steps: [{ kind: 'button', label: '다시 읽기', press: reload }, { kind: 'link', to: persona.home, label: '홈으로' }], lang: 'ko' }} />
  const q = query.trim().toLowerCase()
  const hits = pages.filter((p) => p.label.toLowerCase().includes(q))
  const dead = pagesOf(gone.list, persona.id).sort((a, b) => b.deleted.localeCompare(a.deleted))
  return (
    <div className="page free-pages">
      <header className="page__head">
        <h2>
          모든 페이지
          <span className="page__sub">
            {persona.label}
            {status === 'ready' && ` · ${pages.length}개`}
          </span>
        </h2>
        {away && (
          <p className="free-pages__away" role="status" ref={line('away')}>
            <span>{away.label} — 치웠다</span>
            <Button label={`${away.label} 되돌리기`} size="sm" data-back disabled={busy} onClick={() => void restore(away)}>
              되돌리기
            </Button>
          </p>
        )}
      </header>
      {error && <p className="error" role="alert">{errorReason(error, on) || '저장하지 못했다'}</p>}
      <div className="free-pages__bar">
        {pages.length > 0 && <input type="search" aria-label="이름으로 찾기" placeholder="이름으로 찾기" value={query} onChange={(e) => (setQuery(e.target.value), setSay(''))} />}
        <Button label="새 페이지" data-new disabled={status !== 'ready'} onClick={() => ask('new')} />
        <p role="status">{say || (q && `${hits.length}개 찾음 · 찾는 동안에는 차례를 바꾸지 않는다`)}</p>
      </div>
      {status !== 'ready' ? (
        <p className="muted" role="status">읽는 중…</p>
      ) : pages.length === 0 ? (
        <p className="muted">아직 페이지가 없다. 「새 페이지」에 이름만 적으면 생긴다.</p>
      ) : (
        <ul aria-label="페이지">
          {hits.flatMap((p) => {
            const i = pages.indexOf(p)
            const move = (key: string, word: string, to: number, off: boolean, face: string) => (
              <Button label={`${p.label} ${word}`} size="sm" {...{ [`data-${key}`]: true }} disabled={off || busy} onClick={() => void step(p, to, key)}>
                {face}
              </Button>
            )
            return [
              !q && i === SIDE_MAX && (
                <li key="line" className="free-pages__line">
                  여기까지 옆 패널에 보인다
                </li>
              ),
              <li key={p.id} ref={line(p.id)}>
                <Link data-open to={`${persona.base}/b/${p.id}`}>{p.label}</Link>
                <span className="free-pages__acts">
                  {!q && (
                    <>
                      {move('top', '맨 위로', 0, i === 0, '맨 위로')}
                      {move('up', '위로', i - 1, i === 0, '↑')}
                      {move('down', '아래로', i + 1, i === pages.length - 1, '↓')}
                    </>
                  )}
                  <Button label={`${p.label} 이름 바꾸기`} size="sm" disabled={busy} onClick={() => ask(p.id)}>
                    이름 바꾸기
                  </Button>
                  <Button label={`${p.label} 치우기`} size="sm" disabled={busy} onClick={() => void putAway(p)}>
                    치우기
                  </Button>
                </span>
              </li>,
            ]
          })}
        </ul>
      )}
      {(dead.length > 0 || gone.status === 'error') && (
        <section aria-labelledby="free-pages-gone">
          <h3 id="free-pages-gone">치운 것</h3>
          {gone.status === 'error' && (
            <p className="error" role="alert">
              치운 것을 읽지 못했다 <Button label="다시 읽기" size="sm" onClick={readGone} />
            </p>
          )}
          {dead.length > 0 && (
            <>
              <p className="muted">이름과 카드의 파일은 이 PC에 남아 있다. 되돌리면 카드까지 그대로 맨 끝에 선다.</p>
              <ul aria-label="치운 페이지">
                {dead.map((p) => (
                  <li key={p.id} ref={line(p.id)}>
                    <span className="free-pages__name">
                      {p.label} <small>{day(p.deleted)} 치움</small>
                    </span>
                    <Button label={`${p.label} 되돌리기`} size="sm" data-back disabled={busy} onClick={() => void restore(p)}>
                      되돌리기
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      {problems.length > 0 && (
        <section aria-labelledby="free-pages-bad">
          <h3 id="free-pages-bad">읽지 못한 파일</h3>
          <ul>
            {problems.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
