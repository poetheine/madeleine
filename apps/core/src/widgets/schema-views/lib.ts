import type { FieldSchema, FormData } from '@madeleine/ligand'
import { isMyPersonaId } from '@schemas/my-persona-schema'
import { PERSONA_OPTIONS, type Option, type PageCell, type PageSchema } from '@schemas/page-schema'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getRows, type Row } from '@/entities/page-data'
import { UNREAD_PERSONA } from '@/entities/session'
import { failedRead, stamp, useReachAgain, type FetchState } from '@madeleine/foundry/api'
import { loremTitle, rngFor } from '@madeleine/foundry/lib'
import { orderedPersonas, usePersonaListState, usePersonaPrefs, usePersonas, type PersonaDef } from '@madeleine/foundry/persona'

// 뷰들이 같이 쓰는 것: 칸 → ligand 칸 (옵션을 다른 표에서 채움) · 값 보이기 · 폼 값 오가기 · 목업

// nameOf = 선택지에 없는 값의 글 (페르소나를 고르는 칸)
export type ResolvedCell = FieldSchema & { options?: Option[]; nameOf?: (value: string) => string }

// options.from이 있는 칸은 그 표를 읽어 옵션 목록으로 바꾼다 (바인딩의 두 번째 꼴). state = 그 표들을 읽은 결과 (못 읽은 것이 여럿이면 처음 하나)
type CellsRead = { cells: ResolvedCell[]; state: FetchState<null> }
// again = 바뀌면 옵션의 표를 다시 읽는다 (켜 둔 홈 — 그 표의 줄이 바뀌었다). 그때 못 읽은 것이 있으면 앞의 것을 그대로 쓴다
export const useResolvedCells = (page: PageSchema, seed: number | null, again = 0): ResolvedCell[] | null => useCellsRead(page, seed, again)?.cells ?? null
export function useCellsRead(page: PageSchema, seed: number | null, again = 0): CellsRead | null {
  const [read, setRead] = useState<CellsRead | null>(null)
  const [tick, setTick] = useState(0)
  const list = usePersonas()
  const { prefs } = usePersonaPrefs()
  const listed = usePersonaListState() === 'ready'
  const reload = useCallback(() => setTick((n) => n + 1), [])
  useReachAgain(read?.state.status === 'error' && !!read.state.unreachable, reload)
  const key = JSON.stringify(page.cells)
  const was = useRef({ key, seed, again })
  useEffect(() => {
    let alive = true
    const keep = was.current.key === key && was.current.seed === seed && was.current.again !== again
    was.current = { key, seed, again }
    const asked = stamp()
    let failed: FetchState<null> | undefined
    let at: number | undefined // 하나라도 답했으면 그때. 읽을 표가 없으면 없다 — 서버에 묻지 않은 것은 답이 아니다
    setRead((r) => r && { ...r, state: { status: 'loading' } })
    Promise.all(
      page.cells.map(async (c): Promise<ResolvedCell> => {
        if (!c.options || c.options === PERSONA_OPTIONS || Array.isArray(c.options)) return c as ResolvedCell
        const from = c.options
        const rows = await getRows(from.from, { order: from.order }).then((got) => ((at = stamp()), got), (e: unknown): Row[] => {
          failed ??= failedRead(e, asked)
          return []
        }) // order 없으면 id 차례
        const only = Object.entries(from.only ?? {})
        const options = rows.filter((r) => only.every(([k, v]) => (r[k] ?? v) === v)).map((r) => ({
          value: String(r[from.value]),
          label: seed !== null ? loremTitle(rngFor(seed, from.from, r.id), 1, 1) : String(r[from.label] ?? ''),
        }))
        return { ...(c as object), options } as ResolvedCell
      }),
    ).then((out) => alive && setRead((r) => ({ cells: keep && failed && r ? r.cells : out, state: { ...(failed ?? { status: 'ready', data: null, asked }), ...(at !== undefined && { at }) } })))
    return () => {
      alive = false
    }
  }, [key, seed, tick, again]) // page.cells 내용이 바뀔 때만
  // 페르소나의 선택지는 다시 읽지 않고 그릴 때 채운다 — 갈무리 보기에서는 목록이 이미 가린 이름을 준다
  return useMemo(() => {
    if (!read?.cells.some(ofPersonas)) return read
    const more = { options: orderedPersonas(list, prefs).filter((x) => x.enabled).map(({ persona: p }) => ({ value: p.id, label: p.label })), nameOf: personaNameIn(list, listed) }
    return { ...read, cells: read.cells.map((c) => (ofPersonas(c) ? ({ ...c, ...more } as ResolvedCell) : c)) }
  }, [read, list, prefs, listed])
}
const ofPersonas = (c: { options?: unknown }) => c.options === PERSONA_OPTIONS
// 꺼 둔 페르소나는 이름으로, 지웠거나 못 읽은 만든 페르소나는 id 대신 고정 글로
const personaNameIn = (list: readonly PersonaDef[], listed: boolean) => (id: string) => list.find((p) => p.id === id)?.label ?? (isMyPersonaId(id) ? (listed ? '없는 페르소나' : UNREAD_PERSONA) : id)

// 줄 하나를 보고 고칠 때: 그 줄에 이미 적힌, 선택지에 없는 값도 이름을 달아 함께 세운다 — 저장하면 그대로 남는다는 것이 보이고, 빼고 싶으면 뺄 수 있다 (PC18)
export const cellsFor = (cells: ResolvedCell[], row: Record<string, unknown>): ResolvedCell[] =>
  cells.map((c) => {
    const v = row[c.key]
    if (!c.nameOf || !Array.isArray(v)) return c
    const extra = [...new Set(v.map(String))].filter((id) => !optionsOf(c).some((o) => String(o.value) === id))
    return extra.length ? ({ ...c, options: [...optionsOf(c), ...extra.map((id) => ({ value: id, label: c.nameOf!(id) }))] } as ResolvedCell) : c
  })

const optionsOf = (cell: ResolvedCell) => (cell as { options?: Option[] }).options ?? []

// 화면에 보이는 글자
export function display(cell: ResolvedCell | undefined, value: unknown): string {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return ''
  if (!cell) return String(value)
  if (cell.type === 'select' || cell.type === 'radio-group') return optionsOf(cell).find((o) => String(o.value) === String(value))?.label ?? String(value)
  if (cell.type === 'checkbox-group' && Array.isArray(value))
    return value.map((v) => optionsOf(cell).find((o) => String(o.value) === String(v))?.label ?? cell.nameOf?.(String(v)) ?? String(v)).join(' · ')
  if (cell.type === 'checkbox') return value ? '예' : '아니오'
  if (Array.isArray(value)) return value.map(String).join(' · ') // textarea가 묶인 text[] (키워드의 변형)
  return String(value)
}

// 줄 → 폼 값 (빈 값을 ligand 칸이 받는 모양으로)
export function toForm(row: Record<string, unknown>, cells: PageCell[] | ResolvedCell[]): FormData {
  const out: FormData = {}
  for (const c of cells) {
    const v = row[c.key]
    out[c.key] =
      c.type === 'checkbox-group'
        ? Array.isArray(v)
          ? v.map(String)
          : []
        : c.type === 'number'
          ? (v ?? null)
          : c.type === 'checkbox'
            ? !!v
            : v == null
              ? ''
              : 'options' in c && Array.isArray(c.options)
                ? ((c.options as Option[]).find((o) => String(o.value) === String(v))?.value ?? v) // 다른 표의 id는 수로 오고 선택지는 글이다 — 맞춰야 고른 것이 칸에 보인다
                : Array.isArray(v)
                  ? v.map(String).join('\n') // textarea가 묶인 text[]: 줄마다 하나 (보낼 때 서버가 다시 나눔)
                  : v
  }
  return out as FormData
}

// 바뀐 칸만
export function changedFields(before: FormData, after: FormData, cells: { key: string }[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const c of cells) if (JSON.stringify(before[c.key]) !== JSON.stringify(after[c.key])) out[c.key] = after[c.key]
  return out
}

// 목업 (작가 화면과 같은 "목업 데이터로 교체"): 글자 칸만 가짜로. 옵션 · 날짜 · 수는 그대로 (구조는 실제와 같게)
// id는 수(데이터 길의 표) 또는 글(휴지통에 붙는 받은 것의 UUID)
export function mockRow<R extends Record<string, unknown> & { id: number | string } = Row>(row: R, cells: PageCell[], table: string, seed: number | null): R {
  if (seed === null) return row
  const out: Record<string, unknown> & { id: number | string } = { ...row }
  for (const c of cells) if ((c.type === 'text' || c.type === 'textarea') && row[c.key]) out[c.key] = loremTitle(rngFor(seed, table, row.id, c.key), 1, 3)
  return out as R
}

export { announceChange, DATA_CHANGED } from '@/entities/page-data'
