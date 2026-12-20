import { Icon } from '@madeleine/icons'
import type { ReactNode } from 'react'
import type { AppLink } from '../model/find'
import { linkVerdict } from '../model/find'
import './app-mark.css'

// "앱으로 열림" 딱지 (#75 정한 것 5 · 보안 검토 C4): 아이콘 + 글 + 앱 이름. 갈 곳(볼트 · 파일)은 place로 따로 — 링크 이름과 섞지 않는다.
// 앱이 없으면 브라우저가 조용히 실패하므로, 누르기 전에 무엇이 열리는지 글로 알린다
export function AppMark({ app, place }: { app: Pick<AppLink, 'appName' | 'place'>; place?: boolean }) {
  return (
    <span className="app-mark">
      <span className="app-mark__tag">
        <Icon name="external-link" />
        앱으로 열림 · {app.appName}
      </span>
      {place && <span className="app-mark__place">{app.place}</span>}
    </span>
  )
}

// 링크 줄 하나를 그린다 (#75 지킬 것 B4 · C1 · C3 · E1): 그릴 때마다 같은 판정을 다시 거친다
// - 웹: 새 탭 (지금처럼 target="_blank" rel="noopener noreferrer")
// - 앱: 새 탭 없이 다시 짠 href. 사용자가 눌러서만 열린다
// - 막힘: 링크 없이 글 + 까닭 (옛 줄은 지우지 않는다)
export function LinkOut({ url, className, title, children }: { url: string; className?: string; title?: string; children: ReactNode }) {
  const v = linkVerdict(url)
  if (v.kind === 'web')
    return (
      <a className={className} href={v.href} target="_blank" rel="noopener noreferrer" title={title}>
        {children}
      </a>
    )
  if (v.kind === 'app')
    return (
      <a className={className} href={v.href} rel="noopener noreferrer" title={title} data-app-link={v.app}>
        {children}
      </a>
    )
  return (
    <span className={className ? `${className} link-out--blocked` : 'link-out--blocked'} title={title}>
      {children}
      <span className="link-out__why"> 열 수 없음 — {v.reason}</span>
    </span>
  )
}
