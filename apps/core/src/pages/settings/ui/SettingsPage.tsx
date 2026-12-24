import { useCallback, useState, type ComponentType } from 'react'
import { useLocation } from 'react-router'
import { LabelSettings } from '@/widgets/label-settings'
import './settings.css'

// 레이블 다음의 칸: 그 기능의 묶음이 준다 (app/parts — 이상한 일 · 릴레이 판올림). id = 목차의 #고리이자 칸의 id
export type SettingsSection = { id: string; label: string; Section: ComponentType }

// 설정 페이지 (docs/plan/plan-labels.md 7절 — 정한 것 3, 이슈 #89): <앞머리>/settings, 어느 페르소나에서 열어도 같은 화면 (휴지통과 같은 길)
// 목차 셋: 레이블 · 이상한 일(이슈 #223) · 릴레이 판올림(안내를 여는 고리 — 이슈 #136). #76의 설정 선언 · 범위 · JSON 보기는 여기에 없다 — #76이 오면 목차에 묶음이 더해지고 "레이블"은 한 칸으로 남는다
export function SettingsPage({ sections = [] }: { sections?: readonly SettingsSection[] }) {
  const [count, setCount] = useState<number | null>(null)
  const { hash } = useLocation()
  const onCount = useCallback((n: number) => setCount(n), [])
  const at = sections.find((s) => hash === `#${s.id}`)
  return (
    <div className="page settings">
      <header className="page__head">
        <h2>설정</h2>
      </header>
      <div className="settings__body">
        <nav className="settings__toc" aria-label="설정 목차">
          <ul>
            <li>
              <a className="settings__toc-item" aria-current={!at || undefined} href="#labels">
                레이블 {count !== null && <span className="muted">{count}</span>}
              </a>
            </li>
            {sections.map((s) => (
              <li key={s.id}>
                <a className="settings__toc-item" aria-current={at === s || undefined} href={`#${s.id}`}>
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="settings__parts">
          <LabelSettings onCount={onCount} />
          {sections.map(({ id, Section }) => (
            <Section key={id} />
          ))}
        </div>
      </div>
    </div>
  )
}
