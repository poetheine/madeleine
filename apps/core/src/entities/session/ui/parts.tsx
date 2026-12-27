import type { SessionFolder } from '@madeleine/db/session-desk'
import type { ReactNode } from 'react'
import { formatKst } from '@madeleine/foundry/lib'
import type { SessionRow } from '../model/desk-view'
import './parts.css'

// 목록 · 대화 머리 · 관리 탭이 함께 쓰는 조각

const MB = 1024 * 1024
const BIG_MB = 30 // 보관을 떠올릴 크기 (plan-persona-sessions 정할 것 3 — 알리기만 한다)

export function sizeText(bytes: number) {
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)}MB`
  return `${Math.max(1, Math.round(bytes / 1024))}KB`
}

// 처음 ~ 마지막: 같은 날이면 마지막은 때만
export function rangeText(first: string, last: string) {
  const a = formatKst(first)
  const b = formatKst(last)
  const day = (s: string) => s.slice(0, s.lastIndexOf(' '))
  return `${a} ~ ${day(a) === day(b) ? formatKst(last, false) : b}`
}

// 사람이 붙인 이름 → 역할 이름(API가 고른다) → id 앞 여덟 글자
export const titleOf = (s: { id: string; name: string | null }) => s.name ?? s.id.slice(0, 8)

// 상태는 색만이 아니라 늘 글로. archived = 보관 표시를 함께 보일지 (상태 칸이 따로 있으면 뺀다)
export function Badges({ s, writing, archived = true }: { s: SessionRow; writing: boolean; archived?: boolean }) {
  return (
    <>
      {writing && <span className="sessions__live">쓰는 중</span>}
      {archived && s.state === 'archived' && <span className="sessions__badge">Archived</span>}
      {s.reopened && <span className="sessions__badge sessions__badge--warn">보관 뒤 다시 씀</span>}
      {s.state === 'live' && s.size >= BIG_MB * MB && <span className="sessions__badge sessions__badge--warn">{BIG_MB}MB 넘음</span>}
    </>
  )
}

export interface PersonaLite {
  id: string
  label: string
  base: string
}

export const NO_PERSONA = '페르소나 없음'
export const UNREAD_PERSONA = '만든 페르소나 (읽지 못함)'
export const LOADING_PERSONA = '만든 페르소나 (읽는 중)'
export const NO_FOLDER = '폴더 없음'
export const personaLabel = (personas: readonly PersonaLite[], id: string | null) => personas.find((p) => p.id === id)?.label ?? NO_PERSONA

// 모르는 페르소나는 "페르소나 없음"으로 보인다
export function PersonaSelect({ personas, label, value, disabled, onChange }: { personas: readonly PersonaLite[]; label: string; value: string | null; disabled?: boolean; onChange: (id: string | null) => void }) {
  return (
    <select aria-label={label} disabled={disabled} value={personas.some((p) => p.id === value) ? (value ?? '') : ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{NO_PERSONA}</option>
      {personas.map((p) => (
        <option key={p.id} value={p.id}>
          {p.label}
        </option>
      ))}
    </select>
  )
}

// none = 값이 null일 때의 글
export function FolderSelect({ folders, label, none, value, disabled, onChange }: { folders: readonly SessionFolder[]; label: string; none: string; value: string | null; disabled?: boolean; onChange: (id: string | null) => void }) {
  return (
    <select aria-label={label} disabled={disabled} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{none}</option>
      {folders.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
    </select>
  )
}

// 한 줄 알림 + 할 일
export function Note({ tone = 'info', action, children }: { tone?: 'info' | 'warn'; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={`sessions__note sessions__note--row${tone === 'warn' ? ' sessions__note--warn' : ''}`} role="status">
      <span>{children}</span>
      {action}
    </div>
  )
}
