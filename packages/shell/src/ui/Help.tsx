import { Icon } from '@madeleine/icons'
import { lazy, Suspense, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react'
import { useLocation } from '../router'
import type { ShellDrawer } from './WidgetDrawer'
import { WidgetToggle } from './WidgetToggle'

// 도움말 칸 (plan-shell-package.md 7절 · 정할 것 8 · 9, 이슈 #100 걸음 5): 위젯 막대 아래 묶음의 `?` 단추 + 메모와 같은 위젯 Drawer 틀(같은 상태 기계 · 핀 · Esc · 초점 되돌림).
// 글은 React 글(정할 것 9 (가) — 1단계). 마크다운이 필요해지면 쓰는 앱이 `?raw`로 읽어 제 글 그리기로 바꾼 요소를 body로 준다(설치 없음) — 패키지는 마크다운을 모른다.
// Madeleine은 켜지 않는다 (정할 것 10). 쓰는 법 (도움말만 있는 앱):
//   <WidgetBarProvider drawerId={HELP_IDS.drawerId} buttonId={HELP_IDS.buttonId}>
//     <ShellFrame widgets={{ items: <HelpToggle />, drawer: helpDrawer(HELP) }} … />
//   </WidgetBarProvider>
// 상태 기계는 Drawer 하나만 안다 — 메모와 도움말을 한 앱에 함께 켜는 것은 아직 없다 (넓히기는 정할 것으로 남김)

// 늦게 읽는 글: 도움말이 앱 첫 읽기를 무겁게 하지 않게 (`() => import('./help/start')` — 그 모듈의 default가 글 컴포넌트)
export type ShellHelpLoader = () => Promise<{ default: ComponentType }>
export type ShellHelpEntry = {
  id: string
  title: string
  body: ReactNode | ShellHelpLoader
  paths?: string[] // 이 주소(또는 그 아래)에 있으면 이 글이 먼저 열린다 — 가장 길게 맞는 것
}

// 쓰는 앱이 WidgetBarProvider · helpDrawer에 주는 id (바꿔도 된다 — 한 화면에 하나씩만 있으면)
export const HELP_IDS = { drawerId: 'shell-help', buttonId: 'shell-help-button', titleId: 'shell-help-title' } as const

const covers = (pathname: string, p: string) => pathname === p || pathname.startsWith(p.endsWith('/') ? p : `${p}/`)

// 지금 주소에 먼저 열 글: paths가 가장 길게 맞는 것 → 없으면 맨 앞 글
export function pickHelp(entries: ShellHelpEntry[], pathname: string): ShellHelpEntry | undefined {
  let best: ShellHelpEntry | undefined
  let len = -1
  for (const e of entries)
    for (const p of e.paths ?? [])
      if (p.length > len && covers(pathname, p)) {
        best = e
        len = p.length
      }
  return best ?? entries[0]
}

// 늦게 읽는 글은 읽는 함수마다 한 번만 lazy로 감싼다 (다시 그려도 새로 읽지 않게)
const lazies = new WeakMap<ShellHelpLoader, LazyExoticComponent<ComponentType>>()
function HelpText({ body }: { body: ShellHelpEntry['body'] }) {
  if (typeof body !== 'function') return <>{body}</>
  let Text = lazies.get(body)
  if (!Text) lazies.set(body, (Text = lazy(body)))
  return (
    <Suspense fallback={<p className="muted">읽는 중…</p>}>
      <Text />
    </Suspense>
  )
}

// 도움말 Drawer의 몸: 글이 둘 이상이면 차례(누르면 그 글) + 지금 글. 주소가 바뀌면 그 주소의 글로 돌아간다
export function HelpBody({ entries, titleId = HELP_IDS.titleId, label = '도움말 차례' }: { entries: ShellHelpEntry[]; titleId?: string; label?: string }) {
  const { pathname } = useLocation()
  const [chosen, setChosen] = useState<{ id: string; at: string } | null>(null)
  const current = (chosen?.at === pathname ? entries.find((e) => e.id === chosen.id) : undefined) ?? pickHelp(entries, pathname)
  if (!current) return null
  const headId = `${titleId}-entry-title`
  return (
    <div className="shell-help">
      {entries.length > 1 && (
        <nav className="shell-help__topics" aria-label={label}>
          <ul>
            {entries.map((e) => (
              <li key={e.id}>
                <button type="button" className="shell-help__topic" aria-current={e.id === current.id || undefined} onClick={() => setChosen({ id: e.id, at: pathname })}>
                  {e.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {/* 손으로 열면 초점이 여기로 (helpDrawer의 focusId) — 읽기 프로그램이 글의 제목부터 읽는다 */}
      <article id={`${titleId}-entry`} className="shell-help__entry" aria-labelledby={headId} tabIndex={-1}>
        <h3 id={headId}>{current.title}</h3>
        <div className="shell-help__text">
          <HelpText body={current.body} />
        </div>
      </article>
    </div>
  )
}

// ShellFrame widgets.drawer에 넘길 도움말 Drawer (틀은 WidgetDrawer — 메모와 같다)
export function helpDrawer(entries: ShellHelpEntry[], { title = '도움말', titleId = HELP_IDS.titleId, label }: { title?: ReactNode; titleId?: string; label?: string } = {}): ShellDrawer {
  return { title, titleId, focusId: `${titleId}-entry`, body: <HelpBody entries={entries} titleId={titleId} label={label} /> }
}

// 위젯 막대 아래 묶음의 `?` 단추 — WidgetToggle의 아이콘 판 (같은 Drawer를 가리킨다)
export function HelpToggle({ label = '도움말' }: { label?: string }) {
  return <WidgetToggle label={label} icon={<Icon name="help" />} />
}
