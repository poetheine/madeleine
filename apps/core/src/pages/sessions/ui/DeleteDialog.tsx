import { changeDesk, contentsOf, rowsOf, type SessionDesk, type SessionFolder } from '@madeleine/db/session-desk'
import { useEffect, useRef, useState } from 'react'
import { useRootWord } from '../lib/rootWord'
import type { SessionRow } from '../model/desk-view'
import { FolderSelect, NO_FOLDER } from './parts'

// 폴더 지우기는 늘 이 창을 거친다 (빈 폴더도): 지운 주소 id는 다시 쓸 수 없다. 무엇이 들었으면 어디로 가는지 먼저 보인다.
// 어디로 가는지는 서버와 같은 규칙(changeDesk)을 미리 돌려 센다.
// 서비스 화면의 확인 창과 같은 결: 브라우저의 dialog를 showModal로 (초점 가두기 · Esc, 닫으면 초점이 연 단추로)
export function DeleteDialog({ folder, desk, rows, sending, onClose, onDelete }: { folder: SessionFolder; desk: SessionDesk; rows: SessionRow[]; sending: boolean; onClose: () => void; onDelete: (to: string | null, seen: { repos: number; moved: number }) => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [to, setTo] = useState<string | null>(null)
  const word = useRootWord()
  useEffect(() => {
    const d = box.current
    if (d && !d.open) d.showModal()
  }, [])

  const seen = contentsOf(desk, folder.id)
  const repos = desk.repos.filter((r) => r.folder === folder.id).map((r) => r.name)
  const others = desk.folders.filter((f) => f.id !== folder.id)
  const target = others.some((f) => f.id === to) ? to : null // 창이 열린 사이 다른 창에서 지워졌으면
  const inside = rows.filter((r) => r.folder === folder.id)
  const after = desk.folders.some((f) => f.id === folder.id) ? changeDesk(desk, { action: 'folder-remove', body: { id: folder.id, to: target, ...seen } }, { now: '', random: () => 0 }).desk : desk
  const empty = seen.repos === 0 && seen.moved === 0
  const landed = new Map<string, number>()
  for (const r of rowsOf(inside, after)) {
    const name = after.folders.find((f) => f.id === r.folder)?.name ?? NO_FOLDER
    landed.set(name, (landed.get(name) ?? 0) + 1)
  }

  return (
    <dialog ref={box} className="manage__dialog" aria-labelledby="manage-delete" onClose={onClose}>
      <h3 id="manage-delete">'{folder.name}' 폴더를 지울까?</h3>
      <p>
        지우면 이 주소 id <code>{folder.id}</code>는 다시 쓸 수 없다.
      </p>
      <p>
        {empty ? '안에 든 것이 없다.' : `안에 세션 ${inside.length}개${repos.length > 0 ? `, 저절로 들어오는 ${word} ${repos.join(' · ')}` : ''}가 있다.`} 세션 기록은 지워지지 않는다.
      </p>
      {!empty && (
        <label>
          안의 것을 보낼 폴더 <FolderSelect folders={others} label="안의 것을 보낼 폴더" none="고르지 않음" value={target} onChange={setTo} />
        </label>
      )}
      <ul className="manage__landing" role="status">
        {[...landed].map(([name, n]) => (
          <li key={name}>
            세션 {n}개 → <strong>{name}</strong>
            {name === NO_FOLDER && ' (관리 탭에서만 보인다)'}
          </li>
        ))}
        {repos.length > 0 && (
          <li>
            {repos.join(' · ')}의 새 세션 → <strong>{others.find((f) => f.id === target)?.name ?? NO_FOLDER}</strong>
          </li>
        )}
      </ul>
      <div className="manage__acts">
        <button type="button" onClick={() => box.current?.close()}>
          그대로 두기
        </button>
        <button type="button" className="manage__danger" aria-disabled={sending} onClick={() => onDelete(target, seen)}>
          폴더 지우기
        </button>
      </div>
    </dialog>
  )
}
