import { lostMarks, type DeskAction, type DeskBodies, type SessionDesk, type SessionFolder } from '@madeleine/db/session-desk'
import { useMemo, useRef, useState } from 'react'
import { SITE } from '@/shared/config'
import type { Change, DeskState } from '../lib/useDesk'
import { useRootWord } from '../lib/rootWord'
import { useSteady } from '../lib/useSteady'
import { allSessions, placeAll } from '../model/desk-view'
import type { SessionRoot } from '../model/types'
import { DeleteDialog } from './DeleteDialog'
import { FolderForm, RenameForm } from './FolderForm'
import { FolderSelect, Note, NO_FOLDER, personaLabel, PersonaSelect, type PersonaLite } from './parts'
import { SessionTable } from './SessionTable'
import './manage.css'

// 관리 탭 (이슈 #138, docs/plan/plan-persona-sessions.md 4절): 폴더(사람이 만듦) · 저장소(이 컴퓨터의 실제 폴더) · 세션.
// 바꾸면 바로 저장하고 한 번 되돌린다. 규칙은 서버와 같은 순수 함수(@madeleine/db/session-desk), 답에 실린 전부로 다시 그린다.
// 고치는 것은 쓰는 사이트에서만 — 막이는 API의 문지기(security-session-folders SF1)이고, 여기서는 막혔다고 보일 뿐이다.
// 갈무리 보기에서는 이 화면을 그리지 않는다 (SessionsPage). 저장소 더하기 · 빼기는 다음 조각.
// '저장소'라는 말은 판이 정한다 (lib/rootWord). fromConfig = 받은 사람이 config.json에 적은 자리 — 빈 화면의 글 · 찾지 못한 폴더 · 설정에서 사라진 이름의 수가 더 보인다

// 바꾼다: 되면 할 말을 남기고 참. 안 되면 까닭을 남기고 거짓
export type Run = <K extends DeskAction>(action: K, body: DeskBodies[K], said: string) => Promise<boolean>

type Said = { text: string; undo: string | null; bad?: true }

export function ManageTab({
  roots,
  folders,
  now,
  persona,
  personas,
  known,
  change,
  onReload,
  fromConfig = false,
}: {
  roots: SessionRoot[] | null
  folders: DeskState
  now: number
  persona: PersonaLite
  personas: readonly PersonaLite[]
  known: ReadonlySet<string>
  change: Change
  onReload: () => void
  fromConfig?: boolean
}) {
  if (folders.status === 'down')
    return (
      <Note
        tone="warn"
        action={
          <button type="button" onClick={onReload}>
            다시 읽기
          </button>
        }
      >
        폴더를 읽지 못해 지금은 고칠 수 없다 — {folders.why}. 목록 탭에는 모든 세션이 보인다.
      </Note>
    )
  if (folders.status === 'loading' || !roots) return <p className="muted">읽는 중…</p>
  return <Board roots={roots} desk={folders.desk} stale={folders.stale} now={now} persona={persona} personas={personas} known={known} change={change} fromConfig={fromConfig} />
}

function Board({ roots, desk, stale, now, persona, personas, known, change, fromConfig }: { roots: SessionRoot[]; desk: SessionDesk; stale: boolean; now: number; persona: PersonaLite; personas: readonly PersonaLite[]; known: ReadonlySet<string>; change: Change; fromConfig: boolean }) {
  const locked = SITE.id !== 'author'
  const word = useRootWord()
  const missing = useMemo(() => new Set(roots.filter((r) => r.missing).map((r) => r.root)), [roots])
  const rows = useMemo(() => placeAll(roots, desk, known), [roots, desk, known])
  const lost = useMemo(() => lostMarks(allSessions(roots), desk).length, [roots, desk])
  const [said, setSaid] = useState<Said | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<SessionFolder | null>(null)
  const { sending, lock, settle, onClickCapture } = useSteady()
  const box = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  // 누른 단추가 사라진 뒤의 초점
  const focusSoon = (find: () => HTMLElement | null | undefined) => requestAnimationFrame(() => find()?.focus())

  const run: Run = async (action, body, text) => {
    try {
      const answer = await change(action, body)
      // 바뀐 것이 없으면(undo 없음) 앞의 말과 되돌리기를 그대로 둔다
      if (answer.undo) setSaid({ text, undo: answer.undo })
      return true
    } catch (e) {
      setSaid({ text: `바꾸지 못했다 — ${e instanceof Error ? e.message : String(e)}`, undo: null, bad: true })
      return false
    }
  }
  const undo = (token: string) =>
    lock(async () => {
      try {
        await change('undo', { undo: token })
        setSaid({ text: '되돌렸다.', undo: null })
      } catch (e) {
        setSaid({ text: e instanceof Error ? e.message : String(e), undo: null, bad: true })
      }
      focusSoon(() => status.current)
    })
  const add = (body: DeskBodies['folder-add'], done: () => void) =>
    lock(async () => {
      if (await run('folder-add', body, `'${body.name}' 폴더를 만들었다.`)) done()
    })

  // 지우기는 빈 폴더도 늘 창을 거친다 — 지운 주소 id는 다시 쓸 수 없다. 창은 답이 온 뒤에 닫는다
  const askRemove = (f: SessionFolder | null) => {
    setDeleting(f)
    settle()
  }
  const remove = (f: SessionFolder, to: string | null, seen: { repos: number; moved: number }) =>
    lock(async () => {
      await run('folder-remove', { id: f.id, to, ...seen }, `'${f.name}' 폴더를 지웠다. 세션 기록은 그대로다.`)
      setDeleting(null)
      focusSoon(() => heading.current)
    })
  const closeRename = (id: string) => {
    setRenaming(null)
    focusSoon(() => box.current?.querySelector<HTMLElement>(`[data-rename="${id}"]`))
  }

  return (
    <div className="manage" ref={box} onClickCapture={onClickCapture}>
      {locked && <Note tone="warn">개발 사이트에서는 보기만 된다. 고치기는 쓰는 사이트에서 한다.</Note>}
      <div className={`manage__said${said?.bad ? ' is-bad' : ''}`}>
        <p role="status" aria-atomic="true" tabIndex={-1} ref={status}>
          {said?.text ?? `바꾸면 바로 저장된다. 여기서 무엇을 해도 이 ${fromConfig ? '컴퓨터' : '맥'}의 파일과 세션 기록은 그대로다.`}
        </p>
        {said?.undo && (
          <button type="button" aria-disabled={sending} onClick={() => said.undo && void undo(said.undo)}>
            되돌리기
          </button>
        )}
        {stale && <span className="muted">폴더를 다시 읽지 못했다. 앞서 읽은 것을 보인다.</span>}
      </div>

      <section aria-labelledby="manage-folders">
        <h3 id="manage-folders" tabIndex={-1} ref={heading}>
          폴더 <span className="muted">{desk.folders.length}</span>
        </h3>
        {fromConfig && desk.folders.length === 0 ? (
          <p className="manage__hint" data-empty="folders">
            폴더가 아직 없습니다. 폴더를 만들어 페르소나에 이으면 그 페르소나의 세션 기록에 그 폴더만 보입니다.
          </p>
        ) : (
          <p className="manage__hint">폴더는 세션을 묶어 보는 그릇이다. 페르소나에 이으면 그 페르소나의 세션 목록에 뜬다.</p>
        )}
        {desk.folders.length > 0 && (
          <div className="manage__scroll">
            <table className="manage__table">
              <thead>
                <tr>
                  <th scope="col">이름</th>
                  <th scope="col">주소 id</th>
                  <th scope="col">페르소나</th>
                  <th scope="col">저절로 들어오는 {word}</th>
                  <th scope="col">Live</th>
                  <th scope="col">Archived</th>
                  <th scope="col">
                    <span className="sr-only">하기</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {desk.folders.map((f) => {
                  const own = rows.filter((r) => r.folder === f.id)
                  return (
                    <tr key={f.id} data-folder={f.id}>
                      <th scope="row">
                        {renaming === f.id ? (
                          <RenameForm
                            desk={desk}
                            folder={f}
                            onSave={async (name) => (await run('folder-rename', { id: f.id, name }, `'${f.name}' 폴더의 이름을 '${name}'로 바꿨다. 주소는 그대로다.`)) && closeRename(f.id)}
                            onCancel={() => closeRename(f.id)}
                          />
                        ) : (
                          <span className="manage__name">{f.name}</span>
                        )}
                      </th>
                      <td>
                        <code>{f.id}</code>
                      </td>
                      <td>
                        <PersonaSelect personas={personas} label={`${f.name} 폴더의 페르소나`} value={f.persona} disabled={locked} onChange={(to) => void run('folder-persona', { id: f.id, persona: to }, `'${f.name}' 폴더의 페르소나: ${personaLabel(personas, to)}`)} />
                      </td>
                      <td>{desk.repos.filter((r) => r.folder === f.id).map((r) => r.name).join(' · ') || <span className="muted">없음</span>}</td>
                      <td className="manage__num">{own.filter((r) => r.state === 'live').length}</td>
                      <td className="manage__num">{own.filter((r) => r.state === 'archived').length}</td>
                      <td className="manage__acts">
                        <button type="button" data-rename={f.id} disabled={locked} aria-label={`${f.name} 이름 바꾸기`} onClick={() => setRenaming(f.id)}>
                          이름 바꾸기
                        </button>
                        <button type="button" disabled={locked} aria-disabled={sending} aria-label={`${f.name} 지우기`} onClick={() => !sending && askRemove(f)}>
                          지우기
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <FolderForm desk={desk} personas={personas} persona={persona} locked={locked} sending={sending} onAdd={(body, done) => void add(body, done)} />
      </section>

      <section aria-labelledby="manage-repos">
        <h3 id="manage-repos">
          {word} <span className="muted">{desk.repos.length}</span>
        </h3>
        <p className="manage__hint">
          {fromConfig ? (
            <>
              이 컴퓨터에서 Claude Code를 연 작업 폴더다 — <code>config.json</code>의 <code>sessions</code> 칸에 적은 이름이고, <code>"all"</code>이면 폴더 경로에서 지은 이름이다. 위의 폴더와는 다른 것이다. 새 세션은 고른 폴더로 저절로 들어간다.
            </>
          ) : (
            '이 맥에서 Claude Code를 연 실제 폴더다. 새 세션은 고른 폴더로 저절로 들어간다.'
          )}
        </p>
        {desk.repos.length === 0 ? (
          <p className="muted manage__none" data-empty="roots">
            읽은 {word}가 없습니다.
          </p>
        ) : (
          <div className="manage__scroll">
            <table className="manage__table manage__table--repos">
              <thead>
                <tr>
                  <th scope="col">{word}</th>
                  <th scope="col">새 세션이 들어갈 폴더</th>
                  <th scope="col">세션</th>
                </tr>
              </thead>
              <tbody>
                {desk.repos.map((r) => (
                  <tr key={r.name} data-repo={r.name}>
                    <th scope="row">
                      <code>{r.name}</code> {r.folder === null && <span className="sessions__badge sessions__badge--warn">{NO_FOLDER}</span>}
                      {missing.has(r.name) && <span className="sessions__badge sessions__badge--warn">폴더를 찾지 못함</span>}
                    </th>
                    <td>
                      <FolderSelect folders={desk.folders} label={`${r.name} ${word}의 폴더`} none={NO_FOLDER} value={r.folder} disabled={locked || desk.folders.length === 0} onChange={(to) => void run('repo-folder', { root: r.name, folder: to }, `${r.name} ${word}의 폴더를 바꿨다. 따로 옮긴 세션은 그대로다.`)} />
                    </td>
                    <td className="manage__num">{rows.filter((s) => s.root === r.name).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SessionTable rows={rows} desk={desk} now={now} personas={personas} locked={locked} run={run} />
      {lost > 0 && <p className="manage__hint">기록 파일이 사라진 표시 {lost}개</p>}
      {fromConfig && (desk.away ?? 0) > 0 && (
        <p className="manage__hint" data-away={desk.away}>
          설정에서 사라진 이름의 표시 {desk.away}개는 DB에 남아 있습니다. 이름을 되돌리면 다시 보입니다.
        </p>
      )}

      {deleting && <DeleteDialog folder={deleting} desk={desk} rows={rows} sending={sending} onClose={() => askRemove(null)} onDelete={(to, seen) => void remove(deleting, to, seen)} />}
    </div>
  )
}
