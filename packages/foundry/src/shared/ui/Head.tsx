import type { ReactNode } from 'react'
import './head.css'

// 머리와 동작 줄 (docs/design/design-ui-parts.md 1-4절, 이슈 #147): 왼쪽에 이름, 오른쪽 끝에 동작. 좁으면 동작이 아랫줄로.
// size = 그 줄 단추의 크기 (옆 칸은 작음). children = 이름(h2 …), actions = 단추들 — 가장 중요한 것을 맨 뒤에. 위험한 단추 뒤에는 <ActionGap />
export function Head({ size = 'md', children, actions }: { size?: 'md' | 'sm'; children: ReactNode; actions?: ReactNode }) {
  return (
    <header className="head" data-size={size}>
      <div className="head__name">{children}</div>
      <div className="head__acts">{actions}</div>
    </header>
  )
}

export const ActionGap = () => <span className="head__gap" />
