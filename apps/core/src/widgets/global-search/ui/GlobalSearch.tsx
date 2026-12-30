import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { useLocation } from 'react-router'
import { Icon } from '@madeleine/icons'
import { docHref, holdForBoard, linkVerdict, safeHref } from '@/entities/keyword'
import { HIDDEN_TEXT, useMock } from '@madeleine/foundry/lib'
import { useMenuPersonas, useOwnPersona, useOwnTo, useOwnUnread, usePersonaNavigate } from '@madeleine/foundry/persona'
import { openOutside } from '@/shared/outside'
import { InputModule, type LineShape } from '@/widgets/input-module'
import { docQuery, firstAt, MODE_LABEL, modeOf, resultOf, vaultQuery, type Result, type ResultRow } from '../model/rows'
import { noPages, pageScreens, screensOf, withPages, type PagesFound } from '../model/screens'
import { isFindShortcut } from '../model/shortcut'
import { useDocs, type DocsAsk } from '../model/useDocs'
import { useFind } from '../model/useFind'
import { useVault, type VaultAsk } from '../model/useVault'
import './global-search.css'

// 헤더 가운데의 글로벌 검색 (docs/plan/plan-top-header.md 4절 · 10절 나-1 ~ 나-8, 이슈 #62). 칸은 입력 모듈의 한 줄 모양, 목록 · 맞추기 · 모드는 여기.
// 친 글은 이 화면의 상태에만 있다 — 저장소 · 주소에 남기지 않고, `%` 모드에서는 이 맥의 문서 검색에, 보통 모드에서는 이 맥의 볼트 검색에 보낸다 (서버는 기록하지 않는다). 바깥(구글)은 고를 때만

const ID = 'global-search'
const LIST = `${ID}-list`
const SHAPE: LineShape = { size: 'line' }
const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const OPEN_DIALOG = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]'

// 단축키를 넘길 자리: 웹 터미널에 초점 · 페이지 Drawer나 대화 상자가 떠 있음 (4-3절). 공통 메모 Drawer는 대화 상자가 아니라 걸리지 않는다
const busyElsewhere = () =>
  !!document.activeElement?.closest('.xterm') || [...document.querySelectorAll(OPEN_DIALOG)].some((el) => el.checkVisibility?.() ?? true)

// 볼트 · 우리 문서를 묻는 길: 그 기능의 묶음이 준다 (app/parts/search.tsx). 없는 것은 묻지도 그리지도 않는다
export type SearchSources = { vault?: VaultAsk; docs?: DocsAsk; pages?: () => PagesFound } // pages = 자유 페이지의 목록 (app/parts/free-pages.tsx). 늘 같은 것이어야 한다 — 부품 안에서 그대로 부르는 훅이다

// off: 시안용 더미 껍데기 — 모양만, 읽지도 열지도 않는다
export function GlobalSearch({ off, sources = {} }: { off?: boolean; sources?: SearchSources }) {
  const go = usePersonaNavigate()
  const menu = useMenuPersonas()
  const persona = useOwnPersona()
  const ownTo = useOwnTo()
  const unread = useOwnUnread() // 상황 안에서 돌아갈 페르소나를 아직 모른다 — 빌린 페르소나를 "지금"으로 치지 않는다
  const { pathname, search } = useLocation()
  const { scoped, state, error, load: loadTables } = useFind()
  const usePages = sources.pages ?? noPages
  const mine = usePages()
  const { reload: loadPages } = mine
  const load = useCallback(() => {
    loadTables()
    loadPages()
  }, [loadTables, loadPages])
  const [text, setText] = useState('')
  const [composing, setComposing] = useState(false)
  const [open, setOpen] = useState(false)
  const [inside, setInside] = useState(false) // 초점이 칸에 있다 (좁은 창: 칸이 헤더를 덮는다)
  const [picked, setPicked] = useState<string | null>(null) // 고른 줄의 key — 다시 읽어 줄이 움직여도 같은 줄
  const root = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLInputElement>(null)
  const back = useRef<HTMLElement | null>(null) // 닫으면 돌아갈 자리 (⌘K 전 · 좁은 창의 단추)
  const windowLeft = useRef(false) // 창이 초점을 잃은 것 (다른 창에 다녀옴) — 닫지도 다시 읽지도 않는다
  const quietly = useRef(false) // 조합을 끝내려고 잠깐 뺐다 넣는 초점
  const justIn = useRef(false) // 방금 초점이 들어왔다 — 누른 것이면 글을 골라 둔다

  // 갈무리 보기: 결과 줄(최근 · 키워드 · 링크 · 화면 · 문서 · 볼트)을 그리지 않고 한 줄만, 읽기 · 찾기 요청도 보내지 않는다 (plan-capture-safe 4절 8)
  const capture = useMock().on && !off
  const wasCapture = useRef(capture)
  useEffect(() => {
    // 열린 채 갈무리 보기를 끄면 그때 읽는다 (켬 동안에는 읽지 않았다)
    if (wasCapture.current && !capture && open) load()
    wasCapture.current = capture
  }, [capture, open, load])
  const { mode } = modeOf(text)
  const docs = useDocs(open && !capture ? docQuery(text, composing) : null, sources.docs)
  const vault = useVault(open && !capture ? vaultQuery(text, composing) : null, sources.vault)
  const [copied, setCopied] = useState<{ path: string; ok: boolean } | null>(null) // 볼트 경로를 복사했다 — 글이 바뀌거나 닫히면 지운다
  const owner = unread ? null : persona
  const pages = capture ? [] : pageScreens(mine, owner, pathname)
  const screens = mode === 'go' ? withPages(screensOf(menu.map((m) => m.persona), unread ? null : persona, pathname, ownTo), pages) : []
  const board = ownTo('keywords')
  const result: Result = capture ? { rows: [], say: `${HIDDEN_TEXT} — 찾기 결과`, blank: true } : resultOf(text, composing, { scoped, screens, docs, vault, board, docsOff: !sources.docs, pages, pagesBad: mine.status === 'error' })
  const { rows, say, blank } = result
  const found = rows.findIndex((r) => r.key === picked)
  const at = found >= 0 ? found : firstAt(result)
  const listed = open && rows.length > 0
  const groups = [...new Set(rows.map((r) => r.group))]
  const reads = mode === 'find' // 읽은 자료(키워드 · 링크)를 쓰는 모드
  const note = copied
    ? copied.ok
      ? `볼트 경로를 복사했다 — ${copied.path}`
      : `복사하지 못했다 — ${copied.path}`
    : capture
      ? say
      : reads && state === 'error'
      ? `읽지 못함: ${error}`
      : reads && !scoped && state === 'loading'
        ? '읽는 중…'
        : say
  const quiet = !copied && listed && !(reads && (state === 'error' || (!blank && rows[0].send))) // 결과 줄이 보이면 알림 글은 읽어 주기만

  const show = () => {
    if (open) return
    setOpen(true)
    if (!capture) load()
  }
  const enter = (from: HTMLElement | null) => {
    back.current = from
    flushSync(() => setInside(true)) // 좁은 창에서는 보여야 초점을 받는다
    box.current?.focus({ preventScroll: true })
    box.current?.select()
  }
  // 초점을 되돌린다. 돌아갈 자리가 없으면(눌러서 열었으면) 칸에 남는다
  const leave = () => {
    const to = back.current
    if (!to?.isConnected) return
    flushSync(() => setInside(false))
    to.focus({ preventScroll: true })
  }

  // 비우기. 조합 중이면 먼저 끝낸다 — 남은 글자가 뒤늦게 들어와 되살아나지 않게
  const empty = () => {
    if (composing) {
      quietly.current = true
      box.current?.blur()
      box.current?.focus({ preventScroll: true })
      quietly.current = false
    }
    setText('')
    setPicked(null)
    setComposing(false)
    setCopied(null)
  }

  useEffect(() => {
    if (off) return // 집중 모드에서도 건다 — ⌘K 전 자리(메모 칸)로 Esc가 되돌린다 (plan-focus-search.md 11-1절 3)
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!isFindShortcut(e, MAC) || busyElsewhere()) return
      e.preventDefault()
      const now = document.activeElement
      if (now === box.current) {
        show()
        box.current?.select()
      } else enter(root.current?.contains(now) ? back.current : now instanceof HTMLElement && now !== document.body ? now : null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // 고른 줄이 목록 밖이면 보이게
  useEffect(() => {
    if (listed && at >= 0) document.getElementById(`${LIST}-${at}`)?.scrollIntoView({ block: 'nearest' })
  }, [listed, at])

  // 앱 링크 줄을 누른 뒤 (#75): 여는 것은 브라우저의 <a href> 기본 동작이 한다. 닫고 비우기는 그 뒤로 미룬다 — 누른 줄이 기본 동작 전에 사라지지 않게
  const afterApp = () =>
    setTimeout(() => {
      empty()
      setOpen(false)
      leave()
    }, 0)

  const choose = (row: ResultRow, newTab: boolean) => {
    const { goal } = row
    if (goal.kind === 'app') {
      // Enter = 그 줄의 <a>를 누른 것과 같게 (5-1 정한 것 2): 처리기 안에서 바로, 새 탭 · window.open 없이
      const a = document.getElementById(`${LIST}-${rows.indexOf(row)}`)
      if (a instanceof HTMLAnchorElement) a.click()
      return
    }
    if (goal.kind === 'copy') {
      // 볼트 노트: 경로를 복사만 하고 목록에 머문다 — 무엇을 복사했는지 알림 글로 보인다
      const path = goal.text
      navigator.clipboard?.writeText(path).then(
        () => setCopied({ path, ok: true }),
        () => setCopied({ path, ok: false }),
      ) ?? setCopied({ path, ok: false })
      return
    }
    empty() // 골라 나갔으면 다음 검색은 빈 칸에서
    if (goal.kind === 'mode') {
      setText(goal.text)
      return
    }
    setOpen(false)
    if (goal.kind === 'board') {
      // 새 탭으로는 열지 않는다 — 글을 주소에 싣지 않고는 넘길 수 없다
      box.current?.blur()
      go(board, holdForBoard(goal.text))
      return
    }
    if (goal.kind === 'route' && !newTab) {
      if (goal.to === pathname + search && !search) return leave() // 이미 그 화면이다
      // 자리를 떠난다 — 초점은 게시판이 받는다
      box.current?.blur()
      go(goal.to)
      return
    }
    // 바깥 · 문서 · 새 탭 이동만 (앱 링크는 위에서 <a>로). 바깥은 웹 주소일 때만 — 앱 링크가 이 길로 오지 않게
    const to = goal.kind === 'route' ? goal.to : goal.kind === 'docs' ? docHref(goal.to) : linkVerdict(goal.to).kind === 'web' ? safeHref(goal.to) : null
    if (to) openOutside(to)
    leave()
  }

  // 조합 중에는 모듈이 부르지 않는다
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      if (!rows.length) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setPicked(rows[at < 0 ? (step > 0 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length].key)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (listed && at >= 0 && !e.repeat) choose(rows[at], e.metaKey || e.ctrlKey)
    } else onEscape(e)
  }
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || (!open && !text)) return
    e.preventDefault()
    e.stopPropagation() // 아래 화면의 Esc(에이전트 개관 · 페이지 Drawer)는 다음 번에
    if (open) {
      setOpen(false)
      setPicked(null)
      setCopied(null)
      leave()
    } else {
      box.current?.focus({ preventScroll: true }) // 지우기 단추에 있었으면 (단추가 사라진다)
      setText('')
    }
  }

  const onFocus = (e: FocusEvent) => {
    if (quietly.current) return
    if (windowLeft.current) {
      windowLeft.current = false
      return
    }
    setInside(true)
    if (e.target !== box.current || e.currentTarget.contains(e.relatedTarget)) return
    justIn.current = true
    show()
  }
  const onBlur = (e: FocusEvent) => {
    if (quietly.current || e.currentTarget.contains(e.relatedTarget)) return
    if (document.activeElement === e.target) {
      windowLeft.current = true
      return
    }
    justIn.current = false
    back.current = null
    setInside(false)
    setOpen(false)
    setComposing(false)
    setPicked(null)
    setCopied(null)
  }
  const onClick = () => {
    if (justIn.current) requestAnimationFrame(() => box.current?.select()) // 골라진 글을 누르면 브라우저가 누름 뒤에 고름을 푼다
    justIn.current = false
    show()
  }

  return (
    <div ref={root} className="gs" data-global-search data-inside={inside || undefined} data-takes-esc={open || (inside && text !== '') || undefined} inert={off}>
      <button type="button" className="app-header__button gs__button" aria-label="찾기 — 키워드 · 링크" onClick={(e) => enter(e.currentTarget)}>
        찾기
      </button>
      <div className="gs__field" onFocus={onFocus} onBlur={onBlur} onClick={onClick}>
        <InputModule
          shape={SHAPE}
          id={ID}
          name="find"
          placeholder="키워드 · 링크 찾기 (? 모드)"
          text={text}
          onText={(t) => {
            setText(t)
            setPicked(null)
            setCopied(null)
            show()
          }}
          line={{
            ref: box,
            className: 'gs__input',
            onKeyDown,
            onComposing: setComposing,
            maxLength: 2048,
            role: 'combobox',
            'aria-label': `글로벌 검색 — ${MODE_LABEL[mode]}`,
            'aria-haspopup': 'listbox',
            'aria-autocomplete': 'list',
            'aria-expanded': listed,
            'aria-controls': listed ? LIST : undefined,
            'aria-activedescendant': listed && at >= 0 ? `${LIST}-${at}` : undefined,
            'aria-keyshortcuts': MAC ? 'Meta+K' : 'Control+K',
          }}
        />
        {text ? (
          <button
            type="button"
            className="gs__clear"
            aria-label="검색어 지우기"
            title="검색어 지우기"
            onMouseDown={(e) => e.preventDefault()}
            onKeyDown={onEscape}
            onClick={(e) => {
              e.stopPropagation()
              empty()
              box.current?.focus({ preventScroll: true })
            }}
          >
            <span aria-hidden>✕</span>
          </button>
        ) : (
          <kbd className="gs__kbd" aria-hidden>
            {MAC ? '⌘K' : 'Ctrl+K'}
          </kbd>
        )}
      </div>
      {/* 어디를 눌러도 초점은 칸에 남는다 */}
      <div className="gs__pop" hidden={!open} onMouseDown={(e: MouseEvent) => e.preventDefault()}>
        {rows.length > 0 && (
          <div id={LIST} role="listbox" aria-label="찾은 것">
            {groups.map((g) => (
              <div key={g} role="group" aria-label={g} className="gs__group">
                <p aria-hidden>{g}</p>
                {rows.map((r, i) => {
                  if (r.group !== g) return null
                  const inner = (
                    <>
                      <span aria-hidden>{i === at ? '▸' : ''}</span>
                      <b>{r.title || '(비어 있음)'}</b>
                      <span className="gs__why">{r.why}</span>
                      {r.goal.kind === 'app' ? (
                        <span className="gs__end gs__end--app">
                          <Icon name="external-link" />
                          {r.end}
                        </span>
                      ) : (
                        <span className="gs__end">{r.end}</span>
                      )}
                    </>
                  )
                  // 앱 링크 줄: <a href>(다시 짠 주소)로 — 사용자가 누를 때만 열린다. target="_blank" 없음 (C1 · C3)
                  if (r.goal.kind === 'app')
                    return (
                      <a key={r.key} id={`${LIST}-${i}`} role="option" aria-selected={i === at} className="gs__row gs__row--app" href={r.goal.to} rel="noopener noreferrer" tabIndex={-1} data-app-link={r.goal.app} title={`${r.goal.appName}에서 열기 — ${r.goal.place}`} onClick={afterApp}>
                        {inner}
                      </a>
                    )
                  return (
                    <div key={r.key} id={`${LIST}-${i}`} role="option" aria-selected={i === at} className={r.send ? 'gs__row gs__row--send' : 'gs__row'} onClick={(e) => choose(r, e.metaKey || e.ctrlKey)}>
                      {inner}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        )}
        <p role="status" className={quiet ? 'sr-only' : 'gs__say'}>
          {note}
        </p>
      </div>
    </div>
  )
}
