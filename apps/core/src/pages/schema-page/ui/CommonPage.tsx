import { NavLink } from 'react-router'
import { COMMON_SCREENS, commonTo, usePersona, type CommonPath } from '@madeleine/foundry/persona'
import { SchemaPage } from './SchemaPage'

// 키워드 · 링크: 어느 페르소나에서나 같은 화면 (shared/persona/common.ts). 페이지 스키마 파일은 아직 CEO 폴더에 있다 — 자료는 공통 표라 보이는 줄은 어디서나 같다
const SCHEMA_PERSONA = 'ceo'

export function CommonPage({ path }: { path: CommonPath }) {
  const { base } = usePersona()
  return (
    <SchemaPage
      persona={SCHEMA_PERSONA}
      route={path}
      fallback={<p className="error">페이지 스키마가 없다: {path}</p>}
      nav={
        <nav className="page__switch" aria-label="키워드 · 링크">
          {COMMON_SCREENS.map((s) => (
            <NavLink key={s.path} to={commonTo(base, s.path)} end>
              {s.label}
            </NavLink>
          ))}
        </nav>
      }
    />
  )
}
