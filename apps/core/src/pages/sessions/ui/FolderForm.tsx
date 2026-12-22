import { FOLDER_NAME_MAX, folderNameProblem, isTypedFolderId, tidyFolderName, type DeskBodies, type SessionDesk, type SessionFolder } from '@madeleine/db/session-desk'
import { useId, useState } from 'react'
import { useRootWord } from '../lib/rootWord'
import { folderPath } from '../model/address'
import { PersonaSelect, type PersonaLite } from './parts'

// 폴더 만들기: 늘 열린 폼. 이름 · 주소 id · 페르소나를 나란히, 그 폴더로 생길 주소를 적는 동안 보인다.
// 꼴이 틀리거나 이미 쓴 id · 이름이면 누르기 전에 까닭을 보인다 (빈 이름만 누른 뒤에). 마지막 판정은 서버.
// 저장소를 함께 고르면 한 번에 이어진다 — 되돌리기도 하나
export function FolderForm({ desk, personas, persona, locked, sending, onAdd }: { desk: SessionDesk; personas: readonly PersonaLite[]; persona: PersonaLite; locked: boolean; sending: boolean; onAdd: (body: DeskBodies['folder-add'], done: () => void) => void }) {
  const [name, setName] = useState('')
  const [id, setId] = useState('')
  const [to, setTo] = useState<string | null>(persona.id)
  const [repos, setRepos] = useState<readonly string[]>([])
  const [tried, setTried] = useState(false)
  const uid = useId()
  const word = useRootWord()

  const badName = name === '' && !tried ? null : folderNameProblem(desk, name)
  const badId =
    id === '' ? null
    : !isTypedFolderId(id) ? 'id는 영어 소문자로 시작하는 소문자 · 숫자 · 붙임표 24자까지 (manage · settings · new · archived는 안 됨)'
    : desk.gone.includes(id) ? '전에 쓴 적 있는 id다. 옛 주소가 다른 폴더를 열지 않게 다시 쓰지 않는다'
    : desk.folders.some((f) => f.id === id) ? '이미 있는 id다'
    : null
  const base = (personas.find((p) => p.id === to) ?? persona).base
  const folderName = (key: string | null) => desk.folders.find((f) => f.id === key)?.name

  return (
    <form
      className="manage__new"
      aria-label="폴더 만들기"
      onSubmit={(e) => {
        e.preventDefault()
        if (sending) return
        setTried(true)
        if (badId || folderNameProblem(desk, name)) return
        onAdd({ name: tidyFolderName(name), persona: to, ...(id && { id }), ...(repos.length && { repos: [...repos] }) }, () => {
          setName('')
          setId('')
          setRepos([])
          setTried(false)
        })
      }}
    >
      <div className="manage__form">
        <label>
          새 폴더 <input value={name} disabled={locked} placeholder="예: 표지 작업" aria-invalid={badName !== null} aria-describedby={`${uid}-name`} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          주소 id <input className="manage__id" value={id} disabled={locked} placeholder="예: studio" autoCapitalize="none" autoComplete="off" spellCheck={false} aria-invalid={badId !== null} aria-describedby={`${uid}-id ${uid}-hint`} onChange={(e) => setId(e.target.value)} />
        </label>
        <label>
          페르소나 <PersonaSelect personas={personas} label="새 폴더의 페르소나" value={to} disabled={locked} onChange={setTo} />
        </label>
        <button type="submit" disabled={locked} aria-disabled={sending}>
          만들기
        </button>
      </div>
      <p className="manage__hint" id={`${uid}-hint`}>
        주소 <code data-address>{folderPath(base, badId ? '…' : id || '??')}</code> {id === '' && '— 비우면 두 자를 저절로 뽑는다. '}id는 만든 뒤 바꿀 수 없다.
      </p>
      <p className="manage__problem" id={`${uid}-name`} role="status">
        {badName}
      </p>
      <p className="manage__problem" id={`${uid}-id`} role="status">
        {badId}
      </p>
      <fieldset className="manage__pick" disabled={locked}>
        <legend>새 세션이 들어올 {word} (나중에 골라도 된다)</legend>
        {desk.repos.map((r) => (
          <label key={r.name}>
            <input type="checkbox" checked={repos.includes(r.name)} onChange={(e) => setRepos(e.target.checked ? [...repos, r.name] : repos.filter((x) => x !== r.name))} /> {r.name}
            {folderName(r.folder) && <span className="muted"> (지금 {folderName(r.folder)})</span>}
          </label>
        ))}
      </fieldset>
    </form>
  )
}

// 이름 바꾸기: 그 줄 안에서. Enter 저장 · Esc 취소
export function RenameForm({ desk, folder, onSave, onCancel }: { desk: SessionDesk; folder: SessionFolder; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(folder.name)
  const [problem, setProblem] = useState<string | null>(null)
  const uid = useId()
  return (
    <form
      className="manage__form"
      onKeyDown={(e) => e.key === 'Escape' && !e.nativeEvent.isComposing && onCancel()}
      onSubmit={(e) => {
        e.preventDefault()
        const why = folderNameProblem(desk, name, folder.id)
        setProblem(why)
        if (!why) onSave(tidyFolderName(name))
      }}
    >
      <input autoFocus aria-label={`${folder.name} 폴더의 새 이름 (${FOLDER_NAME_MAX}자까지)`} value={name} aria-invalid={problem !== null} aria-describedby={uid} onChange={(e) => setName(e.target.value)} />
      <button type="submit">저장</button>
      <button type="button" onClick={onCancel}>
        취소
      </button>
      <span id={uid} className="manage__problem" role="alert">
        {problem}
      </span>
    </form>
  )
}
