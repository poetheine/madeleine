import { useEffect, useState } from 'react'
import { NavLink } from 'react-router'
import { COMMON_SCREENS, commonTo, usePersona, type CommonPath } from '@madeleine/foundry/persona'
import { SchemaPage } from './SchemaPage'

// 키워드 · 링크: 어느 페르소나에서나 같은 화면 (shared/persona/common.ts). 페이지 스키마 파일은 아직 CEO 폴더에 있다 — 자료는 공통 표라 보이는 줄은 어디서나 같다
// 머리는 탭만 (#201, docs/spec/spec-received-grid-keyword-tabs.md 2절 1 · 2): Vaadin Tabs를 늦게 받고, 받기 전 · 못 받았을 때는 같은 자리에 같은 두 고리를 글로 (docs/security/security-vaadin-grid.md 7절 정할 것 2 (ㄱ)).
// 탭 이름은 고정 낱말(COMMON_SCREENS), 고리는 앱 안 주소만 (7절 조건 ③ · ⑤). 고른 탭은 주소가 정한다 — 따로 기억하지 않는다
const SCHEMA_PERSONA = 'ceo'
const NAV_LABEL = '키워드 · 링크'

type TabsPart = typeof import('@madeleine/ui-vaadin/tabs')
let got: TabsPart | null = null // 한 번 받으면 탭을 오가도 글 고리로 깜박이지 않게

// tabs = Tabs 입구를 늦게 받는 함수 (고르는 자리는 app/ui-libraries.ts). 없으면 글 고리만
export function CommonPage({ path, tabs }: { path: CommonPath; tabs?: () => Promise<TabsPart> }) {
  const { base } = usePersona()
  const [part, setPart] = useState<TabsPart | null>(got)
  useEffect(() => {
    let live = true
    if (got || !tabs) return
    tabs().then(
      (p) => {
        got = p
        if (live) setPart(p)
      },
      () => undefined, // 못 받으면 글 고리 그대로
    )
    return () => {
      live = false
    }
  }, [tabs])
  // 탭 안의 고리는 Tab 차례에서 뺀다 — 초점은 탭이 받고 Enter · Space가 고리를 누른다
  const links = (inTab: boolean) => COMMON_SCREENS.map((s) => (
    <NavLink key={s.path} to={commonTo(base, s.path)} end tabIndex={inTab ? -1 : undefined}>
      {s.label}
    </NavLink>
  ))
  const nav = part ? (
    <part.TabsVaadin className="page__tabs" label={NAV_LABEL} selected={COMMON_SCREENS.findIndex((s) => s.path === path)} tabs={COMMON_SCREENS.map((s, i) => ({ key: s.path, content: links(true)[i] }))} />
  ) : (
    <nav className="page__switch" aria-label={NAV_LABEL} data-tabs-fallback>
      {links(false)}
    </nav>
  )
  return <SchemaPage persona={SCHEMA_PERSONA} route={path} fallback={<p className="error">페이지 스키마가 없다: {path}</p>} nav={nav} />
}
