import { useEffect, useState, type ReactNode } from 'react'
import { getPages } from '@/entities/page-data'
import { MockToggle } from '@madeleine/foundry/mock-toggle'
import { useFetch } from '@madeleine/foundry/api'
import { useMock, useTerms, withoutRefs } from '@madeleine/foundry/lib'
import { useFocusMode } from '@madeleine/foundry/persona'
import { leaveFirst, Loadable, Opened } from '@madeleine/foundry/ui'
import { SchemaView, useViewMode, ViewButtons } from '@/widgets/schema-views'
import { HomeScreen } from './HomeScreen'

// 페이지 스키마로 그리는 화면 (spec-parent-data.md 4절). 주소의 꼬리(route)로 페이지 스키마를 찾고, 없으면 fallback (빈 화면, app 층이 줌)
// 페이지 스키마는 API가 파일에서 요청마다 읽는다 — JSON을 고치고 "새로 보기"를 누르면 화면이 따라온다
// nav = 화면 머리의 고리 (공통 화면 — CommonPage). 고리가 있으면 머리는 고리만 — 제목은 화면 읽기에만, .page__sub 없음 (#201, docs/spec/spec-received-grid-keyword-tabs.md 2절 1)
export function SchemaPage({ persona, route, fallback, nav }: { persona: string; route: string; fallback: ReactNode; nav?: ReactNode }) {
  // 집중 모드로 시작한 홈은 처음 펼칠 때 읽는다 (shared/persona/focus.ts) — 메모 칸은 읽기를 기다리지 않는다
  const { atHome, focus, opened } = useFocusMode()
  const pages = useFetch(() => (opened ? getPages(persona) : new Promise<Awaited<ReturnType<typeof getPages>>>(() => undefined)), [persona, opened])
  const terms = useTerms()
  const [heard, setMessage] = useState<string | null>(null)
  const message = useMock().seed === null ? heard : null // 갈무리 보기에서는 실제 자료로 만든 알림을 가린다 (docs/security/security-situations.md SI9)
  useEffect(() => setMessage(null), [route])
  const view = useViewMode(pages.state.status === 'ready' ? pages.state.data.pages.find((p) => p.route === route) : undefined)
  // 홈: 읽는 중이든 못 읽었든 같은 자리에 같은 화면을 그린다 (메모 칸이 다시 그려지지 않게)
  if (atHome && route === '') {
    const { state } = pages
    const home = state.status === 'ready' ? state.data.homes?.find((h) => h.route === route) : undefined
    const errors = state.status === 'ready' ? state.data.errors : []
    return (
      <>
        <HomeScreen
          page={home}
          pages={state.status === 'ready' ? state.data.pages : undefined}
          borrowed={state.status === 'ready' ? state.data.borrowed : undefined}
          drawable={state.status === 'ready' ? state.data.drawable : undefined}
          rest={<Loadable state={state} retry={pages.reload} part>{() => fallback}</Loadable>}
        />
        {errors.length > 0 && (
          <div data-focus-rest inert={focus}>
            <SchemaErrors errors={errors} />
          </div>
        )}
      </>
    )
  }
  return (
    <Opened visit={route} states={[pages.state]}>
      <Loadable state={pages.state}>
        {({ pages: list, homes = [], borrowed, drawable, errors }) => {
          // 홈 뷰 (route '', plan-persona-home.md 13-3절): 표에 묶인 화면이 아니라 섹션 목록이라 따로 온다
          const home = homes.find((h) => h.route === route)
          if (home)
            return (
              <>
                <HomeScreen page={home} pages={list} borrowed={borrowed} drawable={drawable} />
                {errors.length > 0 && <SchemaErrors errors={errors} />}
              </>
            )
          const page = list.find((p) => p.route === route)
          if (!page)
            return (
              <>
                {fallback}
                {errors.length > 0 && <SchemaErrors errors={errors} />}
              </>
            )
          const title = (
            <h2>
              {page.title}
              {terms && (
                <span className="page__sub">
                  {page.view} ← {page.source.table}
                </span>
              )}
            </h2>
          )
          return (
            <div className="page">
              <header className="page__head">
                {nav ? (
                  <>
                    <h2 className="sr-only">{page.title}</h2>
                    {nav}
                  </>
                ) : (
                  title
                )}
                <ViewButtons {...view} />
                <div className="page__actions">
                  <MockToggle />
                  <button type="button" onClick={() => leaveFirst(pages.reload)}>
                    새로 보기
                  </button>
                </div>
              </header>
              {page.note && <p className="muted">{terms ? page.note : withoutRefs(page.note)}</p>}
              {message && <p className="save-note">{message}</p>}
              <SchemaView key={page.id} page={page} mode={view.mode} onMessage={setMessage} />
              {errors.length > 0 && <SchemaErrors errors={errors} />}
            </div>
          )
        }}
      </Loadable>
    </Opened>
  )
}

function SchemaErrors({ errors }: { errors: string[] }) {
  return (
    <div className="stale-note">
      <strong>페이지 스키마 문제 {errors.length}개</strong> (그 화면만 빠짐 · <code>pnpm schema:check</code>)
      <ul>
        {errors.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </div>
  )
}
