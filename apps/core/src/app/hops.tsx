import { useEffect } from 'react'
import { Navigate, useLocation } from 'react-router'
import { NoticeView, type Notice } from '@madeleine/shell'
import { EmptyContentPage } from '@/pages/empty'
import { SchemaPage } from '@/pages/schema-page'
import { PRODUCT_NAME } from '@/shared/config'
import { docsKo } from '@/shared/config/notice'
import type { SideLinkTo } from '@madeleine/foundry/part'
import { currentPersona, loadCurrentPersonaId, memoTo, orderedPersonas, resolveActivity, useCurrentPersona, usePersona, usePersonaListState, usePersonaPrefs, usePersonas, type PersonaDef } from '@madeleine/foundry/persona'
import { sideLinksOf } from './side-links'

// 주소를 옮기거나 받아내는 것 (화면이 아니다). 거는 주소는 always.tsx

// 그 밖의 모르는 주소 (docs/plan/plan-notice-pages.md 정할 것 2): 넘기지 않고 "없는 주소입니다"를 화면에 덮는다 — 말없이 옮기면 잘못 친 것인지 고장인지 모른다.
// "홈으로"는 지금 페르소나의 홈. 고름을 읽는 동안은 들어오는 자리(/)로 — 거기가 같은 곳으로 보낸다. 껍데기 밖이라 기억을 적지 않는다
export const unknownNotice = (home: string): Notice => ({
  id: 'unknown',
  place: 'cover',
  icon: 'map',
  title: '없는 주소입니다',
  why: '주소를 잘못 쳤거나, 예전 버전에만 있던 주소입니다.',
  steps: [{ kind: 'link', to: home, label: '홈으로' }],
  more: { to: docsKo(), label: '문서에서 찾기', whole: true },
  lang: 'ko',
})
export function UnknownPage() {
  const list = usePersonas()
  const { prefs, error } = usePersonaPrefs()
  const listing = usePersonaListState() === 'loading'
  const home = listing || (prefs === null && !error) ? '/' : currentPersona(list, prefs, loadCurrentPersonaId()).home
  useEffect(() => {
    const before = document.title
    document.title = `없는 주소입니다 · ${PRODUCT_NAME}`
    return () => {
      document.title = before
    }
  }, [])
  return <NoticeView notice={unknownNotice(home)} />
}

// 앱만 친 주소 (/cns · /gliam, docs/plan/plan-route-rule.md 정한 것 6): 지금 페르소나가 그 앱의 Lens면 그 홈, 아니면 그 앱의 첫 Lens(배지 메뉴의 차례, 켠 것 먼저) 홈.
// 첫 Lens는 고름(차례)에 달려 있어 고름을 읽는 동안은 기다린다. 넘기기만 하고 기억에는 적지 않는다 (껍데기 밖)
export function AppHop() {
  const app = useLocation().pathname.split('/')[1]
  const list = usePersonas()
  const { prefs, error } = usePersonaPrefs()
  const listing = usePersonaListState() === 'loading'
  const now = list.find((p) => p.id === loadCurrentPersonaId())
  if (now?.app === app) return <Navigate to={now.home} replace />
  if (listing || (prefs === null && !error)) return <p className="muted">읽는 중…</p>
  const inApp = orderedPersonas(list, prefs).filter((c) => c.persona.app === app)
  const target = (inApp.find((c) => c.enabled) ?? inApp[0])?.persona ?? currentPersona(list, prefs, loadCurrentPersonaId())
  return <Navigate to={target.home} replace />
}

// Lens 없는 메모 주소 (/cns/memo): 이 탭의 페르소나의 메모로, 셸 없이. 기록에 남기지 않아 뒤로 가기에 걸리지 않는다
export function MemoHop() {
  const { persona, settled } = useCurrentPersona()
  if (!persona || !settled) return <p className="muted">읽는 중…</p>
  return <Navigate to={`${memoTo(persona.base)}?only=memo`} replace />
}

// 앞머리 아래의 주소가 그 페르소나의 메뉴(활동 막대 · 옆 패널 · 깊이 2)에 있나. 있으면 아직 만들지 않은 화면, 없으면 없는 주소.
// 깊이 2와 홈은 그 주소만, 활동 · 옆 패널 고리는 그 아래까지 (활동 아래의 갈래 — 트레이더의 실거래/main)
export function knownPath(p: PersonaDef, pathname: string, side: (scope: string) => SideLinkTo[] = () => []): boolean {
  const scope = p.scopeOf(pathname).to
  const exact = new Set([p.base, p.home, scope, ...p.scope.items.map((i) => i.to)])
  if (exact.has(pathname)) return true
  const deep = [...p.activities, ...(p.endActivities ?? [])].filter((a) => !a.href).map((a) => resolveActivity(a.to, scope, p.base))
  return [...deep, ...side(scope).map((l) => l.to)].some((to) => !exact.has(to) && (pathname === to || pathname.startsWith(`${to}/`)))
}

export const lensUnknownNotice = (p: Pick<PersonaDef, 'label' | 'home'>): Notice => ({
  id: 'lens-unknown',
  place: 'body',
  icon: 'map',
  title: `${p.label}에는 이 주소가 없습니다`,
  why: '주소의 뒷부분이 맞지 않습니다. 왼쪽 막대에서 화면을 고릅니다.',
  steps: [{ kind: 'link', to: p.home, label: `${p.label} 홈으로` }],
  lang: 'ko',
})

// 작가 밖 페르소나의 화면: 페이지 스키마가 있는 주소면 그 화면 (부모), 메뉴에 있는 주소면 빈 화면(제목은 지금 활동 이름), 메뉴에도 없으면 없는 주소
export function PersonaEmpty() {
  const { pathname } = useLocation()
  const persona = usePersona()
  const side = sideLinksOf(persona.id)
  const empty = knownPath(persona, pathname, side) ? (
    <EmptyContentPage title={persona.titleOf?.(pathname) ?? persona.label} app={persona.brand === 'Gliam' ? persona.label : persona.brand} href={persona.externalUrl} />
  ) : (
    <NoticeView notice={lensUnknownNotice(persona)} />
  )
  if (!persona.pages) return empty
  return <SchemaPage persona={persona.pages.persona} route={persona.pages.routeOf(pathname)} fallback={empty} />
}
