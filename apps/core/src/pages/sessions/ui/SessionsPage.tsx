import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { keyBlocked } from '@madeleine/foundry/api'
import { useMock, viewTop } from '@madeleine/foundry/lib'
import { baseOf, usePersona, usePersonaListState, usePersonaNavigate, usePersonas } from '@madeleine/foundry/persona'
import { CaptureHidden, ScrollArea } from '@madeleine/foundry/ui'
import { MY_PERSONA_APP } from '@schemas/my-persona-home'
import { isMyPersonaId } from '@schemas/my-persona-schema'
import { findAsked, folderPath, isLive, keepFolder, keptFolder, listView, LOADING_PERSONA, NO_LIVE, type PersonaLite, placeAll, readSessionPath, RootWord, sameAsk, type SessionAsk, type SessionLive, sessionPath, titleOf, UNREAD_PERSONA, useDesk, useSessionList } from '@/entities/session'
import { SessionList } from '@/widgets/session-list'
import { SessionCaptureView, SessionView, type Mode } from '@/widgets/session-record'
import { ManageTab } from './ManageTab'
import { SessionNotes } from './SessionNotes'
import { SessionsSetup } from './SessionsSetup'
import { SessionsShut } from './SessionsShut'
import './sessions.css'

// 세션 기록 보기 (㉯, docs/spec/spec-conversation-viewers.md 7절 — 이슈 #40).
// 어느 페르소나에서도 여는 화면이고(/sessions · /parent/sessions …), 목록은 그 페르소나의 폴더에 든 세션만 보인다 (이슈 #139, plan-persona-sessions 5절).
// Claude Code 세션 기록을 우리 API(127.0.0.1)로 쪽 단위로 읽어 보여 준다. 기록은 보기만 — 고치기 · 지우기 · 찾기 없음. 이어 열고 보내는 판은 끼워 받는다 (entities/session의 SessionLive, 이슈 #59 걸음 2).
// 열면 끝에서부터, 쓰는 중인 세션은 새 줄이 저절로 이어 보인다 (17절 — 이슈 #59 걸음 1).
// 고른 것은 주소가 쥔다: 세션 하나 <바탕>/sessions/<등록 이름>/<세션 id> (이슈 #86) · 폴더 하나 <바탕>/sessions/<폴더 id> (이슈 #139) — entities/session의 address.
// 관리 탭(?tab=manage, 이슈 #138)은 어느 페르소나에서 열어도 모든 폴더 · 저장소 · 세션이다 — ManageTab.
// - 세션 글은 브라우저 저장소에 담지 않고 콘솔에 찍지 않는다. 비밀처럼 보이는 자리는 받자마자 가린다 (widgets/session-record)
// - 글은 화면 요소로만 그린다 (HTML로 끼워 넣지 않음) — 도구 결과에는 남이 쓴 글 · 코드가 들어 있다
// - 갈무리 보기 (plan-capture-safe 걸음 3): 고른 세션은 그대로 쥐되(라우터 위치 — 주소창 글만 features/capture-view가 /sessions로 바꿔 씀),
//   목록 · 머리의 이름과 id는 가림 글자 · 등록 이름과 폴더 이름은 목업 · 본문은 숨김 한 줄이고 세션 줄을 읽지 않는다 (SessionCaptureView).
//   관리 탭은 숨김 한 줄이고 폴더를 부르지 않는다 (security-session-folders SF13)
// - folders = 이 판에 세션 폴더가 있다 (app/edition.ts). 거짓이면 관리 탭이 없고 폴더를 부르지 않으며, 폴더 주소는 첫 화면으로 갈아 끼운다.
//   받은 사람의 판은 목록의 답에 칸이 더 붙는다: 꺼져 있음 · 기록 폴더 없음이면 목록 대신 안내(SessionsSetup)
// - 머리(#210): 페이지 머리와 탭을 한 덩이(.sessions__top)로 묶어 위에 붙인다. 그 높이를 :root의 --sessions-top-h로 알려
//   쪽의 scroll-padding-top이 머리 밑까지 내려온다 → 읽던 자리(usePlace의 viewTop) · scrollIntoView · 목록 칸의 붙는 자리가 머리에 가리지 않는다.
//   목록 칸은 "새로 보기" 줄만 서 있고 나머지는 떠 있는 스크롤바(ScrollArea) 안에서 민다
// - 판의 갈래 둘 (app/edition.ts): rootWord = 세션 자리를 부르는 말(entities/session의 RootWord) · open = 폴더가 없거나 못 읽어도 모두 보는 페르소나(null = 모두).
//   그 밖의 페르소나는 이은 폴더의 세션만, 이은 폴더가 없으면 목록 대신 안내(SessionsShut — 세션 주소로 연 때는 목록 칸에 한 줄)
// - 세션 기록이 꺼져 있으면(받은 사람의 판) 관리 탭이 없고 폴더를 부르지 않는다. 폴더는 목록의 첫 답을 들은 뒤에 부른다 — 꺼진 판에서 꺼짐 답을 받지 않게

const TABS = [
  { key: 'list', label: '목록' },
  { key: 'manage', label: '관리' },
] as const
type Tab = (typeof TABS)[number]['key']

export function SessionsPage({ folders: editionFolders = true, rootWord = '저장소', open = null, live: given = NO_LIVE }: { folders?: boolean; rootWord?: string; open?: readonly string[] | null; live?: SessionLive }) {
  const { roots, setup, error, loading, now, reload } = useSessionList()
  const heard = roots !== null || error !== null // 목록의 답을 한 번 들었다
  const hasFolders = editionFolders && !setup.off && !setup.noClaude
  const { seed } = useMock()
  const { base, id: personaId } = usePersona()
  const defs = usePersonas()
  const { pathname, search, state: carried } = useLocation()
  const navigate = useNavigate()
  const goPersona = usePersonaNavigate()
  const listPath = `${base}/sessions`
  const tab: Tab = hasFolders && new URLSearchParams(search).get('tab') === 'manage' ? 'manage' : 'list'
  const { state: folders, reload: reloadDesk, change } = useDesk(!hasFolders || !heard || (seed !== null && tab === 'manage'))
  const listState = usePersonaListState()
  const deskSettled = !hasFolders || folders.status !== 'loading'
  const desk = folders.status === 'ok' ? folders.desk : null
  // 만든 페르소나를 다 읽기 전에는 폴더를 "페르소나 없음"으로 보이지 않는다: 이어진 id를 그대로 세운다. 읽는 중에 기다리는 것은 고르는 칸이 있는 관리 탭뿐이다 (docs/security/security-persona-create.md PC13)
  const personas = useMemo(() => {
    const all = defs.map(({ id, label, base }): PersonaLite => ({ id, label, base }))
    if (listState === 'ready' || !desk) return all
    const unread = new Set(desk.folders.flatMap((f) => (isMyPersonaId(f.persona) ? [f.persona] : [])))
    return [...all, ...[...unread].map((id) => ({ id, label: listState === 'loading' ? LOADING_PERSONA : UNREAD_PERSONA, base: baseOf({ id, app: MY_PERSONA_APP }) }))]
  }, [defs, listState, desk])
  const known = useMemo(() => new Set(personas.map((p) => p.id)), [personas])
  const persona = personas.find((p) => p.id === personaId) ?? { id: personaId, label: '', base }

  // 고른 세션은 주소가 쥔다 (<바탕>/sessions/<root>/<id>). 목록을 다시 받을 때마다 새 크기 · 때로 찾는다
  const read = readSessionPath(pathname.startsWith(listPath) ? pathname.slice(listPath.length) : '')
  const ask = read.kind === 'ask' ? read.ask : null
  // 세션을 보는 동안에는 앞서 고른 폴더 하나(이력 상태)로 거른다. 그 폴더가 없어졌으면 거르지 않는다
  const kept = ask ? keptFolder(carried) : null
  const folder = !hasFolders ? null : read.kind === 'folder' ? read.id : desk?.folders.some((f) => f.id === kept) ? kept : null
  // 꼴이 깨진 주소(/sessions/a/b/c · 낯선 글자)는 조용히 첫 화면으로 갈아 끼운다 — 이력에 쌓지 않고 쿼리는 그대로
  const toFirst = read.kind === 'broken' || (!hasFolders && read.kind === 'folder')
  useEffect(() => {
    if (toFirst) navigate({ pathname: listPath, search }, { replace: true })
  }, [toFirst, listPath, search, navigate])
  const asked = findAsked(roots, ask)
  const selected = asked.state === 'found' ? asked.session : null
  const key = selected ? `${selected.root}/${selected.id}` : ''
  // 폴더를 읽었거나 못 읽는다는 것을 안 뒤에 그린다 — 모두 보였다가 걸러지며 깜박이지 않게 (늦어도 2초)
  const linkedOnly = open !== null && !open.includes(personaId)
  const openLabel = open && (personas.find((p) => open.includes(p.id))?.label ?? null)
  const view = useMemo(() => (roots && deskSettled ? listView(roots, desk, { persona: personaId, folder, known, noFolders: !hasFolders, linkedOnly }) : null), [roots, deskSettled, desk, personaId, folder, known, hasFolders, linkedOnly])
  const placed = useMemo(() => (roots && desk?.folders.length && key ? placeAll(roots, desk, known).find((r) => `${r.root}/${r.id}` === key) : undefined), [roots, desk, known, key])

  // 읽는 자리는 세션마다 — 다른 세션(주소로 옮겨 온 것도)은 늘 끝에서부터
  const [modeOf, setModeOf] = useState<{ key: string; mode: Mode }>({ key: '', mode: 'end' })
  const mode = modeOf.key === key ? modeOf.mode : 'end'
  const setMode = (m: Mode) => setModeOf({ key, mode: m })
  const main = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLDivElement>(null) // 목록 칸에서 스크롤되는 상자 (ScrollArea의 view)
  const clicked = useRef(false)

  // 붙는 머리의 높이를 쪽 전체에 알린다 (위 #210 주석). 떠날 때 지운다
  const top = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = top.current
    if (!el) return
    const root = document.documentElement
    const put = () => root.style.setProperty('--sessions-top-h', `${el.offsetHeight}px`)
    const sizes = new ResizeObserver(put)
    sizes.observe(el)
    put()
    return () => {
      sizes.disconnect()
      root.style.removeProperty('--sessions-top-h')
    }
  }, [])

  // 목록에서 누르지 않고 골라진 세션(주소로 열기 · 뒤로 · 앞으로 가기): 목록에서 그 줄이 보이게 (목록 칸만 움직인다)
  const listed = view !== null && tab === 'list'
  useEffect(() => {
    if (!key || !listed) return
    if (clicked.current) {
      clicked.current = false
      return
    }
    const box = side.current
    const row = box?.querySelector<HTMLElement>('.sessions__row[aria-current="true"]')
    if (!box || !row) return
    const b = box.getBoundingClientRect()
    const r = row.getBoundingClientRect()
    if (r.top < b.top) box.scrollTop -= b.top - r.top
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom
  }, [key, listed])

  const mine = given.useMine(seed !== null)
  const live = seed !== null ? NO_LIVE : given // 갈무리 보기에서는 판도 목록의 상태도 그리지 않는다
  // 본문 자리의 새 세션. term은 갈무리 보기를 껐다 켠 뒤 다시 붙을 번호다. 세션이나 폴더를 고르면 · 탭을 옮기면 걷는다. 터미널은 살아 있고 목록에서 다시 연다
  const [fresh, setFresh] = useState<{ n: number; term: string | null } | null>(null)
  const place = `${pathname}?${tab}`
  useEffect(() => setFresh(null), [place])
  const making = seed === null && fresh !== null
  const openFresh = (term: string | null) => {
    setFresh((f) => ({ n: (f?.n ?? 0) + 1, term }))
    toMain()
  }
  const listedIds = useMemo(() => new Set(view?.live.flatMap((g) => g.rows.map((s) => s.id))), [view])
  const goSession = (id: string) => {
    const s = roots?.flatMap((r) => r.sessions).find((one) => one.id === id)
    if (s) select(s)
  }
  const nameOf = (id: string) => {
    const s = roots?.flatMap((r) => r.sessions).find((one) => one.id === id)
    return s ? titleOf(s) : null
  }

  const select = (s: SessionAsk) => {
    const next = { root: s.root, id: s.id }
    if (!sameAsk(ask, next)) {
      clicked.current = true
      navigate({ pathname: sessionPath(base, next), search }, { state: keepFolder(view?.only?.id ?? null) }) // 이력에 쌓는다 — 뒤로 가기 = 앞서 보던 세션. 같은 세션이면 쌓지 않는다
    }
    setFresh(null)
    toMain()
  }
  const toMain = () =>
    requestAnimationFrame(() => {
      const el = main.current
      if (!el) return
      const top = el.getBoundingClientRect().top
      if (top < viewTop() || top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start' })
    })

  // 탭: 관리는 늘 <바탕>/sessions?tab=manage, 목록으로 돌아오면 보던 세션 · 폴더로. 그 밖의 쿼리는 그대로
  const lastList = useRef<{ base: string; pathname: string; state: unknown }>({ base, pathname: listPath, state: null })
  if (tab === 'list') lastList.current = { base, pathname, state: carried }
  const openTab = (t: Tab) => {
    if (t === tab) return
    const q = new URLSearchParams(search)
    if (t === 'manage') q.set('tab', 'manage')
    else q.delete('tab')
    const back = t === 'list' && lastList.current.base === base ? lastList.current : null
    navigate({ pathname: back?.pathname ?? listPath, search: q.toString() }, { state: back?.state })
  }
  const tabs = useRef<HTMLDivElement>(null)
  const onTabKey = (e: KeyboardEvent) => {
    const at = TABS.findIndex((t) => t.key === tab)
    const next = e.key === 'ArrowRight' ? (at + 1) % TABS.length : e.key === 'ArrowLeft' ? (at + TABS.length - 1) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1
    if (next < 0) return
    e.preventDefault()
    openTab(TABS[next].key)
    tabs.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }
  const reloadAll = () => {
    reload()
    reloadDesk()
  }
  // 열쇠가 막혔으면(401) 글을 보이지 않는다 — 열쇠 판이 맡는다 (docs/plan/plan-notice-pages.md 정할 것 9)
  const listError = error && !keyBlocked() && (
    <p className="sessions__note sessions__note--error" role="alert">
      목록을 읽지 못했다{seed !== null ? '' : `: ${error}`}
    </p>
  )

  return (
    <RootWord.Provider value={rootWord}>
      <div className="page sessions">
        <div className="sessions__top" ref={top}>
          <header className="page__head">
            <h2>
              세션 기록
              <span className="page__sub">{tab === 'manage' ? `모든 페르소나의 폴더 · ${rootWord} · 세션` : `Claude Code · ${persona.label}${making || (selected && mine(selected.id)) ? '' : ' · 보기만'}`}</span>
            </h2>
          </header>

          {hasFolders && (
            <div className="sessions__tabs" role="tablist" aria-label="세션 기록" ref={tabs} onKeyDown={onTabKey}>
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" id={`sessions-tab-${t.key}`} aria-controls="sessions-panel" aria-selected={tab === t.key} tabIndex={tab === t.key ? 0 : -1} onClick={() => openTab(t.key)}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div {...(hasFolders && { role: 'tabpanel', id: 'sessions-panel', 'aria-labelledby': `sessions-tab-${tab}` })}>
          {tab === 'manage' ? (
            seed !== null ? (
              <CaptureHidden what="세션 폴더 관리" />
            ) : (
              <>
                {listError}
                <ManageTab roots={roots} folders={listState === 'loading' ? { status: 'loading' } : folders} now={now} persona={persona} personas={personas} known={known} change={change} onReload={reloadAll} fromConfig={setup.from === 'config'} />
              </>
            )
          ) : setup.off || setup.noClaude ? (
            <>
              {listError}
              <SessionsSetup setup={setup} />
            </>
          ) : view?.shut && !ask ? (
            <>
              {listError}
              <SessionsShut shut={view.shut} open={openLabel} onManage={() => openTab('manage')} onReload={reloadAll} />
            </>
          ) : (
            <div className="sessions__body">
              <section className="sessions__side" aria-label="세션 목록">
                <div className="sessions__side-head">
                  <live.Head onNew={() => openFresh(null)} />
                  <button type="button" onClick={reloadAll} disabled={loading}>
                    새로 보기
                  </button>
                </div>
                <ScrollArea className="sessions__scroll" ref={side}>
                  {!view && !error && <p className="muted">읽는 중…</p>}
                  {listError}
                  {folders.status === 'ok' && folders.stale && <p className="muted sessions__empty">폴더를 다시 읽지 못했다. 앞서 읽은 것을 보인다.</p>}
                  <live.Loose listed={listedIds} nameOf={nameOf} onSession={goSession} onOpen={openFresh} />
                  {view &&
                    (roots?.length === 0 ? (
                      <p className="muted">등록된 폴더가 없다.</p>
                    ) : (
                      <SessionList view={view} now={now} selected={making ? null : selected} Row={live.Row} persona={persona} personas={personas} onSelect={select} onFolder={(id) => navigate({ pathname: id !== null ? folderPath(base, id) : ask ? pathname : listPath, search })} onManage={() => openTab('manage')} fromConfig={setup.from === 'config'} />
                    ))}
                </ScrollArea>
              </section>
              <div className="sessions__main" ref={main}>
                {placed && !making && (
                  <SessionNotes row={placed} folderName={desk?.folders.find((f) => f.id === placed.folder)?.name ?? null} persona={persona} personas={personas} onPersona={(p) => goPersona(`${sessionPath(p.base, placed)}${search}`)} onManage={() => openTab('manage')} />
                )}
                {making ? (
                  <article className="sessions__view">
                    <live.Fresh key={fresh.n} term={fresh.term} onTerm={(term) => setFresh((f) => f && { ...f, term })} nameOf={nameOf} onSession={goSession} onSent={() => window.setTimeout(reload, 1500)} />
                  </article>
                ) : selected && seed !== null ? (
                  <SessionCaptureView session={selected} seed={seed} />
                ) : selected ? (
                  <SessionView key={key} session={selected} mode={mode} onMode={setMode} live={isLive(selected, now)} Dock={live.Dock} nameOf={nameOf} onSession={goSession} />
                ) : (
                  <>
                    {asked.state === 'missing' && (
                      <p className="sessions__note" role="status">
                        그 세션을 찾지 못했다.
                      </p>
                    )}
                    <p className="muted sessions__hint">왼쪽 목록에서 세션을 고른다.</p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </RootWord.Provider>
  )
}
