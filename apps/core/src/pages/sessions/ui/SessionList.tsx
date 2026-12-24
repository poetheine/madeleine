import { useState, type KeyboardEvent } from 'react'
import { MASK, mockSessionFolder, mockSessionRoot, useMock } from '@madeleine/foundry/lib'
import { isLive } from '../lib/follow'
import { useRootWord } from '../lib/rootWord'
import type { SessionLive } from '../model/live'
import type { ListView, SessionGroup, SessionRow } from '../model/desk-view'
import type { SessionInfo } from '../model/types'
import { Badges, Note, personaLabel, rangeText, sizeText, titleOf, type PersonaLite } from './parts'

// 세션 목록 (이슈 #139): 지금 페르소나의 폴더마다 Live, 맨 아래 접힌 Archived(안에서도 폴더마다), 끝에 빠진 수.
// 폴더가 하나도 없거나 읽지 못하면 거르지 않고 저장소마다 모두 보인다 (무엇을 보일지는 model/desk-view).
// 한 줄: 이름(없으면 id 앞 여덟 글자, 전체 id는 title) · 저장소 · 처음 때 ~ 마지막 때 · 크기. 고친 때가 1분 안이면 "쓰는 중".
// 키보드: ↑ ↓ Home End로 Live와 펼친 Archived를 이어서 옮기고 Enter · 빈칸으로 고른다 (줄마다 button)
// 갈무리 보기 (plan-capture-safe 걸음 3 · security-session-folders SF13): 세션 이름과 id는 글 · title 모두 가림 글자, 저장소 · 폴더 이름은 목업 — 고름 표시는 그대로

// 설정에 적은 폴더에 기록이 없을 때 (경로는 보이지 않는다)
const EMPTY_CONFIG = '이 폴더에서 연 대화가 아직 없다. Claude Code는 기본으로 30일 지난 기록을 지운다.'

export function SessionList({
  view,
  now,
  selected,
  persona,
  personas,
  onSelect,
  onFolder,
  onManage,
  Row,
  fromConfig = false,
}: {
  view: ListView
  now: number
  selected: { root: string; id: string } | null
  persona: PersonaLite
  personas: readonly PersonaLite[]
  onSelect: (s: SessionInfo) => void
  onFolder: (id: string | null) => void
  onManage: () => void
  Row: SessionLive['Row'] // 열어 둔 세션의 상태 (model/live). 없으면 아무것도 그리지 않는다
  fromConfig?: boolean // 받은 사람이 설정에 적은 폴더 — 빈 묶음의 글이 다르다
}) {
  const { seed } = useMock()
  const word = useRootWord()
  const { plain, only, lost, live, archived, outside } = view
  const repoName = (root: string) => (seed !== null ? mockSessionRoot(seed, root) : root)
  const groupName = (g: SessionGroup) => (g.kind === 'repo' ? repoName(g.name) : seed !== null ? mockSessionFolder(seed, g.key) : g.name)
  const isOn = (s: SessionRow) => selected?.root === s.root && selected.id === s.id

  // Archived는 접힌 채로. 보관한 세션이 골라지면(주소로 열기) 펼친다
  const key = selected ? `${selected.root}/${selected.id}` : ''
  const inside = archived.some((g) => g.rows.some(isOn))
  const [fold, setFold] = useState({ key: '', open: false })
  if (fold.key !== key) setFold({ key, open: fold.open || inside }) // 그리면서 맞춘다 — 부모가 그 줄을 찾아 보이게
  const shelf = archived.reduce((n, g) => n + g.rows.length, 0)

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(e.key)) return
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.sessions__row'))
    const at = rows.indexOf(e.target as HTMLButtonElement)
    if (at === -1) return
    e.preventDefault()
    const next = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : rows.length - 1
    rows[Math.max(0, Math.min(rows.length - 1, next))]?.focus()
  }

  const list = (rows: SessionRow[]) => (
    <ul className="sessions__list">
      {rows.map((s) => {
        const on = isOn(s)
        return (
          <li key={`${s.root}/${s.id}`}>
            <button type="button" className={`sessions__row${on ? ' is-selected' : ''}`} aria-current={on ? 'true' : undefined} title={seed !== null ? MASK : s.id} onClick={() => onSelect(s)}>
              <span className="sessions__row-top">
                {seed === null && s.name ? <strong className="sessions__row-name">{s.name}</strong> : <code className="sessions__row-id">{seed !== null ? MASK : titleOf(s)}</code>}
                <Badges s={s} writing={isLive(s, now)} />
                <span className="sessions__row-size">{sizeText(s.size)}</span>
              </span>
              <span className="sessions__row-meta">
                {!plain && `${repoName(s.root)} · `}
                {rangeText(s.first, s.last)}
              </span>
            </button>
            <Row id={s.id} />
          </li>
        )
      })}
    </ul>
  )

  const toManage = (label: string) => (
    <button type="button" onClick={onManage}>
      {label}
    </button>
  )

  // 이은 폴더만 보는 페르소나에서 보일 것이 없다 — 세션 주소로 연 때만 여기 온다 (그 밖에는 SessionsPage가 목록 대신 안내 쪽을 세운다)
  if (view.shut)
    return (
      <div className="sessions__roots">
        {view.shut === 'down' ? <Note tone="warn">폴더를 읽지 못했습니다. 이 페르소나에서는 이은 폴더의 세션만 보입니다.</Note> : <Note action={toManage('관리에서 폴더 만들기')}>이 페르소나에 이은 폴더가 없습니다.</Note>}
      </div>
    )

  return (
    <div className="sessions__roots" onKeyDown={move}>
      {plain === 'down' && <Note tone="warn">폴더를 읽지 못해 모든 세션을 {word}마다 보인다. Archived 표시도 지금은 없다.</Note>}
      {plain === 'empty' && <Note action={toManage('관리에서 폴더 만들기')}>아직 폴더가 없어 모든 세션을 {word}마다 보인다.</Note>}
      {lost && (
        <Note tone="warn">
          {lost === 'gone' ? '이 주소의 폴더는 지워졌다.' : '이 주소의 폴더가 없다.'} {persona.label}의 폴더를 모두 보인다.
        </Note>
      )}
      {only && (
        <div className="sessions__only">
          <span>
            폴더 하나만 보는 중{only.persona !== persona.id && ` · ${personaLabel(personas, only.persona)}의 폴더`}
          </span>
          <button type="button" onClick={() => onFolder(null)}>
            {persona.label} 모두 보기
          </button>
        </div>
      )}
      {!plain && live.length === 0 && (
        <div className="sessions__none">
          <p>
            <strong>{persona.label}의 폴더가 없다.</strong>
          </p>
          <p>폴더를 만들어 이 페르소나에 이으면 그 안의 세션이 여기에 뜬다.</p>
          {toManage('관리에서 폴더 만들기')}
        </div>
      )}
      {live.map((g) => (
        <section key={g.key} className="sessions__root" aria-label={`${groupName(g)} 세션`}>
          <h3 className="sessions__root-name">
            {g.kind === 'folder' && !only ? (
              <button type="button" className="sessions__folder" title="이 폴더만 보기" onClick={() => onFolder(g.key)}>
                {groupName(g)}
              </button>
            ) : (
              groupName(g)
            )}{' '}
            <span className="muted">{g.rows.length}</span>
          </h3>
          {g.missing ? (
            <p className="muted sessions__empty">폴더를 찾지 못했다.</p>
          ) : g.rows.length === 0 ? (
            <p className="muted sessions__empty">{fromConfig ? EMPTY_CONFIG : plain ? '세션 없음' : 'Live 세션 없음'}</p>
          ) : (
            list(g.rows)
          )}
        </section>
      ))}
      {shelf > 0 && (
        <section className="sessions__root" aria-label="Archived 세션">
          <button type="button" className="sessions__shelf" aria-expanded={fold.open} onClick={() => setFold({ key, open: !fold.open })}>
            <span aria-hidden="true">{fold.open ? '▾' : '▸'}</span> Archived <span className="muted">{shelf}</span>
          </button>
          {fold.open &&
            archived.map((g) => (
              <div key={g.key} className="sessions__root">
                <h4 className="sessions__shelf-name">{groupName(g)}</h4>
                {list(g.rows)}
              </div>
            ))}
        </section>
      )}
      {outside > 0 && (
        <p className="sessions__outside" data-outside={outside}>
          {only ? '다른 폴더' : '다른 페르소나'} · 폴더 없음 {outside}개{' '}
          <button type="button" className="link" onClick={onManage}>
            관리에서 보기
          </button>
        </p>
      )}
    </div>
  )
}
