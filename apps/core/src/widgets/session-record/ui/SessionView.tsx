import { useBottomStrip } from '@madeleine/shell'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { rangeText, type SessionInfo, type SessionLive, sizeText, titleOf } from '@/entities/session'
import { MessageFlow, type RenderBelow, type RenderPart } from '@/widgets/message-flow'
import { useFollowTail, type FollowState } from '../lib/useFollowTail'
import { usePictures } from '../lib/usePictures'
import { usePlace } from '../lib/usePlace'
import { useSessionWindow } from '../lib/useSessionWindow'
import { toFlow, type FlowCache, type PartInfo } from '../model/flow'
import { MAX_LINES, type Mode } from '../model/window'
import { FoldedPart } from './FoldedPart'
import { KeepPlace } from './KeepPlace'
import { PictureViewer } from './PictureViewer'
import { ThreadPictures } from './ThreadPictures'
import { keyBlocked } from '@madeleine/foundry/api'
import './session-record.css'

// 한 세션의 흐름: 쪽 단위로 이어 읽는다 (처음부터 / 끝에서부터). 다 받지도 다 그리지도 않는다 —
// 들고 있는 대화 줄은 MAX_LINES개까지(넘으면 반대쪽을 버림), 화면 밖 메시지는 그리기를 미루고(message-flow의 content-visibility),
// 접힌 조각은 펼치기 전까지 첫 줄 조금만 그린다

const n = (v: number) => v.toLocaleString('ko-KR')

const BUSY_LABEL = { first: '여는 중', forward: '다음 쪽 읽는 중', backward: '앞 쪽 읽는 중', tail: '새 줄 확인하는 중' } as const

const FOLLOW_LABEL: Record<FollowState, string> = { on: '이어 보는 중', rest: '쉬는 중', retry: '다시 시도 중', off: '꺼짐' }

// 화면 읽기: 새 글을 하나하나 읽지 않고 개수만, ANNOUNCE_MS에 한 번까지
const ANNOUNCE_MS = 10_000
function useAnnounce(added: number, load: number) {
  const [text, setText] = useState('')
  const told = useRef({ load, added })
  const latest = useRef(added)
  latest.current = added
  const timer = useRef(0)
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    timer.current = 0
  }, [])
  useEffect(() => {
    if (told.current.load !== load) told.current = { load, added: 0 }
    const flush = () => {
      const count = latest.current - told.current.added
      told.current.added = latest.current
      timer.current = count > 0 ? window.setTimeout(flush, ANNOUNCE_MS) : 0
      setText(count > 0 ? `새 글 ${n(count)}개` : '')
    }
    if (!timer.current && added > told.current.added) flush()
  }, [added, load])
  return text
}

// Dock = 본문 끝의 판 (entities/session의 SessionLive) · nameOf = 목록에 있는 세션의 이름
// scrollBox = 기록을 담아 스크롤하는 상자. 상자가 선 뒤에 그린다. 없으면 문서가 스크롤한다
export function SessionView({ session, mode, onMode, live, Dock, nameOf, onSession, scrollBox }: { session: SessionInfo; mode: Mode; onMode: (m: Mode) => void; live: boolean; Dock: SessionLive['Dock']; nameOf: (id: string) => string | null; onSession: (id: string) => void; scrollBox?: HTMLElement }) {
  const sentinel = useRef<HTMLDivElement>(null)
  const flowBox = useRef<HTMLDivElement>(null)
  const endMark = useRef<HTMLDivElement>(null)
  const protect = useRef<() => number | null>(() => null)
  const { win, busy, error, timing, forward, backward, refreshTail, readQuiet, reopenEnd, reopen } = useSessionWindow(session.root, session.id, mode, () => protect.current())
  const place = usePlace(flowBox, win, scrollBox)
  const pictures = usePictures(session.root, session.id, win?.end ?? null, reopen, scrollBox)
  protect.current = place.protect
  const follow = useFollowTail({ live, stamp: `${session.mtime}/${session.size}`, next: win?.next ?? null, end: win?.end ?? null, readQuiet })
  // 판은 셸의 바닥에 붙는다: 높이를 셸에 알려 본문이 그만큼 비우고, "새 글"과 초점이 간 단추가 그 위에 선다.
  // 제 상자 안이면(커맨드 센터) 판은 상자 밖에 있다 → 판이 자라 상자가 줄 때 읽던 자리만 지킨다
  const dock = useRef<HTMLDivElement>(null)
  const none = useRef<HTMLDivElement>(null)
  const { stay } = place
  useBottomStrip(scrollBox ? none : dock, { on: () => !!dock.current?.querySelector('[data-docked]'), after: stay })
  useLayoutEffect(() => {
    if (!scrollBox) return
    const sizes = new ResizeObserver(stay)
    sizes.observe(scrollBox)
    return () => sizes.disconnect()
  }, [scrollBox, stay])
  const announce = useAnnounce(win?.added ?? 0, win?.load ?? 0)

  const cache = useRef<FlowCache | undefined>(undefined)
  const windowLines = win?.lines
  const flow = useMemo(() => {
    if (!windowLines) return null
    const f = toFlow(windowLines, cache.current)
    cache.current = f.cache
    return f
  }, [windowLines])
  const infoRef = useRef(flow?.info)
  infoRef.current = flow?.info

  // "새 글 n ↓": 맨 아래로. 자리가 모자라 붙이지 못한 새 줄이 남았으면 끝을 다시 연다
  const showNew = () => {
    endMark.current?.focus({ preventScroll: true })
    if (!win || win.next === null) place.goBottom()
    else if (mode === 'end') reopenEnd()
    else onMode('end')
  }

  const more = forward
  const less = backward

  // 아래 끝 표시가 화면에 다가오면 다음 쪽
  const next = win?.next ?? null
  useEffect(() => {
    const el = sentinel.current
    if (!el || next === null) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) more()
    }, { root: scrollBox, rootMargin: '800px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [next, more, scrollBox])

  // 늘 같은 함수 (메시지가 그대로면 다시 그리지 않게) — 조각 정보는 그릴 때의 창에서 찾는다
  // results: 탭 안의 부름에 딸린 결과 조각 번호 (spec-conversation-viewers 15-4 — 펼치면 입력 아래에 결과)
  const renderPart: RenderPart = useCallback((_part, message, index, results) => {
    const infoAt = (i: number) => infoRef.current?.get(message.parts[i]?.key ?? '')
    const info = infoAt(index)
    if (!info) return null
    const nested = results?.map(infoAt).filter((r): r is PartInfo => !!r)
    return <FoldedPart info={info} results={nested?.length ? nested : undefined} />
  }, [])

  // 글 조각 바로 아래의 그림 (#227). 받은 뒤의 바뀜은 그림마다 따로 듣는다 — 메시지를 다시 그리지 않는다
  const renderBelow: RenderBelow = useCallback((_part, message, index) => {
    const [line, part] = (message.parts[index]?.key ?? '').split(':').map(Number)
    const info = infoRef.current?.get(message.parts[index]?.key ?? '')
    return info?.part.media && info.mark !== undefined ? <ThreadPictures list={info.part.media} line={line} part={part} mark={info.mark} ts={info.ts} /> : null
  }, [])

  const lines = win?.lines ?? []
  return (
    <pictures.Provider value={pictures.board}>
    <KeepPlace take={place.take} put={place.put}>
    <article className="sessions__view" data-boxed={scrollBox ? true : undefined} aria-label={`세션 ${titleOf(session)}`}>
      <header className="sessions__view-head">
        <h3 className="sessions__view-title">
          {session.name && <span className="sessions__view-name">{session.name}</span>}
          <code title={session.id}>{session.id.slice(0, 8)}</code>
          <span className="muted"> · {session.root}</span>
          {follow.writing && <span className="sessions__live">쓰는 중</span>}
        </h3>
        <p className="sessions__view-meta">
          <span>{rangeText(session.first, session.last)}</span>
          <span>{sizeText(session.size)}</span>
        </p>
        <div className="sessions__view-tools">
          <div className="sessions__modes" role="group" aria-label="어디서부터 읽나">
            <button type="button" className={mode === 'start' ? 'selected' : undefined} aria-pressed={mode === 'start'} onClick={() => onMode('start')}>
              처음부터
            </button>
            <button type="button" className={mode === 'end' ? 'selected' : undefined} aria-pressed={mode === 'end'} onClick={() => onMode('end')}>
              끝에서부터
            </button>
          </div>
          {/* 읽어 주는 것은 아래 sr-only 한 줄뿐: 줄 수는 새 줄이 붙을 때마다 바뀐다 */}
          <p className="sr-only" role="status">
            {busy ? `${BUSY_LABEL[busy]}…` : announce}
          </p>
          <p className="muted sessions__status">
            {busy ? `${BUSY_LABEL[busy]}…` : win ? `대화 줄 ${n(lines.length)}개${lines.length ? ` · 파일 줄 ${n(lines[0].line + 1)}–${n(lines[lines.length - 1].line + 1)}` : ''}` : ''}
            {!busy && flow && flow.hidden > 0 && ` · 가린 곳 ${n(flow.hidden)}`}
            {!busy && timing && ` · ${(timing.ms / 1000).toFixed(2)}초`}
          </p>
        </div>
      </header>

      {error && !keyBlocked() && (
        <p className="sessions__note sessions__note--error" role="alert">
          읽지 못했다: {error}
        </p>
      )}

      {win && win.head > 0 && (
        <div className="sessions__edge">
          <button type="button" onClick={less} disabled={!!busy}>
            앞 쪽 읽기
          </button>
          <span className="muted">
            {win.dropped.front > 0 ? `앞의 대화 줄 ${n(win.dropped.front)}개를 내려놓았다 (화면에 ${n(MAX_LINES)}개까지)` : `파일 줄 ${n(win.head)}번 앞은 아직 읽지 않았다`}
          </span>
        </div>
      )}

      <div ref={flowBox} className="sessions__flow">
        {busy === 'first' && !win ? (
          <p className="muted">여는 중…</p>
        ) : (
          flow && <MessageFlow messages={flow.messages} renderPart={renderPart} renderBelow={renderBelow} layout="tabs" links pageSize={Number.POSITIVE_INFINITY} />
        )}
        <div ref={endMark} className="sessions__flow-end" tabIndex={-1} />
        <div className="sessions__new">
          {place.unread > 0 && (
            <button type="button" onClick={showNew}>
              새 글 {n(place.unread)} <span aria-hidden>↓</span>
            </button>
          )}
        </div>
      </div>

      {win && win.next !== null && (
        <div ref={sentinel} className="sessions__edge">
          <button type="button" onClick={more} disabled={!!busy}>
            더 읽기
          </button>
          {win.dropped.back > 0 && <span className="muted">뒤의 대화 줄 {n(win.dropped.back)}개를 내려놓았다</span>}
        </div>
      )}
      {win && win.next === null && (
        <div className="sessions__edge">
          <span className="muted">끝{win.end !== null ? ` (파일 줄 ${n(win.end)}개)` : ''}</span>
          <button type="button" onClick={refreshTail} disabled={!!busy || win.end === null}>
            새 줄 확인
          </button>
          <button type="button" className={follow.auto ? 'selected' : undefined} aria-pressed={follow.auto} onClick={() => follow.setAuto((v) => !v)}>
            저절로 잇기
          </button>
          <span className="muted sessions__follow-state">{FOLLOW_LABEL[follow.state]}</span>
        </div>
      )}
      <div ref={dock} className="sessions__dock">
        <Dock session={session} writing={live} nameOf={nameOf} onSession={onSession} onSent={follow.expect} />
      </div>
      {pictures.board.view && <PictureViewer view={pictures.board.view} />}
    </article>
    </KeepPlace>
    </pictures.Provider>
  )
}
