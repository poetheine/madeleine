import { useEffect, useRef, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router'
import { MY_PERSONA_COLORS, type MyPersonaColor } from '@schemas/my-persona-schema'
import { situationBadge } from '@schemas/situation-schema'
import { Icon } from '@madeleine/icons'
import { useTerms } from '@madeleine/foundry/lib'
import { isShellOnly, personaName, usePersonaNavigate, type PersonaChoice, type PersonaDef } from '@madeleine/foundry/persona'
import { Button } from '@madeleine/foundry/ui'
import { COLOR_NAMES, COLOR_VALUES, colorOf, type MyPersona } from '@/entities/my-persona'
import { badgeProblem, nameProblem } from '@/entities/situation'
import { useLeft } from '../model/left'
import { PersonaBadge } from './PersonaRows'

// 오른쪽 상세. 앱에 든 페르소나는 읽기만, 만든 것은 이름 · 배지 · 색을 고치고 꺼 둔 뒤에 지운다 (docs/plan/plan-persona-create.md 5절)

// 고치던 것. 손대지 않은 칸은 없다 — 다른 곳에서 고친 값이 그대로 보이고, 앞 값을 되쓰지 않게
export type Edit = { label?: string; badge?: string; color?: MyPersonaColor }
const badgeIn = (of: MyPersona) => (of.badge === situationBadge({ label: of.label }) ? '' : of.badge) // 이름의 첫 글자면 적지 않은 것으로 보인다
export const isEdited = (of: MyPersona, e: Edit | undefined) => !!e && ((e.label !== undefined && e.label !== of.label) || (e.badge !== undefined && e.badge !== badgeIn(of)) || (e.color !== undefined && e.color !== colorOf(of)))
// 보낸 뒤에 더 고친 칸만 남긴다 — 답을 기다리는 동안 친 글이 사라지지 않게
export const withoutSent = (now: Edit = {}, sent: Edit = {}): Edit => ({
  ...(now.label !== sent.label && { label: now.label }),
  ...(now.badge !== sent.badge && { badge: now.badge }),
  ...(now.color !== sent.color && { color: now.color }),
})

const statusOf = (p: PersonaDef) => (p.contentReady ? '데이터 있음' : p.pages ? '일부 화면에 데이터' : '껍데기만')

type Props = {
  row: PersonaChoice
  saved: boolean // 저장된 켬
  mine?: MyPersona
  edit?: Edit
  now: boolean // 지금 있는 페르소나
  at: number // 목록의 몇째 (0부터)
  count: number
  onMove: (to: number) => void
  busy: boolean
  withFolders: boolean
  goes: readonly string[]
  keeps: readonly string[]
  heading: Ref<HTMLHeadingElement>
  asking: boolean // 지우기 전 글을 편 때
  onAsk: (on: boolean) => void
  onEdit: (e: Edit) => void
  onSave: (body: { label: string; badge?: string | null; color?: MyPersonaColor }) => void
  onDelete: () => void
}

export function PersonaDetail({ row, saved, mine, edit, now, at, count, onMove, busy, withFolders, goes, keeps, heading, asking, onAsk, onEdit, onSave, onDelete }: Props) {
  const terms = useTerms()
  const switchTo = usePersonaNavigate()
  const p = row.persona
  const off = !row.enabled && !saved
  return (
    <section className="persona-detail" aria-labelledby="persona-detail-name">
      <h3 id="persona-detail-name" ref={heading} tabIndex={-1}>
        <PersonaBadge of={p} />
        <span>{personaName(p)}</span>
        {now && <span className="side-title__note">지금</span>}
      </h3>
      <dl className="persona-detail__facts">
        <Fact name="만든 곳">{mine ? '내가 만들었다' : '앱에 들어 있다 — 이름과 색은 고칠 수 없다'}</Fact>
        {terms && <Fact name="상태"><span className={isShellOnly(p) ? 'muted' : undefined}>{statusOf(p)}</span></Fact>}
        <Fact name="순서">
          <span className="persona-detail__order">
            <span role="status">{at + 1} / {count}</span>
            <Button label="위로" size="sm" disabled={at === 0} onClick={() => onMove(at - 1)} />
            <Button label="아래로" size="sm" disabled={at === count - 1} onClick={() => onMove(at + 1)} />
          </span>
        </Fact>
        {terms && <Fact name="메시지">{p.messages?.length ?? 0}줄</Fact>}
        {terms && <Fact name="첫 주소">{p.home}</Fact>}
        {terms && p.source && <Fact name="정의"><span className="persona-detail__source">{p.source}</span></Fact>}
      </dl>
      <p>
        <Link
          className="persona-admin__open"
          to={p.home}
          onClick={(e) => {
            // 다른 페르소나로 가는 "열기"도 같은 전환 (새 탭 · 가운데 단추는 브라우저 그대로)
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
            e.preventDefault()
            switchTo(p.home)
          }}
        >
          열기
        </Link>
      </p>
      {mine && (
        <>
          <EditForm of={mine} edit={edit} busy={busy} onEdit={onEdit} onSave={onSave} />
          {asking && off ? (
            <BeforeDelete id={mine.id} busy={busy} withFolders={withFolders} goes={goes} keeps={keeps} onStop={() => onAsk(false)} onDelete={onDelete} />
          ) : off ? (
            <p>
              <Button label="지우기…" size="sm" kind="danger" disabled={busy} data-delete onClick={() => onAsk(true)} />
            </p>
          ) : (
            <p className="muted">지우려면 먼저 끄고 저장한다.</p>
          )}
        </>
      )}
    </section>
  )
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </>
)

function EditForm({ of, edit = {}, busy, onEdit, onSave }: { of: MyPersona; edit?: Edit; busy: boolean; onEdit: Props['onEdit']; onSave: Props['onSave'] }) {
  const was = badgeIn(of)
  const [label, badge, color] = [edit.label ?? of.label, edit.badge ?? was, edit.color ?? colorOf(of)]
  const [name, mark] = [label.trim(), badge.trim()]
  const [nameWhy, markWhy] = [nameProblem(name), badgeProblem(mark)]
  const why = nameWhy || markWhy
  const change = isEdited(of, edit)
  return (
    <form
      className="persona-detail__edit"
      aria-label="이름 · 배지 · 색 고치기"
      onSubmit={(e) => {
        e.preventDefault()
        if (!why && !busy && change) onSave({ label: name, ...(mark !== was && { badge: mark || null }), ...(color !== colorOf(of) && { color }) })
      }}
    >
      <div className="persona-detail__field">
        <label className="sit-field">
          <span>이름</span>
          <input type="text" autoComplete="off" value={label} {...wrong(nameWhy, 'persona-name-why')} onChange={(e) => onEdit({ ...edit, label: e.target.value })} />
        </label>
        <Why id="persona-name-why">{nameWhy}</Why>
      </div>
      <div className="persona-detail__field persona-detail__mark">
        <label className="sit-field">
          <span>배지 (두 글자까지)</span>
          <input type="text" autoComplete="off" value={badge} placeholder={name ? situationBadge({ label: name }) : ''} {...wrong(markWhy, 'persona-badge-why')} onChange={(e) => onEdit({ ...edit, badge: e.target.value })} />
        </label>
        <Why id="persona-badge-why">{markWhy}</Why>
      </div>
      <fieldset className="persona-colors">
        <legend>색</legend>
        {MY_PERSONA_COLORS.map((c) => (
          <label key={c}>
            <input type="radio" name="persona-color" value={c} checked={c === color} onChange={() => onEdit({ ...edit, color: c })} />
            <span className="persona-colors__dot" style={{ background: COLOR_VALUES[c] }} aria-hidden />
            {COLOR_NAMES[c]}
          </label>
        ))}
      </fieldset>
      <div className="persona-detail__acts">
        {change && <Button label="그만두기" size="sm" onClick={() => onEdit({})} />}
        <Button label="바꾸기" kind="primary" size="sm" submit disabled={!!why || busy || !change} describedBy={nameWhy ? 'persona-name-why' : markWhy ? 'persona-badge-why' : undefined} />
      </div>
    </form>
  )
}

const wrong = (why: string, id: string) => (why ? { 'aria-invalid': true, 'aria-describedby': id } : {})
const Why = ({ id, children }: { id: string; children: string }) =>
  children && (
    <p className="error sit-why" id={id}>
      <Icon name="info-circle" />
      {children}
    </p>
  )

const onEsc = (stop: () => void) => (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
  e.stopPropagation()
  stop()
}

// 지우기 전에: 사라지는 것 · 남는 것 (docs/security/security-persona-create.md PC23)
function BeforeDelete({ id, busy, withFolders, goes, keeps, onStop, onDelete }: { id: string; busy: boolean; withFolders: boolean; goes: readonly string[]; keeps: readonly string[]; onStop: () => void; onDelete: () => void }) {
  const { memos, folders, keywords, links } = useLeft(id, withFolders)
  const stay = useRef<HTMLElement>(null)
  useEffect(() => stay.current?.focus(), [])
  const n = (count: number | null) => (count === null ? '' : ` ${count}개`)
  return (
    <div className="sit-ask persona-detail__ask" role="group" aria-label="지우기 전에" onKeyDown={onEsc(onStop)}>
      <dl>
        <dt>화면에서 사라지는 것</dt>
        <dd>{['이 페르소나와 그 홈', ...goes].join(' · ')}</dd>
        <dt>남는 것</dt>
        <dd>
          <ul>
            <li>이름과 홈의 카드</li>
            {keeps.map((k) => (
              <li key={k}>{k}</li>
            ))}
            <li>메모{n(memos)}</li>
            {withFolders && folders !== 'none' && <li>이은 세션 폴더{n(folders)}</li>}
            <li>이 페르소나에만 보이는 키워드{n(keywords)} · 링크{n(links)}</li>
          </ul>
        </dd>
      </dl>
      <p>되돌리면 모두 다시 이어진다. 되돌린 것은 꺼진 채로 온다.</p>
      <div className="persona-detail__acts">
        <Button label="그만두기" size="sm" ref={stay} onClick={onStop} />
        <Button label="지우기" kind="danger" size="sm" disabled={busy} onClick={onDelete} />
      </div>
    </div>
  )
}
