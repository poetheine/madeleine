import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { situationBadge } from '@schemas/situation-schema'
import { MY_PERSONA_LIMITS } from '@schemas/my-persona-schema'
import { ApiError } from '@madeleine/foundry/api'
import { useTerms } from '@madeleine/foundry/lib'
import { defaultPersona, orderedPersonas, personaName, usePersona, usePersonaListState, usePersonaPrefs, usePersonas, type PersonaChoice, type PersonaPref } from '@madeleine/foundry/persona'
import { Ask, Button, ButtonProvider, useLeaveGuard } from '@madeleine/foundry/ui'
import { changePersona, COLOR_VALUES, colorOf, getGonePersonas, useMyPersonas, type GonePersona, type MyPersona } from '@/entities/my-persona'
import { useHomePieces } from '@/widgets/persona-home'
import { NewPersona } from '@/widgets/persona-new'
import { isEdited, PersonaDetail, withoutSent, type Edit } from './PersonaDetail'
import { PersonaBadge, PersonaRows } from './PersonaRows'
import './personas-page.css'

// 페르소나 관리 (docs/spec/spec-persona-admin.md, 이슈 #21 걸음 4): 왼쪽에서 내 배지 메뉴에 보일 것 · 순서 · 기본을 고르고, 오른쪽에서 하나를 본다. 만든 페르소나는 거기서 고치고 지운다
// 어느 페르소나에서 열어도 같은 화면 (휴지통과 같은 길). 켬 · 순서 · 기본의 저장은 한 번에 (PUT /api/portal/personas), 이름 · 배지 · 색은 그 페르소나의 파일에 따로.
// 갈무리 보기에서는 덮인다 — 선언에 captureReady를 적지 않는다 (docs/security/security-persona-create.md PC24). 가린 이름이 고치는 칸에 들지 않게

type Pick3 = Pick<PersonaPref, 'id' | 'enabled' | 'isDefault'>
const picksOf = (rows: PersonaChoice[]): Pick3[] => rows.map((r) => ({ id: r.persona.id, enabled: r.enabled, isDefault: r.isDefault }))
const keyOf = (rows: PersonaChoice[]) => JSON.stringify(picksOf(rows))
const prefsOf = (picks: Pick3[]): PersonaPref[] => picks.map((p, i) => ({ ...p, position: i }))

// 저장하지 않은 고름을 지금 있는 페르소나에 얹는다: 지운 것은 빠지고, 새로 온 것은 맨 뒤에 저장된 대로
function mergeRows(draft: Pick3[] | null, saved: PersonaChoice[]): PersonaChoice[] {
  if (!draft) return saved
  const byId = new Map(saved.map((r) => [r.persona.id, r]))
  const hasDefault = draft.some((d) => d.isDefault && byId.has(d.id))
  const kept = draft.flatMap((d) => (byId.has(d.id) ? [{ persona: byId.get(d.id)!.persona, enabled: d.enabled, isDefault: d.isDefault }] : []))
  const ids = new Set(draft.map((d) => d.id))
  return [...kept, ...saved.filter((r) => !ids.has(r.persona.id)).map((r) => ({ ...r, isDefault: r.isDefault && !hasDefault }))]
}

const day = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
const whyOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Gone = { status: 'loading' | 'error' | 'ready'; list: GonePersona[] }

// folders = 세션 폴더를 쓰는 판인가 (app/edition.ts) · goes · keeps = 지우면 사라지는 것 · 지워도 남는 것 가운데 묶음이 준 것 (app/part.ts)
const NONE: readonly string[] = []
export function PersonaAdminPage({ folders = true, goes = NONE, keeps = NONE }: { folders?: boolean; goes?: readonly string[]; keeps?: readonly string[] }) {
  const terms = useTerms()
  const list = usePersonas()
  const listed = usePersonaListState() // 만든 페르소나를 모르는 채 저장하면 그 줄의 기본이 말없이 풀린다 (docs/security/security-persona-create.md PC14)
  const current = usePersona()
  const { prefs, error, save, reload: reloadPrefs } = usePersonaPrefs()
  const mine = useMyPersonas()
  const { reload: reloadMine, edit: editMine } = mine
  const { button } = useHomePieces()
  const saved = useMemo(() => orderedPersonas(list, prefs), [list, prefs])
  const [draft, setDraft] = useState<Pick3[] | null>(null)
  const rows = useMemo(() => mergeRows(draft, saved), [draft, saved])
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [gone, setGone] = useState<Gone>({ status: 'loading', list: [] })
  const [picked, setPicked] = useState<string | null>(null)
  const [opened, setOpened] = useState(false) // 좁은 화면에서 목록 대신 상세가 보이나
  const [asking, setAsking] = useState<string | null>(null) // 지우기 전 글을 편 것
  const [making, setMaking] = useState(false)
  const [busy, setBusy] = useState<'save' | 'other' | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const goneTurn = useRef(0) // 나중에 부른 것의 답만 받는다
  const readGone = useCallback(() => {
    const at = ++goneTurn.current
    getGonePersonas().then(
      (got) => goneTurn.current === at && setGone({ status: 'ready', list: got }),
      () => goneTurn.current === at && setGone((g) => (g.status === 'ready' ? g : { status: 'error', list: [] })),
    )
  }, [])
  const editGone = (change: (all: GonePersona[]) => GonePersona[]) => {
    if (gone.status !== 'ready') return readGone()
    goneTurn.current++ // 앞서 부른 답이 고친 목록을 덮지 않게
    setGone((g) => ({ ...g, list: change(g.list) }))
  }
  const readAgain = useCallback(() => {
    reloadMine()
    reloadPrefs()
    readGone()
  }, [reloadMine, reloadPrefs, readGone])
  // 열 때마다 다시 읽는다 — 다른 창에서 만들고 끄고 지운 것이 보이게. 앱을 켜며 읽는 중이면 그것으로 된다
  const first = useRef(mine.status)
  useEffect(() => {
    if (first.current === 'off') return
    if (first.current === 'ready') readAgain()
    else readGone()
    return () => void goneTurn.current++
  }, [readAgain, readGone])

  const dirty = keyOf(rows) !== keyOf(saved)
  const editingIds = useMemo(() => new Set(mine.list.flatMap((p) => (isEdited(p, edits[p.id]) ? [p.id] : []))), [mine.list, edits])
  const editing = editingIds.size > 0
  const { mark, asked } = useLeaveGuard(() => (setDraft(null), setEdits({})))
  useEffect(() => mark('list', dirty), [mark, dirty])
  useEffect(() => mark('edit', editing), [mark, editing])

  const enabledCount = rows.filter((r) => r.enabled).length
  const none = enabledCount === 0
  // 지금 기본으로 열릴 페르소나 (정한 것이 없으면 메뉴 맨 위)
  const effectiveDefault = defaultPersona(rows.map((r) => r.persona), prefsOf(picksOf(rows)))
  const shown = rows.find((r) => r.persona.id === picked) ?? rows.find((r) => r.persona.id === current.id) ?? rows[0]
  const shownId = shown.persona.id
  const shownAt = rows.indexOf(shown)
  const shownMine = mine.list.find((p) => p.id === shownId)
  const full = mine.list.length + gone.list.length >= MY_PERSONA_LIMITS.files

  // 다음에 초점이 갈 자리. DOM에 id를 적지 않으려고 요소를 들고 있는다
  const names = useRef(new Map<string, HTMLElement>())
  const backs = useRef(new Map<string, HTMLElement>())
  const heading = useRef<HTMLHeadingElement>(null)
  const noteBox = useRef<HTMLDivElement>(null)
  const next = useRef<{ at: 'name' | 'back' | 'detail' | 'shown' | 'note'; id: string } | null>(null)
  useEffect(() => {
    const want = next.current
    if (!want) return
    if (want.at === 'note') {
      next.current = null
      if (document.activeElement === document.body) noteBox.current?.focus() // 누른 단추가 사라졌을 때만
      return
    }
    const name = names.current.get(want.id)
    const el = want.at === 'back' ? backs.current.get(want.id) : want.at === 'name' || (want.at === 'shown' && name?.checkVisibility?.()) ? name : heading.current
    if (!el) return
    next.current = null
    el.focus()
  })
  const keepIn = (map: typeof names) => (id: string, el: HTMLElement | null) => void (el ? map.current.set(id, el) : map.current.delete(id))
  const keepName = useMemo(() => keepIn(names), [])

  // 알림 자리가 생기거나 사라져도 누른 줄이 손 밑에서 밀리지 않게 그만큼 굴린다
  const panes = useRef<HTMLDivElement>(null)
  const panesTop = useRef<number | null>(null)
  const topNow = () => panes.current?.getBoundingClientRect().top ?? 0
  const keepPlace = () => void (panesTop.current = topNow())
  useLayoutEffect(() => {
    const was = panesTop.current
    panesTop.current = null
    const moved = was === null ? 0 : topNow() - was
    if (moved) window.scrollBy({ top: moved, behavior: 'instant' })
  })

  const change = (f: (picks: Pick3[]) => Pick3[]) => (keepPlace(), setMessage(null), setDraft(f(picksOf(rows))))
  const moveTo = (from: number, to: number) =>
    change((ps) => {
      if (from === to || to < 0 || to >= ps.length) return ps
      const moved = [...ps]
      const [item] = moved.splice(from, 1)
      moved.splice(to, 0, item)
      return moved
    })
  const toggle = (id: string) => change((ps) => ps.map((p) => (p.id === id ? { ...p, enabled: !p.enabled, isDefault: p.enabled ? false : p.isDefault } : p))) // 끄면 기본도 풀린다
  // null = 정하지 않음 (메뉴 맨 위)
  const setDefault = (id: string | null) => change((ps) => ps.map((p) => ({ ...p, isDefault: p.id === id, enabled: p.id === id ? true : p.enabled })))

  // 이름을 누르면 상세로. 넓은 화면에서는 초점을 이름에 두고, 목록이 숨는 좁은 화면에서는 상세의 제목으로. 이미 고른 이름을 또 누르면 넓은 화면에서도 제목으로 (Tab으로는 목록을 다 지나야 한다)
  const show = (id: string) => {
    const again = id === shownId && heading.current?.checkVisibility?.() !== false
    setPicked(id)
    setOpened(true)
    setAsking(null)
    if (again) heading.current?.focus()
    else next.current = { at: 'shown', id }
  }
  const backToList = () => {
    setOpened(false)
    next.current = { at: 'name', id: shownId }
  }

  const run = async (kind: 'save' | 'other', failed: string, work: () => Promise<void>) => {
    if (busy) return
    setBusy(kind)
    setMessage(null)
    try {
      await work()
    } catch (e) {
      setMessage({ tone: 'error', text: `${failed}: ${whyOf(e)}` })
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) readAgain()
    } finally {
      setBusy(null)
    }
  }
  const submit = () =>
    run('save', '저장하지 못함', async () => {
      const held = noteBox.current?.contains(document.activeElement)
      await save(prefsOf(picksOf(rows)))
      keepPlace()
      if (held) next.current = { at: 'note', id: '' }
      setDraft((d) => (d === draft ? null : d)) // 저장하는 동안 더 바꾼 것은 남긴다
      setMessage({ tone: 'ok', text: `저장함 · 메뉴에 ${enabledCount}개 · 기본 ${personaName(effectiveDefault)}` })
    })
  const dropDraft = () => {
    keepPlace()
    next.current = { at: 'note', id: '' }
    setDraft(null)
    setMessage({ tone: 'ok', text: '바꾼 것을 버렸다' })
  }
  const saveEdit = (of: MyPersona, sent: Edit | undefined, body: Parameters<typeof changePersona<'edit'>>[2]) =>
    run('other', '바꾸지 못함', async () => {
      const { seen } = await changePersona(of, 'edit', body)
      const had = of.badge === situationBadge({ label: of.label }) ? undefined : of.badge
      const badge = situationBadge({ label: body.label, badge: body.badge === undefined ? had : (body.badge ?? undefined) })
      editMine((all) => all.map((p) => (p.id === of.id ? { ...p, seen, label: body.label, badge, color: body.color ?? p.color } : p)))
      setEdits((all) => ({ ...all, [of.id]: withoutSent(all[of.id], sent) }))
      setMessage({ tone: 'ok', text: `바꾸었다: ${body.label}` })
      reloadMine() // 배지를 파일에 적었는지는 목록이 안다
    })
  const remove = (of: MyPersona) =>
    run('other', '지우지 못함', async () => {
      const { seen, deleted = new Date().toISOString() } = await changePersona(of, 'delete', {})
      next.current = { at: 'back', id: of.id }
      editMine((all) => all.filter((p) => p.id !== of.id))
      editGone((all) => [...all.filter((p) => p.id !== of.id), { ...of, seen, deleted }])
      setEdits(({ [of.id]: _, ...rest }) => rest)
      setAsking(null)
      setPicked(null)
      setOpened(false)
      setMessage({ tone: 'ok', text: `지웠다: ${of.label}. 아래 "지운 것"에서 되돌릴 수 있다` })
    })
  const restore = (of: GonePersona) =>
    run('other', '되돌리지 못함', async () => {
      const { seen } = await changePersona(of, 'restore', {})
      const { deleted: _, ...rest } = of
      next.current = { at: 'name', id: of.id }
      editGone((all) => all.filter((p) => p.id !== of.id))
      editMine((all) => [...all.filter((p) => p.id !== of.id), { ...rest, seen }])
      setPicked(of.id)
      setMessage({ tone: 'ok', text: `되돌렸다: ${of.label}. 꺼 두었다` })
      reloadPrefs()
    })
  // 새 페르소나 창의 `켜기`: 꺼 둔 것 하나만 켜서 바로 저장한다. 저장하지 않은 다른 고름은 그대로 남는다
  const turnOn = (id: string) =>
    run('other', '켜지 못함', async () => {
      const on = (ps: Pick3[]) => ps.map((p) => (p.id === id ? { ...p, enabled: true } : p))
      await save(prefsOf(on(picksOf(saved))))
      setDraft((d) => d && on(d))
      setPicked(id)
      next.current = { at: 'name', id }
      setMessage({ tone: 'ok', text: `켰다: ${personaName(list.find((p) => p.id === id)!)}` })
    })

  const canMake = mine.status === 'ready' && !full && !busy
  return (
    <ButtonProvider value={button}>
      <div className="page persona-page">
        <header className="page__head">
          <h2>
            페르소나 관리
            <span className="page__sub">
              배지 메뉴에 보일 것 · 순서 · 기본 — 켠 것 {enabledCount} / 전체 {rows.length}
            </span>
          </h2>
          <div className="page__actions">
            {mine.status !== 'off' && (
              <Button label="새 페르소나…" disabled={!canMake} describedBy={full ? 'persona-full' : undefined} onClick={() => setMaking(true)} />
            )}
          </div>
        </header>
        {asked && (
          <Ask
            asked={asked}
            onStay={() => {
              next.current = { at: 'name', id: shownId }
              asked.stay()
            }}
          />
        )}
        <p className="muted">
          손잡이(≡)를 끌어 순서를 바꾼다 (손잡이에 초점을 두고 ↑ · ↓ 키로도, 이름을 눌러 <strong>위로</strong> · <strong>아래로</strong>로도). <strong>기본</strong>은 처음 들어올 때 열리는 페르소나 — 정하지 않으면 메뉴 맨 위.
          {terms && (
            <>
              {' '}
              앱에 든 것의 정의(활동 · 화면 · 메시지)는 저장소의 코드 · <code>schemas/personas</code>에서 고친다.
            </>
          )}
        </p>
        {error && <p className="error">고름을 읽지 못함 (모두 보이는 중): {error}</p>}
        {listed === 'loading' && <p className="muted" role="status">만든 페르소나를 읽는 중…</p>}
        {listed === 'error' && (
          <p className="error" role="alert" id="persona-unread">
            만든 페르소나를 읽지 못해 지금은 저장할 수 없다 <Button label="다시 읽기" size="sm" onClick={() => reloadMine()} />
          </p>
        )}
        {full && <p id="persona-full">지운 것까지 {MY_PERSONA_LIMITS.files}개가 찼다. 더 만들 수 없다.</p>}
        <div className="persona-note" ref={noteBox} tabIndex={-1} data-on={dirty || none || !!message || undefined}>
          <div className="persona-note__text">
            <div role="status">
              {message?.tone === 'ok' && <p className="save-note">{message.text}</p>}
              {dirty && !none && <p>저장하지 않은 것이 있다</p>}
            </div>
            {message?.tone === 'error' && <p className="error" role="alert">{message.text}</p>}
            {none && <p className="error" role="alert" id="persona-none">하나는 켜야 한다</p>}
          </div>
          {dirty && (
            <div className="persona-note__acts">
              <Button label="바꾼 것 버리기" disabled={busy !== null} onClick={dropDraft} />
              <Button label={busy === 'save' ? '저장 중…' : '저장'} kind="primary" describedBy={none ? 'persona-none' : listed === 'error' ? 'persona-unread' : undefined} disabled={busy !== null || none || listed !== 'ready'} onClick={() => void submit()} />
            </div>
          )}
        </div>
        <div className="persona-panes" ref={panes} data-opened={opened || undefined}>
          <div className="persona-panes__list">
            <PersonaRows rows={rows} shownId={shownId} currentId={current.id} topName={personaName(effectiveDefault)} editing={editingIds} keep={keepName} onMove={moveTo} onToggle={toggle} onDefault={setDefault} onShow={show} />
            {mine.status === 'ready' && mine.list.length + gone.list.length === 0 && <p className="muted">내가 만든 페르소나는 아직 없다. “새 페르소나”에 이름만 적으면 생긴다.</p>}
            {(gone.list.length > 0 || gone.status === 'error') && (
              <section aria-labelledby="persona-gone">
                <h3 id="persona-gone">지운 것</h3>
                {gone.status === 'error' && (
                  <p className="error" role="alert">
                    지운 것을 읽지 못했다 <Button label="다시 읽기" size="sm" onClick={readGone} />
                  </p>
                )}
                <ul className="persona-gone">
                  {[...gone.list]
                    .sort((a, b) => b.deleted.localeCompare(a.deleted))
                    .map((p) => (
                      <li key={p.id}>
                        <PersonaBadge of={{ accent: COLOR_VALUES[colorOf(p)], badge: p.badge }} />
                        <span className="persona-gone__name">
                          <b>{p.label}</b>
                          <small>{day(p.deleted)}에 지움</small>
                        </span>
                        <Button label={`${p.label} 되돌리기`} size="sm" disabled={busy !== null || listed !== 'ready'} ref={(el) => void (el ? backs.current.set(p.id, el) : backs.current.delete(p.id))} onClick={() => void restore(p)}>
                          되돌리기
                        </Button>
                      </li>
                    ))}
                </ul>
              </section>
            )}
            {mine.problems.length > 0 && (
              <section aria-labelledby="persona-bad">
                <h3 id="persona-bad">읽지 못한 파일</h3>
                <p className="muted">파일을 고치면 돌아온다.</p>
                <ul className="persona-bad">{mine.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
              </section>
            )}
          </div>
          <div className="persona-panes__detail">
            <p className="persona-panes__back">
              <Button label="목록으로" size="sm" onClick={backToList} />
            </p>
            <PersonaDetail
              key={shownId}
              row={shown}
              saved={saved.find((r) => r.persona.id === shownId)?.enabled ?? true}
              mine={shownMine}
              edit={edits[shownId]}
              now={shownId === current.id}
              at={shownAt}
              count={rows.length}
              onMove={(to) => moveTo(shownAt, to)}
              busy={busy !== null}
              withFolders={folders}
              goes={goes}
              keeps={keeps}
              heading={heading}
              asking={asking === shownId}
              onAsk={(on) => {
                setAsking(on ? shownId : null)
                if (!on) next.current = { at: 'detail', id: shownId }
              }}
              onEdit={(e) => {
                setEdits((all) => ({ ...all, [shownId]: e }))
                if (!Object.keys(e).length) next.current = { at: 'detail', id: shownId } // 그만두면 누른 단추가 사라진다
              }}
              onSave={(body) => shownMine && void saveEdit(shownMine, edits[shownId], body)}
              onDelete={() => shownMine && void remove(shownMine)}
            />
          </div>
        </div>
        <NewPersona open={making} onClose={() => setMaking(false)} onTurnOn={(id) => void turnOn(id)} />
      </div>
    </ButtonProvider>
  )
}
