import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Route, Routes, useLocation, useNavigate } from 'react-router'
import { looksLikeSituation, SITUATION_APP } from '@schemas/situation-schema'
import { baseOf, forgetSituationId, LensAtProvider, rootOf, saveSituationId, useOwnPersona, useOwnUnread, usePersona, useRestored, withBase, type PersonaDef } from '@madeleine/foundry/persona'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { NoticeView, type Notice } from '@madeleine/shell'
import { ALL_SITUATIONS, changeSituation, situationFrom, useSituations, type Situation } from '@/entities/situation'
import { ASSEMBLY } from './assembly'
import type { AppTools } from './part'
import { UnknownPage } from './hops'

// 상황의 자리 `/cns/<상황 id>/…` (docs/spec/spec-situations.md 5-1절). 페르소나의 화면은 켤 때 한 번 펼쳐지지만(assembly.ts) 상황은 그 뒤에 생겨, 라우트 한 벌이 모두 받는다

// 상황 아래에서 여는 화면은 홈과 이 넷뿐이다 — 선언의 화면 id이자 앞머리 뒤의 이름. 하나를 더하면 모든 상황에 열린다 (docs/security/security-situations.md SI10)
export const SITUATION_SCREENS = ['links', 'keywords', 'trash', 'document'] as const

export function situationIdAt(pathname: string): string | null {
  const [, app, id = ''] = pathname.split('/')
  return app === SITUATION_APP && looksLikeSituation(id) ? id : null
}

const WORD = '상황'
const NOTE = '하던 일 하나에 모은 링크와 키워드'
// 상황 하나 → 껍데기가 읽는 정의. shown이 없으면(읽는 중 · 없는 것 · 갈무리 보기) 이름 대신 "상황"
export function situationDef(id: string, shown?: Pick<Situation, 'label' | 'badge'>): PersonaDef {
  const base = baseOf({ id, app: SITUATION_APP })
  const label = shown?.label ?? WORD
  const badge = shown?.badge ?? WORD.slice(0, 1)
  const home = { id: 'home', label, badge, badgeClass: 'side-title__badge--outline', to: base }
  return withBase({
    id,
    app: SITUATION_APP,
    brand: 'Gliam', // 이름만 보이게 (personaName)
    label,
    badge,
    home: base,
    scope: { label: WORD, items: [home], addLabel: null },
    scopeOf: () => home,
    activities: [],
    note: NOTE,
    tabs: [],
    SideBody: () => null,
    StatusItems: () => <span className="status-bar__item status-bar__persona">{label}</span>,
    situation: { screens: SITUATION_SCREENS },
  })
}

// 주소의 상황을 usePersona에 준다. 페르소나의 목록에는 넣지 않는다 (SI8)
export function SituationLens({ children }: { children: ReactNode }) {
  const all = useSituations()
  const { on } = useMock()
  const { status, list } = all
  // 같은 상황이면 같은 정의를 돌려준다 — 새로 만들면 그 안의 부품(StatusItems)이 다시 선다
  const lensAt = useMemo(() => cached((id) => {
    const at = situationFrom({ status, list }, id)
    return situationDef(id, !on && 'situation' in at ? at.situation : undefined)
  }), [status, list, on])
  return <LensAtProvider value={lensAt}>{children}</LensAtProvider>
}
function cached(make: (id: string) => PersonaDef) {
  const made = new Map<string, PersonaDef>()
  return (pathname: string) => {
    const id = situationIdAt(pathname)
    if (id === null) return undefined
    const def = made.get(id) ?? make(id)
    made.set(id, def)
    return def
  }
}

type Words = Pick<Notice, 'id' | 'icon' | 'title' | 'why'>
type Step = NonNullable<Notice['steps']>[number]
const notice = (words: Words, out: Step, steps: Notice['steps'] = []): Notice => ({ ...words, place: 'body', steps: [...steps, out], lang: 'ko' })
// 상황에서 나가는 길: 마지막 페르소나의 홈. 그 페르소나를 아직 모르면 `/` — 빌린 페르소나의 홈으로 보내면 기억이 바뀐다
function useWayOut(): Step {
  const own = useOwnPersona()
  const unread = useOwnUnread()
  const navigate = useNavigate()
  const press = () => {
    forgetSituationId()
    navigate('/')
  }
  return unread ? { kind: 'button', label: '홈으로', press } : { kind: 'link', to: own.home, label: `${own.label} 홈으로` }
}

// 상황 아래의 화면 하나 — 목록에 있고 쓰는 중일 때만 화면을 그린다. 그 밖에는 화면을 그리지 않아 그 화면의 요청도 없다
export function SituationScreen({ tools }: { tools: AppTools }) {
  const persona = usePersona()
  const out = useWayOut()
  const all = useSituations()
  const { on } = useMock()
  const at = situationFrom(all, persona.id)
  const open = at.state === 'open'
  // 마지막에 있던 곳으로 적는다. 치웠거나 없는 상황은 적지 않는다
  const remember = useCallback(() => {
    if (open) saveSituationId(persona.id)
  }, [open, persona.id])
  useEffect(remember, [remember])
  useRestored(remember)

  if (at.state === 'loading') return <p className="muted" role="status">읽는 중…</p>
  if (at.state === 'error') return <NoticeView notice={notice({ id: 'situations-failed', icon: 'info-circle', title: '상황의 목록을 읽지 못했다', why: errorReason(all.why, on) || undefined }, out, [{ kind: 'button', label: '다시 읽기', press: all.reload }])} />
  if (at.state === 'away') return <Away situation={at.situation} out={out} />
  if (at.state === 'missing') return <NoticeView notice={notice({ id: 'situation-missing', icon: 'map', title: '없는 상황이다', why: '지웠거나, 주소를 잘못 쳤다.' }, out, [{ kind: 'link', to: ALL_SITUATIONS, label: '모든 상황…' }])} />
  const unknown = <NoticeView notice={notice({ id: 'lens-unknown', icon: 'map', title: '없는 주소입니다', why: '상황에는 이 화면이 없습니다.' }, out, [{ kind: 'link', to: persona.home, label: '상황의 홈으로' }])} />
  return (
    <Routes>
      <Route index element={<tools.SchemaPage key={persona.id} persona={persona.id} route="" fallback={unknown} />} />
      {ASSEMBLY.screens
        .filter((s) => (SITUATION_SCREENS as readonly string[]).includes(s.id))
        .map((s) => (
          <Route key={s.id} path={s.id === 'document' ? 'document/:name' : s.id} element={typeof s.element === 'function' ? s.element(tools, persona) : s.element} />
        ))}
      <Route path="*" element={unknown} />
    </Routes>
  )
}

// 치워 둔 상황의 주소를 열었을 때. 다시 열면 그 자리에서 그 화면이 선다
function Away({ situation, out }: { situation: Situation; out: Step }) {
  const { edit, reload } = useSituations()
  const { on } = useMock()
  const [why, setWhy] = useState('')
  const open = () =>
    void changeSituation(situation, 'open', {}).then(
      ({ seen }) => {
        const { away: _, ...rest } = situation
        edit((list) => list.map((s) => (s.id === situation.id ? { ...rest, seen } : s)))
        document.querySelector<HTMLElement>('.persona-badge')?.focus() // 누른 단추가 사라진다
      },
      (e: unknown) => {
        setWhy(errorReason(e instanceof Error ? e.message : String(e), on) || '다시 열지 못했다')
        reload()
      },
    )
  return <NoticeView notice={notice({ id: 'situation-away', icon: 'inbox', title: '치워 둔 상황이다', why: why || undefined }, out, [{ kind: 'button', label: '다시 열기', press: open }, { kind: 'link', to: ALL_SITUATIONS, label: '모든 상황…' }])} />
}

// 라우트 한 벌. 글자 그대로 적힌 주소(페르소나 · /cns/memo · /cns/situations · /cns/dev/…)와 페르소나의 앞머리 아래를 받는 것(/cns/trader/*)이 늘 먼저 맞는다 — 안의 화면을 바깥에 늘어놓으면 뒤의 것을 이긴다.
// 상황 id의 꼴이 아니면 껍데기 밖의 "없는 주소입니다" 그대로
export const situationRoutes = (tools: AppTools) => (
  <Route element={<SituationShell Frame={tools.Frame} />}>
    <Route path={`${rootOf(SITUATION_APP)}/:lens/*`} element={<SituationScreen tools={tools} />} />
  </Route>
)
function SituationShell({ Frame }: Pick<AppTools, 'Frame'>) {
  const { pathname } = useLocation()
  return situationIdAt(pathname) === null ? <UnknownPage /> : <Frame />
}
