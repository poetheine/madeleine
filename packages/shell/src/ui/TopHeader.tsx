import type { ComponentProps, ReactNode } from 'react'

// 최상위 헤더 (docs/spec/spec-top-header.md · plan-shell-package.md 3-3 #18 · #19): 창 전체 폭 한 줄. 왼쪽에 타이틀(누르지 않는 글자, 페이지 제목(h1)이 아니다), 가운데(center)와 오른쪽 끝(end)은 쓰는 앱이 준다.
// title: 타이틀 글. 쓰는 앱이 준다 — 셸은 제품의 이름을 모른다 (안 주면 비어 있다)
// endInert: 오른쪽 끝만 닿지 않게 — 집중 모드에서 헤더는 서 있고 메모 단추만 숨는다 (plan-focus-search.md 11-1절)
// 그 밖의 header 속성(data-focus · data-toggled · style …)은 그대로 header에 붙는다. 모양은 shell.css의 .app-header
export type TopHeaderProps = Omit<ComponentProps<'header'>, 'className' | 'children' | 'title'> & { title?: ReactNode; center?: ReactNode; end?: ReactNode; endInert?: boolean }

export function TopHeader({ title, center, end, endInert, ...props }: TopHeaderProps) {
  return (
    <header {...props} className="app-header">
      <span className="app-header__title">{title}</span>
      {center}
      <div className="app-header__end" inert={endInert}>
        {end}
      </div>
    </header>
  )
}
