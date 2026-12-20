import type { Group } from '../../../entities/dashboard'

// 막대와 고리 (CSS · SVG, 설치 없음). 그림은 화면 읽기에서 빼고, 값은 늘 글자로 곁에 적는다 — 색이나 길이만으로 뜻을 전하지 않는다.
// 길이에 쓰는 값은 API가 0 ~ 100으로 거른 수뿐 (docs/security/security-book-dashboard.md BD11)
export function Bar({ percent, soft = false }: { percent: number; soft?: boolean }) {
  return (
    <span className="bm-bar" data-soft={soft || undefined} aria-hidden="true">
      <span style={{ width: `${percent}%` }} />
    </span>
  )
}

export function Ring({ percent }: { percent: number }) {
  return (
    <span className="bm-ring">
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" pathLength="100" />
        <circle className="bm-ring__on" cx="18" cy="18" r="15" pathLength="100" strokeDasharray={`${percent} 100`} />
      </svg>
      <strong>{percent}%</strong>
    </span>
  )
}

// 이름 · 막대 · 값이 한 줄씩. 해당 있는 거리가 하나도 없는 단계는 막대 없이 "해당 없음"
export function Bars({ groups, label }: { groups: Group[]; label: string }) {
  return (
    <ul className="bm-bars" aria-label={label}>
      {groups.map((g, i) => (
        <li key={i}>
          <span className="bm-bars__name">{g.name || '(이름 없음)'}</span>
          {g.progress === null ? <span className="bm-bars__none">해당 없음</span> : <Bar percent={g.progress} />}
          <span className="bm-bars__value">
            {g.progress !== null && `${g.progress}%`} <span className="muted">{g.count}개</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
