import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { ApiError } from '@madeleine/foundry/api'
import { usePersona } from '@madeleine/foundry/persona'
import { Button } from '@madeleine/foundry/ui'
import { SITUATION_LIMITS } from '@schemas/situation-schema'
import type { Row } from '@/entities/page-data'
import { changeItems, SituationChecks, useOpenSituations, useSituations, type Situation } from '@/entities/situation'
import { announceChange } from '../lib'

// 상황에 담기 (docs/spec/spec-situations.md 5-5절) — 키워드 · 링크 화면이 함께 쓴다:
// 여럿 고르기(usePicking · PickPanel) · 옆 칸의 "담긴 상황"(HeldIn) · 줄의 배지(heldMarksOf). 쓰는 중인 상황이 하나도 없으면 아무것도 그리지 않는다

const KINDS: Record<string, string> = { 'portal.links': 'link', 'portal.keywords': 'keyword' }
const ALL_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘A' : 'Ctrl+A'
const heldOf = (row: Row | undefined): readonly string[] => (Array.isArray(row?.situationIds) ? (row.situationIds as string[]) : [])
// but = 이 상황의 배지는 뺀다 (담긴 것만 볼 때의 지금 상황)
export const heldMarksOf = (row: Row | undefined, open: readonly Situation[], but: string | null) => open.filter((s) => s.id !== but && heldOf(row).includes(s.id))

type Place = {
  table: string
  rows: readonly Row[]
  nameOf: (id: number) => string
  load: () => Promise<unknown>
}
// 담고 빼는 요청 하나. 안 되면 까닭 한 줄을 던진다 — 줄이나 상황이 그사이 바뀐 것이면 다시 읽어 둔다
function useItems({ table, nameOf, load }: Place) {
  const { reload } = useSituations()
  const kind = KINDS[table]
  return async (situation: string, ids: readonly number[], on: boolean) => {
    const items = ids.map((id) => `${kind}:${id}`)
    try {
      const done = await changeItems(situation, on ? { add: items } : { remove: items })
      announceChange(table)
      await load()
      return (on ? done.added : done.removed).map((x) => Number(x.slice(kind.length + 1)))
    } catch (e) {
      const bad = e instanceof ApiError ? (e.body as { items?: unknown } | undefined)?.items : undefined
      const names = Array.isArray(bad) ? bad.map((x) => `「${nameOf(Number(String(x).slice(kind.length + 1)))}」`) : []
      if (e instanceof ApiError && (e.status === 404 || e.status === 409)) reload()
      if (names.length) void load()
      throw new Error(`${names.length ? `${names.slice(0, 3).join(' · ')}${names.length > 3 ? ` 외 ${names.length - 3}개` : ''}: ` : ''}${e instanceof Error ? e.message : String(e)}`)
    }
  }
}
const whyOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

type Undo = { situation: string; ids: number[]; on: boolean }
type Said = { text: string; undo?: Undo }
type Picked = { on: boolean; ids: readonly number[]; from: number | null } // from = Shift로 이어 고를 때의 시작
const OFF: Picked = { on: false, ids: [], from: null }

// ids = 지금 보이는 줄 (모든 쪽, 보이는 차례) · opened = 옆 칸이 펼쳐져 있다 (펼치면 고르기가 끝난다)
export function usePicking({ ids, opened, mocked, focusList, ...place }: Place & { ids: readonly number[]; opened: boolean; mocked: boolean; focusList: () => void }) {
  const persona = usePersona()
  const situations = useOpenSituations()
  const send = useItems(place)
  const able = situations.length > 0 && !mocked && Object.hasOwn(KINDS, place.table)
  const [picked, setPicked] = useState<Picked>(OFF)
  const [to, setTo] = useState<string | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const [busy, setBusy] = useState(false)
  const working = useRef(false)

  if (picked.on && (!able || opened)) setPicked(OFF)
  else if (picked.on) {
    // 거르기 · 찾기로 안 보이게 된 것은 고른 것에서 빠진다 — 보지 못한 것이 담기지 않게
    const seen = new Set(ids)
    if (picked.ids.some((id) => !seen.has(id))) setPicked({ ...picked, ids: picked.ids.filter((id) => seen.has(id)) })
  }
  if (opened && said) setSaid(null)

  // 담을 상황: 고른 것 → 지금 상황 → 하나뿐이면 그것. 고른 것이 그사이 치워졌으면 비운다 — 다른 상황에 잘못 담기지 않게
  const want = to ?? (persona.situation ? persona.id : situations.length === 1 ? situations[0].id : '')
  const target = situations.find((s) => s.id === want)
  const chosen = new Set(picked.ids)
  const already = target ? place.rows.filter((r) => chosen.has(r.id) && heldOf(r).includes(target.id)).map((r) => r.id) : []

  const add = (more: readonly number[], from = picked.from) => setPicked((p) => ({ ...p, from, ids: [...new Set([...p.ids, ...more])] }))
  const toggle = (id: number) => setPicked((p) => ({ ...p, from: id, ids: p.ids.includes(id) ? p.ids.filter((x) => x !== id) : [...p.ids, id] }))
  const span = (a: number, b: number) => {
    const [i, j] = [ids.indexOf(a), ids.indexOf(b)].sort((x, y) => x - y)
    if (j >= 0) add(ids.slice(Math.max(0, i), j + 1))
  }
  const begin = () => {
    setSaid(null)
    setPicked({ ...OFF, on: true })
    focusList()
  }
  const stop = () => {
    setPicked(OFF)
    focusList()
  }
  const once = async (job: () => Promise<Said>, failed?: Undo) => {
    if (working.current) return
    working.current = true
    setBusy(true)
    try {
      setSaid(await job())
    } catch (e) {
      setSaid({ text: whyOf(e), undo: failed })
    } finally {
      working.current = false
      setBusy(false)
      // 누른 단추가 꺼지거나 사라진다 — 초점을 목록으로. 그사이 다른 곳으로 갔으면 그대로
      const at = document.activeElement
      if (!at || at === document.body || at.closest('.kb-pick, .kb-pick__said')) focusList()
    }
  }
  const put = (on: boolean) => {
    if (!target) return
    const [asked, total] = [on ? [...picked.ids] : already, picked.ids.length]
    if (!asked.length || total > SITUATION_LIMITS.items) return
    setTo(target.id)
    void once(async () => {
      const done = await send(target.id, asked, on)
      setPicked((p) => ({ ...p, ids: [], from: null }))
      const rest = total - done.length
      return {
        text: `「${target.label}」${on ? '에' : '에서'} ${done.length}개를 ${on ? '담았다' : '뺐다'}${rest ? `. ${rest}개는 ${on ? '이미 담겨 있었다' : '담겨 있지 않았다'}` : ''}`,
        undo: done.length ? { situation: target.id, ids: done, on: !on } : undefined,
      }
    })
  }
  const undo = (u: Undo) =>
    void once(async () => {
      await send(u.situation, u.ids, u.on)
      return { text: `되돌렸다 — ${u.ids.length}개` }
    }, u)
  // 고르는 동안의 글쇠. 받았으면 참. 찾기 칸(inField)에서는 Enter만 — 빈칸은 글자이고 Esc는 찾는 말부터 지운다
  const onKey = (e: KeyboardEvent, inField: boolean, active: number | undefined, typed: boolean): boolean => {
    if (!picked.on) return false
    if (e.key === 'Enter' || (e.key === ' ' && !inField)) {
      if (active !== undefined && !e.repeat) toggle(active)
    } else if (e.key.toLowerCase() === 'a' && (e.metaKey || e.ctrlKey) && !inField) add(ids)
    else if (e.key === 'Escape' && !typed) stop()
    else return false
    e.preventDefault()
    return true
  }

  return {
    able,
    on: picked.on,
    has: (id: number) => chosen.has(id),
    count: picked.ids.length,
    extends: (e: KeyboardEvent, inField: boolean) => picked.on && e.shiftKey && !inField,
    span,
    click: (id: number, shift: boolean) => {
      if (shift) span(picked.from ?? id, id)
      else toggle(id)
      focusList()
    },
    begin,
    stop,
    onKey,
    situations,
    target,
    setTo,
    already: already.length,
    busy,
    put,
    said,
    undo,
  }
}
export type Picking = ReturnType<typeof usePicking>

export const PickButton = ({ picking, onBegin }: { picking: Picking; onBegin: () => void }) =>
  picking.able ? <Button label={picking.on ? '고르기 끝' : '여럿 고르기'} size="sm" data-pick onClick={picking.on ? picking.stop : onBegin} /> : null

export function PickSaid({ picking: { said, busy, undo } }: { picking: Picking }) {
  if (!said) return null
  return (
    <p className="kb-pick__said">
      {said.text} {said.undo && <Button label="되돌리기" size="sm" data-undo disabled={busy} onClick={() => undo(said.undo!)} />}
    </p>
  )
}

// 고르는 동안의 옆 칸
export function PickPanel({ picking }: { picking: Picking }) {
  const { count, situations, target, setTo, already, busy, put } = picking
  const base = useId()
  const over = count > SITUATION_LIMITS.items
  const fresh = count - already
  return (
    <section className="kb-pick" aria-label="고른 것 담기">
      <h3 className="kb-pick__n" aria-live="polite">
        {count ? `${count}개 고름` : '담을 것을 고른다'}
      </h3>
      <p className="kb-sec__note kb-pick__keys">줄을 누르거나 Space로 고른다. Shift로 이어서, {ALL_KEY}로 보이는 것 모두, Esc로 그만두기</p>
      <label className="kb-pick__to">
        담을 상황{' '}
        <select value={target?.id ?? ''} onChange={(e) => setTo(e.target.value)}>
          {!target && <option value="">고른다</option>}
          {situations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <p id={`${base}-why`} className="kb-sec__note" role="status">
        {over ? `한 번에 ${SITUATION_LIMITS.items}개까지` : already > 0 ? `${already}개는 이미 담겨 있다` : ''}
      </p>
      <div className="kb-pick__acts">
        <Button label={fresh > 0 ? `${fresh}개 담기` : '담기'} kind="primary" size="sm" data-hold disabled={busy || over || !target || fresh === 0} describedBy={`${base}-why`} onClick={() => put(true)} />
        <Button label={already ? `${already}개 빼기` : '빼기'} size="sm" data-drop disabled={busy || over || already === 0} describedBy={`${base}-why`} onClick={() => put(false)} />
      </div>
      <div role="status">
        <PickSaid picking={picking} />
      </div>
    </section>
  )
}

// 옆 칸의 "담긴 상황": 켜고 끄면 바로 담고 뺀다 — 고치기의 저장과 따로
export function HeldIn({ row, mocked, onSay, ...place }: Omit<Place, 'rows'> & { row: Row; mocked: boolean; onSay: (m: string) => void }) {
  const persona = usePersona()
  const situations = useOpenSituations()
  const send = useItems({ ...place, rows: [] })
  const [now, setNow] = useState<{ id: string; on: boolean } | null>(null) // 보내는 중
  if (mocked) return null
  const flip = async (s: Situation, on: boolean) => {
    if (now) return
    setNow({ id: s.id, on })
    try {
      await send(s.id, [row.id], on)
      onSay(`「${s.label}」${on ? '에 담았다' : '에서 뺐다'}`)
    } catch (e) {
      onSay(whyOf(e))
    } finally {
      setNow(null)
    }
  }
  return (
    <SituationChecks legend="담긴 상황" of={situations} has={(id) => (now?.id === id ? now.on : heldOf(row).includes(id))} noteOf={(id) => (id === persona.id ? '지금 여기' : '')} onFlip={(s, on) => void flip(s, on)} />
  )
}
