import './statistics-off.ts'
import type { ComponentProps } from 'react'
import './boundary.css'

// 칸 · 부품을 감싸는 껍데기. Shadow DOM이 막지 못하는 것 둘을 여기서 정한다 (기획안 4-3절):
// 물려 들어가는 값(글꼴 · 크기 · 색 · 줄 높이 …)과 Vaadin의 변수(우리 토큰으로). 문서 전체(html)에는 Vaadin만 읽는 크기 눈금만 적는다
export function Boundary({ kind, ...rest }: { kind: string } & Omit<ComponentProps<'div'>, 'className' | 'style'>) {
  return <div data-ui-lib="vaadin" data-ui-kind={kind} {...rest} />
}
