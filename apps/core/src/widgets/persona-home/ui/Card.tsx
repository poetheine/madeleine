import type { ComponentProps } from 'react'

// 홈의 상자 하나 (docs/plan/plan-primeui-out.md 걸음 1, 이슈 #142). 바탕 · 모서리 · 그림자만 준다 — 테두리와 속의 짜임은 쓰는 쪽의 클래스가. 모양은 persona-home.css .home-box
export function Card({ className, ...rest }: ComponentProps<'section'>) {
  return <section {...rest} className={className ? `home-box ${className}` : 'home-box'} />
}
