import { useState } from 'react'
import { groundedCount, sheetRows, type CharacterSet, type NoteFile } from '../../../entities/character-set'
import { CharacterEditor } from './CardEditors'
import { EditButton } from './NoteEditor'
import { Sources } from './Sources'

export type EditContext = { name: string; files: NoteFile[]; write: { enabled: boolean; reason: string }; refresh: () => Promise<void> }

// 인물 시트 (셋째 보기): 칸 · 값 · 출처 · 바뀌는 장면. 맨 위에 "자료에 기댄 칸 / 지어낸 칸" 수 — 사실에 근거한 정도를 한눈에.
// 걸음 3: "고치기"로 같은 자리에 폼 (보기 ↔ 고치기), 저장하면 인물 노트의 앞머리 칸만 바뀐다
export function SheetView({ set, who, onWho, edit }: { set: CharacterSet; who: string; onWho: (id: string) => void; edit: EditContext }) {
  const c = set.characters.find((x) => x.id === who) ?? set.characters[0]
  const [editing, setEditing] = useState(false)
  const rows = sheetRows(c)
  const grounded = groundedCount(set, rows)
  const bare = rows.filter((r) => !r.sources.length).length

  return (
    <div className="cs-sheet-layout">
      <div className="cs-picker" role="group" aria-label="인물 고르기">
        {set.characters.map((x) => (
          <button key={x.id} type="button" className="cs-pick" aria-pressed={x.id === c.id} onClick={() => onWho(x.id)} disabled={editing && x.id !== c.id} title={editing && x.id !== c.id ? '고치는 중 — 닫은 뒤 다른 인물을 고른다' : undefined}>
            {x.name}
          </button>
        ))}
      </div>
      <section className="cs-sheet" aria-label={`${c.name} 인물 시트`}>
        <header className="cs-sheet__head">
          {!editing && (
            <div className="cs-sheet__tools">
              <EditButton label="인물 시트 고치기" write={edit.write} onClick={() => setEditing(true)} id="cs-sheet-edit-why" />
            </div>
          )}
          <h3>
            {c.name} {c.role && <span className="muted">· {c.role}</span>}
          </h3>
          <p className="muted">다른 이름: {c.aliases.join(' · ') || '없음'}</p>
          <p className="cs-ground" data-grounded={grounded} data-total={rows.length}>
            자료에 기댄 칸 <strong>{grounded}</strong> / {rows.length} · 지어낸 칸 {rows.length - grounded - bare}
            {bare > 0 && ` · 출처 없는 칸 ${bare}`}
          </p>
        </header>
        {editing ? (
          <CharacterEditor set={set} c={c} name={edit.name} files={edit.files} refresh={edit.refresh} onClose={() => setEditing(false)} />
        ) : (
        <table className="cs-sheet__table">
          <thead>
            <tr>
              <th scope="col">묶음</th>
              <th scope="col">칸</th>
              <th scope="col">값</th>
              <th scope="col">출처</th>
              <th scope="col">장면부터</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.label}-${i}`}>
                <td className="muted">{r.group}</td>
                <th scope="row">{r.label}</th>
                <td>{r.value || <span className="muted">비어 있음</span>}</td>
                <td>
                  <Sources set={set} ids={r.sources} />
                </td>
                <td className="muted">{r.since ?? '늘'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        )}
        <p className="muted cs-sheet__note">무엇을 아는가는 인물 칸이 아니라 사실 줄(누가 · 언제부터 · 출처)에 있다 — 무대 · 표 보기에서 장면별로 본다</p>
      </section>
      <aside className="cs-sources" aria-label="이 세트의 자료">
        <h4>자료 {set.sources.length}</h4>
        <ul>
          {set.sources.map((s) => (
            <li key={s.id}>
              <Sources set={set} ids={[s.id]} /> {s.title}
              {s.where && <span className="muted"> · {s.where}</span>}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
