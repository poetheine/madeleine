import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import {
  createLabel,
  getLabelSides,
  getLabelUsage,
  LABEL_COLOR_NAMES,
  LABEL_COLORS,
  LABEL_DESC_MAX,
  LABEL_NAME_MAX,
  LabelChip,
  moveId,
  nameProblem,
  nextColor,
  orderLabels,
  patchLabel,
  restoreLabel,
  trashLabel,
  type Label,
  type LabelColor,
  type LabelScope,
  type LabelUsage,
} from '@/entities/label'
import './label-settings.css'

// 설정 › 레이블 칸 (docs/plan/plan-labels.md 7절, 이슈 #89). 시안 plan/labels/ui/LabelSettings.tsx를 본 자리에 다시 씀
// 줄: ↑↓ 차례 · 칩 · 설명 · 붙은 수 · 고치기 · 휴지통으로. 만들기 · 고치기는 같은 자리 폼 (한 번에 하나, Enter 저장 · Esc 취소)
// 쓰는 곳이 다른 두 묶음이다 (docs/plan/plan-bookshelf.md 15절, 이슈 #211): 키워드 · 링크 / 책. 이름이 같아도 서로 다른 레이블이고, 폼과 알림도 묶음마다 제 것이다
// 차례 · 휴지통은 누르는 즉시 (휴지통은 묻지 않고 알림 줄에 "되돌리기"). 진짜 지우기는 없다

type Draft = { id: number | null; name: string; color: LabelColor; description: string }
type Notice = { text: string; undo?: Label } | null

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

type Used = LabelUsage[string]
type Side = {
  scope: LabelScope
  id: string // 주소의 #고리
  title: string
  name: string // 단추와 폼이 부르는 이름
  note: string
  used: (u: Used) => string
  seen: string // 고친 것이 보이는 자리
}
const SIDES: readonly Side[] = [
  {
    scope: 'words',
    id: 'word-labels',
    title: '키워드 · 링크',
    name: '레이블',
    note: '키워드와 링크에 여러 개 붙여 분류하고, 그 화면 위에서 거른다. 페르소나와 상관없이 하나의 목록이다 — 어느 페르소나에서 보일지는 키워드의 "보이는 페르소나"가 정한다.',
    used: (u) => `키워드 ${u.keywords} · 링크 ${u.links}`,
    seen: '붙은 키워드와 링크',
  },
  {
    scope: 'books',
    id: 'book-labels',
    title: '책',
    name: '책 레이블',
    note: '책에 붙이면 책장에서 레이블마다 선반 하나가 선다. 위의 레이블과 이름이 같아도 서로 다른 것이라, 한쪽을 고쳐도 다른 쪽은 그대로다. 책을 고치면서 바로 만들 수도 있다.',
    used: (u) => `책 ${u.library ?? 0}`,
    seen: '책장',
  },
]
const NONE: Used = { keywords: 0, links: 0 }

export function LabelSettings({ onCount }: { onCount?: (n: number) => void }) {
  const base = useId().replace(/:/g, '')
  const { hash } = useLocation()
  const root = useRef<HTMLElement>(null)
  const [sides, setSides] = useState<Record<LabelScope, Label[]> | null>(null)
  const [usage, setUsage] = useState<LabelUsage>({})
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [l, u] = await Promise.all([getLabelSides(), getLabelUsage().catch(() => ({}) as LabelUsage)])
      setSides(l)
      setUsage(u)
      setLoadError(null)
    } catch (e) {
      setLoadError(errText(e))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    if (sides) onCount?.(new Set([...sides.words, ...sides.books].map((l) => l.id)).size)
  }, [sides, onCount])

  // 다른 화면의 고리(책장 → #book-labels)로 왔으면 목록이 선 뒤 그 묶음으로
  const ready = !!sides
  useEffect(() => {
    if (ready && SIDES.some(({ id }) => hash === `#${id}`)) root.current?.querySelector(hash)?.scrollIntoView()
  }, [ready, hash])

  return (
    <section ref={root} className="ls-sec" id="labels" aria-labelledby={`${base}-h`}>
      <h3 id={`${base}-h`}>레이블</h3>
      {loadError && !sides && <p className="error">읽지 못함: {loadError}</p>}
      {!sides && !loadError && <p className="muted">읽는 중…</p>}
      {SIDES.map((side) => (
        <LabelGroup key={side.scope} side={side} labels={sides?.[side.scope] ?? null} usage={usage} load={load} onOrder={(l) => setSides((now) => now && { ...now, [side.scope]: l })} />
      ))}
    </section>
  )
}

type GroupProps = { side: Side; labels: Label[] | null; usage: LabelUsage; load: () => Promise<void>; onOrder: (labels: Label[]) => void }

function LabelGroup({ side, labels, usage, load, onOrder }: GroupProps) {
  const base = useId().replace(/:/g, '')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const [busy, setBusy] = useState(false)

  const list = labels ?? []
  const problem = draft ? nameProblem(draft.name, draft.id, list) : null

  const startNew = () => {
    setSaveError(null)
    setDraft({ id: null, name: '', color: nextColor(list.map((l) => l.color)), description: '' })
  }
  const startEdit = (l: Label) => {
    setSaveError(null)
    setDraft({ id: l.id, name: l.name, color: l.color, description: l.description })
  }
  const cancel = () => {
    const id = draft?.id ?? null
    setDraft(null)
    setSaveError(null)
    requestAnimationFrame(() => document.getElementById(id === null ? `${base}-new` : `${base}-edit-${id}`)?.focus())
  }

  const save = async () => {
    if (!draft || problem || busy) return
    setBusy(true)
    setSaveError(null)
    try {
      const name = draft.name.trim()
      const description = draft.description.trim()
      if (draft.id === null) {
        await createLabel({ name, color: draft.color, description, scope: side.scope })
        setNotice({ text: `「${name}」를 만들었다` })
      } else {
        const was = list.find((l) => l.id === draft.id)
        const patch = {
          ...(was?.name !== name && { name }),
          ...(was?.color !== draft.color && { color: draft.color }),
          ...(was?.description !== description && { description }),
        }
        if (Object.keys(patch).length) await patchLabel(draft.id, patch)
        setNotice({ text: `「${name}」를 고쳤다 — ${side.seen}에 바로 보인다` })
      }
      const id = draft.id
      setDraft(null)
      await load()
      requestAnimationFrame(() => document.getElementById(id === null ? `${base}-new` : `${base}-edit-${id}`)?.focus())
    } catch (e) {
      setSaveError(errText(e)) // 서버 409 (같은 이름 · 휴지통 줄과 겹침)도 칸 아래 같은 자리에
    } finally {
      setBusy(false)
    }
  }

  const move = async (i: number, d: -1 | 1) => {
    const ids = moveId(
      list.map((l) => l.id),
      i,
      d,
    )
    if (!ids || busy) return
    const moved = list[i]
    setBusy(true)
    try {
      onOrder(await orderLabels(ids))
      setNotice({ text: `「${moved.name}」 ${i + d + 1}번째로` })
      // 초점은 옮긴 줄의 같은 단추에 (끝에 닿아 꺼졌으면 반대 단추)
      requestAnimationFrame(() => {
        const at = i + d
        const dir = (d === -1 && at === 0) || (d === 1 && at === ids.length - 1) ? -d : d
        document.getElementById(`${base}-${dir === -1 ? 'up' : 'down'}-${moved.id}`)?.focus()
      })
    } catch (e) {
      setNotice({ text: `차례를 바꾸지 못함: ${errText(e)}` })
    } finally {
      setBusy(false)
    }
  }

  const trash = async (l: Label) => {
    if (busy) return
    setBusy(true)
    try {
      await trashLabel(l.id)
      setNotice({ text: `「${l.name}」를 휴지통으로 — 붙은 ${side.used(usage[l.id] ?? NONE)}에서 안 보인다. 되살리면 붙은 채로 돌아온다`, undo: l })
      await load()
      requestAnimationFrame(() => document.getElementById(`${base}-undo`)?.focus())
    } catch (e) {
      setNotice({ text: `휴지통으로 보내지 못함: ${errText(e)}` })
    } finally {
      setBusy(false)
    }
  }

  const undo = async (l: Label) => {
    if (busy) return
    setBusy(true)
    try {
      await restoreLabel(l.id)
      setNotice({ text: `「${l.name}」를 되살렸다` })
      await load()
    } catch (e) {
      setNotice({ text: `되살리지 못함: ${errText(e)}` })
    } finally {
      setBusy(false)
    }
  }

  const editor = draft && (
    <Editor
      name={side.name}
      draft={draft}
      setDraft={(d) => {
        setDraft(d)
        setSaveError(null) // 고치면 서버 글은 지운다 (다시 저장할 때 다시 본다)
      }}
      problem={problem} serverError={saveError} busy={busy} onSave={() => void save()} onCancel={cancel} />
  )

  return (
    <section className="ls-group" id={side.id} aria-labelledby={`${base}-h`}>
      <div className="ls-sec__head">
        <h4 id={`${base}-h`}>{side.title}</h4>
        <button type="button" id={`${base}-new`} className="ls-btn ls-btn--main" disabled={!!draft || !labels} onClick={startNew}>
          + 새 {side.name}
        </button>
      </div>
      <p className="ls-sec__note">{side.note}</p>
      <p className="ls-status" role="status">
        {notice?.text}
        {notice?.undo && (
          <>
            {' '}
            <button type="button" id={`${base}-undo`} className="ls-btn ls-btn--quiet" disabled={busy} onClick={() => void undo(notice.undo!)}>
              되돌리기
            </button>
          </>
        )}
      </p>
      {draft && draft.id === null && editor}
      {labels && list.length > 0 && (
        <ol className="ls-list" aria-label={`${side.title}의 레이블 목록`}>
          {list.map((l, i) => {
            if (draft && draft.id === l.id)
              return (
                <li key={l.id} className="ls-row ls-row--edit">
                  {editor}
                </li>
              )
            return (
              <li key={l.id} className="ls-row" data-label={l.id}>
                <span className="ls-row__order">
                  <button type="button" id={`${base}-up-${l.id}`} className="ls-btn ls-btn--icon" aria-label={`「${l.name}」 위로`} disabled={i === 0 || busy} onClick={() => void move(i, -1)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    id={`${base}-down-${l.id}`}
                    className="ls-btn ls-btn--icon"
                    aria-label={`「${l.name}」 아래로`}
                    disabled={i === list.length - 1 || busy}
                    onClick={() => void move(i, 1)}
                  >
                    ↓
                  </button>
                </span>
                <span className="ls-row__chip">
                  <LabelChip label={l} />
                </span>
                <span className="ls-row__desc" title={l.description || undefined}>
                  {l.description || <span className="muted">(설명 없음)</span>}
                </span>
                <span className="ls-row__use">{side.used(usage[l.id] ?? NONE)}</span>
                <span className="ls-row__act">
                  <button type="button" id={`${base}-edit-${l.id}`} className="ls-btn" disabled={!!draft} onClick={() => startEdit(l)} aria-label={`「${l.name}」 고치기`}>
                    고치기
                  </button>
                  <button type="button" className="ls-btn ls-btn--quiet" disabled={busy} onClick={() => void trash(l)} aria-label={`「${l.name}」 휴지통으로`}>
                    휴지통으로
                  </button>
                </span>
              </li>
            )
          })}
        </ol>
      )}
      {labels && list.length === 0 && !draft && <p className="muted ls-empty">{side.name}이 없다. "+ 새 {side.name}"로 만든다.</p>}
    </section>
  )
}

function Editor({
  name,
  draft,
  setDraft,
  problem,
  serverError,
  busy,
  onSave,
  onCancel,
}: {
  name: string
  draft: Draft
  setDraft: (d: Draft) => void
  problem: string | null
  serverError: string | null
  busy: boolean
  onSave: () => void
  onCancel: () => void
}) {
  const base = useId().replace(/:/g, '')
  const touched = draft.name.length > 0
  const shown = (touched && problem) || serverError
  return (
    <form
      className="ls-edit"
      aria-label={draft.id === null ? `새 ${name}` : `${name} 고치기`}
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onCancel()
        }
      }}
    >
      <div className="ls-edit__preview" aria-hidden="true">
        <LabelChip label={{ name: draft.name.trim() || '미리 보기', color: draft.color, description: '' }} />
      </div>
      <label className="ls-field">
        <span>이름</span>
        <input
          autoFocus
          value={draft.name}
          maxLength={LABEL_NAME_MAX + 10}
          aria-invalid={!!shown}
          aria-describedby={`${base}-err`}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder={`${LABEL_NAME_MAX}자까지 · 빈칸 됨`}
        />
      </label>
      <fieldset className="ls-field ls-colors">
        <legend>
          색 <span className="muted">— {LABEL_COLOR_NAMES[draft.color]}</span>
        </legend>
        {LABEL_COLORS.map((c) => (
          <label key={c} className="ls-swatch" data-color={c} title={LABEL_COLOR_NAMES[c]}>
            <input type="radio" name={`${base}-color`} value={c} checked={draft.color === c} onChange={() => setDraft({ ...draft, color: c })} aria-label={LABEL_COLOR_NAMES[c]} />
            <span aria-hidden="true" />
          </label>
        ))}
      </fieldset>
      <label className="ls-field ls-field--wide">
        <span>설명</span>
        <input value={draft.description} maxLength={LABEL_DESC_MAX} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder={`칩에 손을 올리면 보인다 (${LABEL_DESC_MAX}자까지)`} />
      </label>
      <p id={`${base}-err`} className="ls-err" role={shown ? 'alert' : undefined}>
        {shown ? `! ${shown}` : ''}
      </p>
      <div className="ls-edit__act">
        <button type="submit" className="ls-btn ls-btn--main" disabled={!!problem || busy}>
          {busy ? '저장하는 중…' : draft.id === null ? '만들기' : '저장'}
        </button>
        <button type="button" className="ls-btn" onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  )
}
