import { Link } from 'react-router'
import type { CaptureLinkProps } from '@madeleine/foundry/capture-view'
import './view-links.css'

// 같은 것을 다르게 보는 화면들의 고리 (보기 고리). 글 목록과 세트가 함께 쓴다. 이름은 접히지 않고, 좁으면 이름째 다음 줄로 간다
export type ViewLink = { label: string; on: boolean; link: CaptureLinkProps }

export const ViewLinks = ({ label, views }: { label: string; views: ViewLink[] }) => (
  <nav className="view-links" aria-label={label}>
    {views.map((v) => (
      <Link key={v.label} {...v.link} className="view-links__one" aria-current={v.on ? 'page' : undefined}>
        {v.label}
      </Link>
    ))}
  </nav>
)
