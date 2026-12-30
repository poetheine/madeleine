import { goOf, webPlaceOf } from '@madeleine/db/home'
import { homeReadOf } from '@schemas/home-reads'
import type { HomeRowShow, HomeSection, PageCell, PageSchema } from '@schemas/page-schema'
import { DATA_CHANGED, type Row } from '@/entities/page-data'
import { ApiError, useFetch } from '@madeleine/foundry/api'
import { formatKst, loremTitle, rngFor, useMock } from '@madeleine/foundry/lib'
import { commonTo, usePersona, usePersonas } from '@madeleine/foundry/persona'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cellText, countFor, fieldName, sortByOptions, type ColumnKind, type HomeColumn, type HomeRowsState } from '@/widgets/persona-home'
import { display, mockRow, useResolvedCells } from '@/widgets/schema-views'
import { namesOf, readSection, tablesOf } from '../model/read-section'

// 표에서 줄을 읽는 홈 섹션 (docs/plan/plan-persona-home.md 8절 단위 2). 읽기만 — 고치는 일은 활동 화면에서.
// 무엇을 읽나(표 · 거름 · 차례)와 무엇을 보이나(row)는 모두 선언에서. 값을 글로 바꾸는 칸(옵션 이름 · 끼니 차례)은 그 활동 화면의 페이지 스키마를 빌린다
// /api/data에 없는 표는 페르소나 정의가 준 읽는 길(homeReads)로 (schemas/home-reads.ts) — 여기는 어느 페르소나인지 모른다
// 섹션마다 따로 읽는다 — 하나가 실패해도 다른 섹션은 그려진다

// fit = 카드 높이에 들어가는 줄 수 (widgets/persona-home model/grid.ts rowsFit) · show = 읽은 줄로 카드를 그리는 일
type Props = { section: HomeSection; page: PageSchema | undefined; today: string; fit: number; show: (state: HomeRowsState) => ReactNode }

type Got = Awaited<ReturnType<typeof readSection>> & { seed: number | null; at: Date; key: string }
const NO_ROW: HomeRowShow = { text: 'id' }

const shownFields = (show: HomeRowShow) => [...(show.label ? [show.label] : []), show.text, ...(show.meta ?? [])]

// 표 카드의 열과, 열마다 줄에서 값을 꺼내는 일. 빈 값도 제자리에 빈 글로 남는다 (docs/security/security-home-cards.md HC54).
// 링크의 주소는 열로 두지 않는다 — 물음표 뒤와 비밀번호가 보인다. 대신 이름 다음에 판정을 거친 갈 곳이 선다 (HC55)
type Column = HomeColumn & { of: { key: string } | { count: number } | null }
const KINDS: Partial<Record<PageCell['type'], ColumnKind>> = { number: 'num', date: 'date', textarea: 'long', text: 'text' }
function columnsOf({ source }: HomeSection, cells: readonly PageCell[], goes: boolean): Column[] {
  const [table, show, first] = [source.table ?? '', source.row ?? NO_ROW, source.order?.[0]]
  const sort = (key: string) => (first?.replace(/^-/, '') === key ? { sort: first.startsWith('-') ? ('down' as const) : ('up' as const) } : {})
  const one = (key: string): Column => {
    const cell = cells.find((c) => c.key === key)
    return { name: fieldName(table, key), kind: cell ? (KINDS[cell.type] ?? 'short') : /At$/.test(key) ? 'time' : key === 'id' ? 'num' : 'text', ...sort(key), of: { key } }
  }
  const drawn = (key: string) => table !== 'portal.links' || key !== 'url'
  return [
    { ...one(show.text), kind: 'first' },
    ...(goes ? [{ name: '갈 곳', kind: 'go' as const, of: null }] : []),
    ...(show.label !== undefined && drawn(show.label) ? [one(show.label)] : []),
    ...(show.counts ?? []).map((c, count): Column => ({ name: c.label, kind: 'num', of: { count } })),
    ...(show.meta ?? []).filter(drawn).map(one),
  ]
}

export function HomeTableSection({ section, page, today, fit, show: draw }: Props) {
  const { seed } = useMock()
  const { source } = section
  const show = source.row ?? NO_ROW
  const order = source.order ?? []
  const fields = new Set([...shownFields(show), ...order.map((k) => k.replace(/^-/, ''))])
  const used = (page?.cells ?? []).filter((c) => fields.has(c.key))
  // 보일 칸만 옵션을 푼다 (홈에 안 보이는 칸의 표는 읽지 않음)
  const [again, setAgain] = useState(0)
  const cells = useResolvedCells({ cells: used } as PageSchema, seed, again)
  const persona = usePersona()
  const personas = usePersonas()
  const of = source.of // 상황의 카드가 끌어온 자료면 그 페르소나의 읽는 길과 렌즈로
  const own = (of === undefined ? persona : personas.find((p) => p.id === of))?.homeReads?.[source.table ?? '']
  // 페르소나의 읽는 길(own)은 씨앗을 받아 이미 바뀐 글을 돌려준다 — 받은 때의 씨앗을 함께 쥐고, 지금 씨앗과 다르면(갈무리 보기를 막 켜고 끔) 다시 읽는 동안 줄을 그리지 않는다.
  // useFetch는 그린 뒤에야 "읽는 중"으로 바뀌어, 켜는 순간 앞서 받은 실제 줄이 한 번 그려졌다
  const key = JSON.stringify([source, today, own ? seed : null])
  const kept = useRef<Got | null>(null) // 마지막으로 읽은 것
  const { state: read, reload } = useFetch(
    async () => {
      try {
        const rows = own && ((await own(seed)) as Row[])
        return { ...(rows ? { rows, counted: [], count: rows.length } : await readSection(section, today, of ?? persona.id)), seed, at: new Date(), key }
      } catch (e) {
        // 다시 읽다 못 읽었으면 보던 줄을 그대로 둔다 (읽은 때도 그때 것). 서버가 거절한 것(4xx)은 까닭을 보인다
        const refused = e instanceof ApiError && e.status >= 400 && e.status < 500
        if (!refused && kept.current?.key === key) return kept.current
        throw e
      }
    },
    [key],
  )
  if (read.status === 'ready') kept.current = read.data
  // 이 카드가 읽는 표가 바뀌면(이 화면에서 저장했거나 켜 둔 홈의 알림 — model/useHomeLive.ts) 그 자리에서 다시 읽는다. 읽는 동안에는 앞의 줄을 그대로 둔다.
  // 표 여럿이 한 번에 와도 카드마다 읽기는 한 번이다 (React가 한 묶음으로 그린다)
  const [reads, names] = [[...tablesOf(section)].join(), [...namesOf(used)].join()]
  useEffect(() => {
    const onChange = (e: Event) => {
      const table = (e as CustomEvent<{ table?: string }>).detail?.table
      if (!table) return
      if (reads.split(',').includes(table)) reload()
      if (names.split(',').includes(table)) setAgain((n) => n + 1)
    }
    window.addEventListener(DATA_CHANGED, onChange)
    return () => window.removeEventListener(DATA_CHANGED, onChange)
  }, [reads, names, reload])
  const last = useRef(read)
  if (read.status !== 'loading') last.current = read
  const before = last.current
  const state = read.status === 'loading' && before.status === 'ready' && before.data.key === key ? before : read
  const stale = !!own && state.status === 'ready' && state.data.seed !== seed
  // 무엇을 가릴지는 화면의 칸에서 안다 — 칸을 모르면 갈무리 보기에서 줄을 그리지 않는다
  const blind = seed !== null && !own && !page

  let shown: HomeRowsState
  if (state.status === 'error') shown = { status: 'error', message: state.message, retry: reload }
  else if (state.status === 'loading' || !cells || stale || blind) shown = { status: 'loading' }
  else {
    const { rows, counted, count, at } = state.data
    const options = Object.fromEntries(used.flatMap((c) => (Array.isArray(c.options) ? [[c.key, c.options.map((o) => o.value)]] : [])))
    const isLinks = source.table === 'portal.links'
    // 상황의 홈의 키워드 줄: 그 키워드를 펼친 그 상황의 키워드 화면으로 (글로벌 검색과 같은 ?open=, #248). 갈무리 보기에는 고리가 없다
    const board = persona.situation && source.table === 'portal.keywords' && seed === null ? commonTo(persona.base, 'keywords') : null
    const text = (row: Row, key: string) => {
      const cell = cells.find((c) => c.key === key)
      const v = row[key]
      return !cell && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? formatKst(v) : display(cell, v)
    }
    const columns = source.show === 'table' ? columnsOf(section, used, isLinks && seed === null) : undefined
    const name = (row: Row) => (isLinks && columns && show.text === 'url' ? '' : text(row, show.text)) // 표에는 주소를 글로 싣지 않는다
    shown = {
      status: 'ready',
      ...(columns && { columns }),
      count,
      at,
      rows: source.show === 'count' ? [] : sortByOptions(rows, order, options)
        .slice(0, Math.min(fit, homeReadOf(source.table ?? '')?.max ?? fit))
        .map((raw) => {
          const row = mockRow(raw, used, source.table ?? '', seed)
          // 링크의 줄: 갈 곳은 서버와 같은 판정으로. 갈무리 보기에는 고리도 갈 곳도 없다 — 빈 이름도 가짜 글로 (security-link-capture.md LC13 · LC16)
          const go = isLinks && seed === null ? goOf({ id: raw.id, url: String(raw.url ?? ''), origin: String(raw.origin ?? ''), deletedAt: null }) : undefined
          const nameless = !isLinks ? '' : seed !== null ? loremTitle(rngFor(seed, 'portal.links', raw.id, show.text), 1, 3) : go?.kind === 'web' ? webPlaceOf(go.href) : ''
          return {
            id: row.id,
            label: show.label && text(row, show.label),
            text: name(row) || nameless || '(비어 있음)',
            ...(columns && {
              cells: columns.map(({ of }, i) => cellText(i === 0 ? name(row) || nameless || '(비어 있음)' : !of ? '' : 'key' in of ? text(row, of.key) : String(countFor(row.id, show.counts![of.count], counted[of.count].list, counted[of.count].alive)))),
            }),
            ...(go && { go }),
            ...(board && { to: `${board}?open=${row.id}` }),
            meta: [
              ...(show.counts ?? []).map((c, i) => `${c.label} ${countFor(row.id, c, counted[i].list, counted[i].alive)}`),
              ...(show.meta ?? []).filter((k) => !(go && k === 'url')).map((k) => text(row, k)),
            ].filter(Boolean),
          }
        }),
    }
  }
  return draw(shown)
}
