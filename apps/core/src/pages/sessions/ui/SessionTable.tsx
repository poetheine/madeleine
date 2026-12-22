import { DESK_SESSIONS_MAX, keyOf, type SessionDesk, type SessionKey, type SessionState } from '@madeleine/db/session-desk'
import { useRef, useState } from 'react'
import { formatKst } from '@madeleine/foundry/lib'
import { isLive } from '../lib/follow'
import { useRootWord } from '../lib/rootWord'
import type { SessionRow } from '../model/desk-view'
import type { Run } from './ManageTab'
import { Badges, FolderSelect, NO_FOLDER, sizeText, titleOf, type PersonaLite } from './parts'

// 관리 탭의 세션 표: 거르기 · 여럿 고르기 · 다른 폴더로 옮기기 · Live와 Archived.
// 한꺼번에 하는 것은 보이는 줄 가운데 고른 것에만 — 거르기로 가려진 줄은 바뀌지 않는다
const HOME = '@home' // 폴더 id의 꼴이 아닌 값: 저장소의 폴더로 돌려보냄

export function SessionTable({ rows, desk, now, personas, locked, run }: { rows: SessionRow[]; desk: SessionDesk; now: number; personas: readonly PersonaLite[]; locked: boolean; run: Run }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [persona, setPersona] = useState('all')
  const [state, setState] = useState<'all' | SessionState>('all')
  const [target, setTarget] = useState('')
  const word = useRootWord()

  const shown = rows.filter((r) => (persona === 'all' || (r.persona ?? 'none') === persona) && (state === 'all' || r.state === state))
  const chosen = shown.filter((r) => picked.has(keyOf(r)))
  const all = shown.length > 0 && chosen.length === shown.length
  const tooMany = chosen.length > DESK_SESSIONS_MAX
  const off = locked || chosen.length === 0 || tooMany
  const homeOf = new Map(desk.repos.map((r) => [r.name, r.folder]))
  const folderName = (id: string | null) => desk.folders.find((f) => f.id === id)?.name ?? NO_FOLDER
  const aim = target === HOME || desk.folders.some((f) => f.id === target) ? target : ''

  const toggle = (key: string) => {
    const next = new Set(picked)
    if (!next.delete(key)) next.add(key)
    setPicked(next)
  }
  const keys = (list: SessionRow[]): SessionKey[] => list.map(({ root, id }) => ({ root, id }))
  const move = (list: SessionRow[], to: string | null, who: string) => run('session-move', { sessions: keys(list), folder: to }, `${who} 옮겼다 → ${to === null ? (list.length === 1 ? folderName(homeOf.get(list[0].root) ?? null) : `자기 ${word}의 폴더`) : folderName(to)}`)
  const turn = (list: SessionRow[], to: SessionState, who: string) => run('session-state', { sessions: keys(list), state: to }, `${who} ${to === 'live' ? 'Live' : 'Archived'}로 바꿨다.`)
  // 한꺼번에 한 것이 되면 고른 것을 비운다 — 다음에 고른 줄에 앞의 것이 섞여 가지 않게. 단추가 흐려지므로 초점은 그 줄의 말로
  const count = useRef<HTMLSpanElement>(null)
  const bulk = async (sent: Promise<boolean>) => {
    if (!(await sent)) return
    setPicked(new Set())
    setTarget('')
    count.current?.focus()
  }

  return (
    <section aria-labelledby="manage-sessions">
      <div className="manage__head">
        <h3 id="manage-sessions">
          세션 <span className="muted">{shown.length}</span>
        </h3>
        <label>
          페르소나{' '}
          <select value={persona} onChange={(e) => setPersona(e.target.value)}>
            <option value="all">모두</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="none">없음</option>
          </select>
        </label>
        <label>
          상태{' '}
          <select value={state} onChange={(e) => setState(e.target.value as 'all' | SessionState)}>
            <option value="all">모두</option>
            <option value="live">Live</option>
            <option value="archived">Archived</option>
          </select>
        </label>
      </div>

      <div className="manage__bulk" role="group" aria-label="고른 세션에 하기">
        <span role="status" tabIndex={-1} ref={count}>{tooMany ? `${chosen.length}개 고름 — 한 번에 ${DESK_SESSIONS_MAX}개까지` : chosen.length > 0 ? `${chosen.length}개 고름` : '줄을 고르면 한꺼번에 바꾼다'}</span>
        <select aria-label="고른 세션을 옮길 폴더" value={aim} disabled={off || desk.folders.length === 0} onChange={(e) => setTarget(e.target.value)}>
          <option value="">옮길 폴더…</option>
          {desk.folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
          <option value={HOME}>자기 {word}의 폴더</option>
        </select>
        <button type="button" disabled={off || aim === ''} onClick={() => void bulk(move(chosen, aim === HOME ? null : aim, `${chosen.length}개를`))}>
          옮기기
        </button>
        <button type="button" disabled={off} onClick={() => void bulk(turn(chosen, 'archived', `${chosen.length}개를`))}>
          Archived로
        </button>
        <button type="button" disabled={off} onClick={() => void bulk(turn(chosen, 'live', `${chosen.length}개를`))}>
          Live로
        </button>
        {chosen.some((s) => isLive(s, now)) && <span className="sessions__badge sessions__badge--warn">쓰는 중인 세션이 들어 있다</span>}
      </div>

      {shown.length === 0 ? (
        <p className="sessions__none">이 조건에 맞는 세션이 없다.</p>
      ) : (
        <div className="manage__scroll">
          <table className="manage__table">
            <thead>
              <tr>
                <th scope="col">
                  <input type="checkbox" aria-label="보이는 세션 모두 고르기" disabled={locked} checked={all} onChange={() => setPicked(all ? new Set() : new Set(shown.map(keyOf)))} />
                </th>
                <th scope="col">세션</th>
                <th scope="col">폴더</th>
                <th scope="col">상태</th>
                <th scope="col">{word}</th>
                <th scope="col">마지막</th>
                <th scope="col">크기</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => {
                const key = keyOf(s)
                const title = titleOf(s)
                const home = homeOf.get(s.root) ?? null
                return (
                  <tr key={key} data-session={s.id} className={picked.has(key) ? 'is-picked' : undefined}>
                    <td>
                      <input type="checkbox" aria-label={`${title} 고르기`} disabled={locked} checked={picked.has(key)} onChange={() => toggle(key)} />
                    </td>
                    <th scope="row" title={s.id}>
                      <span className="manage__name">{title}</span> <Badges s={s} writing={isLive(s, now)} archived={false} />
                    </th>
                    <td>
                      <FolderSelect
                        folders={desk.folders.filter((f) => f.id !== home || s.moved)}
                        label={`${title}의 폴더`}
                        none={`${folderName(home)} (${word} 따름)`}
                        value={s.moved ? s.folder : null}
                        disabled={locked || desk.folders.length === 0}
                        onChange={(to) => void move([s], to, `'${title}' 세션을`)}
                      />
                    </td>
                    <td>
                      <select aria-label={`${title}의 상태`} disabled={locked} value={s.state} onChange={(e) => void turn([s], e.target.value as SessionState, `'${title}' 세션을`)}>
                        <option value="live">Live</option>
                        <option value="archived">Archived</option>
                      </select>
                    </td>
                    <td>
                      <code>{s.root}</code>
                    </td>
                    <td className="manage__num">{formatKst(s.last)}</td>
                    <td className="manage__num">{sizeText(s.size)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
