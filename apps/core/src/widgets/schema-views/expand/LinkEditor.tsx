import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  attachLink,
  cascaded,
  cascadeOf,
  changeLinkRole,
  detachLink,
  HAND_ROLES,
  hostOf,
  LABEL_MAX,
  LINK_ROLE_LABEL,
  linksOf,
  patchLink,
  planSave,
  planSize,
  planSummary,
  problemsOf,
  sharedWith,
  urlProblem,
  type HandRole,
  type Keyword,
  type KeywordLink,
  type Link,
  type LinkEdit,
  type LinkEdits,
  type LinkRole,
  type LinkTables,
  type PendingAttach,
} from '@/entities/keyword'

// 키워드 고치기의 붙은 링크 (docs/plan/plan-ceo-keyword-board.md 20-4 정한 것): 두 묶음 "손으로 넣은 링크" · "사이트 내비게이션".
// 줄마다 이름 · 주소 (손 링크는 역할도) · 떼기. 떼기 · 붙이기는 표시만 해 두고 저장 단추 하나로 키워드 칸과 함께 보낸다 — 취소하면 아무것도 바뀌지 않는다.
// 보내는 차례: 링크 이름 · 주소(PATCH portal.links) → 키워드 칸 → 역할 → 떼기 → 붙이기. 중간에 실패하면 다시 읽고 멈춘다 (다시 저장하면 남은 것만 간다).
// 모드(보기 · 고치기)는 상세가 쥐고, 여기는 따른다 (plan-keyword-link-ui.md 8절)

type Args = {
  k: Keyword
  data: LinkTables
  onRefresh: () => Promise<void> // 일부만 저장된 채 실패했을 때 다시 읽기 (고치기는 그대로)
}

const NO_DRAFTS = { links: false, nav: false }

export function useLinkEdits({ k, data, onRefresh }: Args) {
  const [edits, setEdits] = useState<LinkEdits>({})
  const [pending, setPending] = useState<PendingAttach[]>([])
  const [drafts, setDrafts] = useState(NO_DRAFTS) // 더하기 줄에 쓰다 만 것이 있나
  const nextKey = useRef(1)
  const edit =(id: number, patch: LinkEdit) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }))
  const add = (p: Omit<PendingAttach, 'key'>) => setPending((ps) => [...ps, { ...p, key: nextKey.current++ }])
  const drop = (key: number) => setPending((ps) => ps.filter((x) => x.key !== key))

  const onSave = async (saveRow: () => Promise<string>) => {
    const problems = problemsOf(data, k.id, edits)
    if (problems.length) throw new Error(problems.join(' · '))
    if (drafts.links || drafts.nav) throw new Error('더하지 않은 주소가 남아 있다 — [더하기]를 누르거나 비운 뒤 다시 저장한다')
    const plan = planSave(data, k.id, edits, pending)
    const navWith = cascaded(data, k.id, edits).size
    let done = 0
    let rowMsg = ''
    try {
      for (const p of plan.linkPatches) {
        await patchLink(p.linkId, p.patch)
        done++
      }
      rowMsg = await saveRow()
      if (rowMsg !== '바뀐 칸 없음') done++
      for (const r of plan.roleChanges) {
        await changeLinkRole(k.id, r.klId, r.role)
        done++
      }
      for (const id of plan.detaches) {
        await detachLink(k.id, id)
        done++
      }
      for (const a of plan.attaches) {
        await attachLink(k.id, { url: a.url, label: a.label, role: a.role, ...(a.under !== undefined ? { under: a.under } : {}) })
        done++
        drop(a.key)
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (!done) throw e
      await onRefresh()
      throw new Error(`${msg} — 앞의 ${done}가지는 저장됨. 고쳐서 다시 저장하면 남은 것만 보낸다`, { cause: e })
    }
    const linkMsg = planSummary(plan, navWith)
    if (!planSize(plan) && rowMsg === '바뀐 칸 없음') return '바뀐 것 없음'
    return [rowMsg === '바뀐 칸 없음' ? '저장함' : rowMsg, linkMsg].filter(Boolean).join(' · ')
  }

  return {
    edits,
    pending,
    edit,
    add,
    drop,
    onSave,
    draft: (part: keyof typeof NO_DRAFTS, on: boolean) => setDrafts((d) => (d[part] === on ? d : { ...d, [part]: on })),
    dirty: pending.length > 0 || drafts.links || drafts.nav || planSize(planSave(data, k.id, edits, [])) > 0,
    reset: () => {
      setEdits({})
      setPending([])
      setDrafts(NO_DRAFTS)
    },
  }
}

type Props = {
  ctl: ReturnType<typeof useLinkEdits>
  k: Keyword
  data: LinkTables
  keywords: Keyword[] // 살아 있는 키워드 — "다른 키워드 N개"를 셀 때
  showLinks: boolean
  showNav: boolean
}

export function LinkFields({ ctl, k, data, keywords, showLinks, showNav }: Props) {
  const { edits, pending, edit, add, drop } = ctl
  const live = useMemo(() => new Set(keywords.map((x) => x.id)), [keywords])
  const hand = HAND_ROLES.flatMap((role) => linksOf(data, k.id, role))
  const home = linksOf(data, k.id, 'home')[0]
  const nav = home ? linksOf(data, k.id, 'nav', home.kl.id) : []
  const homeEdit = home ? edits[home.kl.id] : undefined
  const homeLeaving = !!homeEdit && (!!homeEdit.detach || (homeEdit.role ?? 'home') !== 'home')
  const pendingHand = pending.filter((p) => p.role !== 'nav')
  const pendingNav = pending.filter((p) => p.role === 'nav')

  return (
    <>
      {showLinks && (
        <fieldset className="kb-edit" data-edit="links">
          <legend className="kb-sec__h">
            손으로 넣은 링크 <span className="kb-sec__n">{hand.length}</span>
          </legend>
          {hand.length + pendingHand.length > 0 ? (
            <ul className="kb-edit__list">
              {hand.map(({ kl, link }) => (
                <LinkRow
                  key={kl.id}
                  kl={kl}
                  link={link}
                  edit={edits[kl.id]}
                  withRole
                  shared={sharedWith(data, link.id, k.id, live)}
                  navWith={cascadeOf(data, kl, edits[kl.id]).length}
                  onEdit={(p) => edit(kl.id, p)}
                />
              ))}
              {pendingHand.map((p) => (
                <PendingRow key={p.key} p={p} onDrop={() => drop(p.key)} />
              ))}
            </ul>
          ) : (
            <p className="kb-sec__note">아직 없다 — 아래 줄에 주소를 넣고 더하기</p>
          )}
          <AddLine roles={HAND_ROLES} label="링크 더하기 (저장 때 붙임)" onAdd={add} onDraft={(on) => ctl.draft('links', on)} />
        </fieldset>
      )}
      {showNav && home && (
        <fieldset className="kb-edit" data-edit="nav">
          <legend className="kb-sec__h">
            사이트 내비게이션 — {hostOf(home.link.url)} <span className="kb-sec__n">{nav.length}</span>
          </legend>
          {homeLeaving && nav.length > 0 && (
            <p className="kb-edit__note kb-edit__note--warn">
              대표 홈페이지를 {homeEdit?.detach ? '떼면' : '다른 역할로 바꾸면'} 이 내비게이션 {nav.length}개도 함께 뗀다
            </p>
          )}
          {nav.length + pendingNav.length > 0 ? (
            <ul className="kb-edit__list">
              {nav.map(({ kl, link }) => (
                <LinkRow
                  key={kl.id}
                  kl={kl}
                  link={link}
                  edit={edits[kl.id]}
                  withRole={false}
                  forced={homeLeaving}
                  shared={sharedWith(data, link.id, k.id, live)}
                  navWith={0}
                  onEdit={(p) => edit(kl.id, p)}
                />
              ))}
              {pendingNav.map((p) => (
                <PendingRow key={p.key} p={p} onDrop={() => drop(p.key)} lost={homeLeaving} />
              ))}
            </ul>
          ) : (
            <p className="kb-sec__note">아직 없다</p>
          )}
          {!homeLeaving && <AddLine roles={['nav']} under={home.kl.id} label="내비게이션 더하기 (저장 때 붙임)" onAdd={add} onDraft={(on) => ctl.draft('nav', on)} />}
        </fieldset>
      )}
    </>
  )
}

// 링크 한 줄: [역할] [이름] [주소] [떼기]. forced = 대표 홈페이지와 함께 떼질 내비게이션 (칸을 막고 떼기 단추 없음)
function LinkRow({
  kl,
  link,
  edit,
  withRole,
  forced = false,
  shared,
  navWith,
  onEdit,
}: {
  kl: KeywordLink
  link: Link
  edit: LinkEdit | undefined
  withRole: boolean
  forced?: boolean
  shared: number
  navWith: number
  onEdit: (patch: LinkEdit) => void
}) {
  const detach = !!edit?.detach || forced
  const name = link.label || hostOf(link.url)
  const role = edit?.role ?? (kl.role as HandRole)
  return (
    <li className={`kb-edit__row${detach ? ' kb-edit__row--detach' : ''}`} data-kl={kl.id}>
      <div className="kb-edit__fields">
        {withRole && (
          <select aria-label={`${name} — 역할`} value={role} disabled={detach} onChange={(e) => onEdit({ role: e.target.value as HandRole })}>
            {HAND_ROLES.map((r) => (
              <option key={r} value={r}>
                {LINK_ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        )}
        <input type="text" aria-label={`${name} — 이름`} placeholder="이름 (비면 호스트)" value={edit?.label ?? link.label} maxLength={LABEL_MAX} disabled={detach} onChange={(e) => onEdit({ label: e.target.value })} />
        <input type="url" aria-label={`${name} — 주소`} placeholder="https://…" value={edit?.url ?? link.url} disabled={detach} onChange={(e) => onEdit({ url: e.target.value })} />
        {!forced && (
          <button type="button" className="kb-btn kb-btn--quiet kb-edit__detach" aria-pressed={detach} aria-label={`${name} — ${detach ? '떼기 되돌리기' : '떼기'}`} onClick={() => onEdit({ detach: !edit?.detach })}>
            {detach ? '되돌리기' : '떼기'}
          </button>
        )}
      </div>
      {detach && (
        <p className="kb-edit__note kb-edit__note--detach">
          <strong>뗄 것</strong>
          {forced ? ' — 대표 홈페이지와 함께' : ''} · 저장하면 이 키워드에서 뗀다 (링크는 남는다)
        </p>
      )}
      {!detach && shared > 0 && <p className="kb-edit__note kb-edit__note--shared">다른 키워드 {shared}개도 이 링크를 씀 — 이름 · 주소를 고치면 거기에도 바뀐다</p>}
      {navWith > 0 && <p className="kb-edit__note kb-edit__note--warn">내비게이션 {navWith}개도 함께 뗀다</p>}
    </li>
  )
}

// 폼에서 더한 줄 (아직 붙지 않음). lost = 대표 홈페이지가 빠져 붙을 자리가 없음
function PendingRow({ p, onDrop, lost = false }: { p: PendingAttach; onDrop: () => void; lost?: boolean }) {
  return (
    <li className="kb-edit__row kb-edit__row--new" data-pending={p.key}>
      <div className="kb-edit__fields">
        <span className="kb-item__role">{LINK_ROLE_LABEL[p.role]}</span>
        <span className="kb-edit__new">
          {p.label || hostOf(p.url)} <span className="kb-host">{p.url}</span>
        </span>
        <button type="button" className="kb-btn kb-btn--quiet" onClick={onDrop}>
          빼기
        </button>
      </div>
      <p className="kb-edit__note">{lost ? '대표 홈페이지와 함께 빠져 붙지 않는다' : <><strong>붙일 것</strong> · 저장하면 붙인다</>}</p>
    </li>
  )
}

// 폼 안 붙이기 한 줄: 주소 · 이름 (손 링크는 역할도) + [더하기]. 폼 안이라 <form>을 겹치지 않고, Enter도 더하기로
function AddLine({ roles, under, label, onAdd, onDraft }: { roles: readonly LinkRole[]; under?: number; label: string; onAdd: (p: Omit<PendingAttach, 'key'>) => void; onDraft: (on: boolean) => void }) {
  const [role, setRole] = useState<LinkRole>(roles[0])
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const draft = !!(url.trim() || name.trim())
  useEffect(() => {
    onDraft(draft)
    return () => onDraft(false)
  }, [draft]) // eslint-disable-line react-hooks/exhaustive-deps -- 바뀔 때만 알린다
  const submit = () => {
    const problem = urlProblem(url)
    if (problem) return setError(problem)
    onAdd({ url: url.trim(), label: name.trim(), role, ...(under !== undefined ? { under } : {}) })
    setUrl('')
    setName('')
    setError(null)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    submit()
  }
  return (
    <div className="kb-attach kb-edit__add" role="group" aria-label={label}>
      {roles.length > 1 && (
        <select aria-label="역할" value={role} onChange={(e) => setRole(e.target.value as LinkRole)}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {LINK_ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      )}
      <input type="url" aria-label="주소" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={onKey} />
      <input type="text" aria-label="이름" placeholder="이름 (비면 호스트)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={onKey} maxLength={LABEL_MAX} />
      <button type="button" className="kb-btn" disabled={!url.trim()} onClick={submit}>
        더하기
      </button>
      {error && <p className="error kb-attach__error">{error}</p>}
    </div>
  )
}
