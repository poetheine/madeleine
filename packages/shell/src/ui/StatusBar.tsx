import type { ReactNode } from 'react'

// 상태바 (VS Code 맨 아래 줄, plan-shell-package.md 3-5 #30): 화면 폭 전체 · 검은 바탕.
// 틀만 — 칸의 내용은 쓰는 앱이 준다 (Madeleine은 페르소나 정의의 StatusItems · statusEnd):
// - items: 왼쪽 칸들 (status-bar__item 요소들을 앱이 그대로 준다)
// - note: 화면이 띄울 한 줄 알림 (role="note", 넘치면 말줄임 — 글 전체는 title로)
// - marks: 알림 뒤에 붙는 앱의 표시 (Madeleine은 개발 사이트의 "개발 43722")
// - end: 오른쪽 끝 값 — 비어도 자리는 늘 있다
// - last: 끝 값보다 더 오른쪽, 화면 오른쪽 끝에 붙는 칸들 (앱이 그대로 준다)
// label: 접근성 이름 (기본 "상태바"). 모양은 shell.css의 .status-bar
export type StatusBarProps = { items?: ReactNode; note?: string; marks?: ReactNode; end?: ReactNode; last?: ReactNode; label?: string }

export function StatusBar({ items, note, marks, end, last, label = '상태바' }: StatusBarProps) {
  return (
    <footer className="status-bar" aria-label={label}>
      {items}
      {note && (
        <span className="status-bar__item status-bar__note" role="note" title={note}>
          {note}
        </span>
      )}
      {marks}
      <span className="status-bar__item status-bar__end">{end}</span>
      {last}
    </footer>
  )
}
