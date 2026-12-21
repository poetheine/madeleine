import './statistics-off.ts'
import { Tabs } from '@vaadin/react-components/Tabs.js'
import { Tab } from '@vaadin/react-components/Tab.js'
import type { ReactNode } from 'react'
import './tabs.css'

// Vaadin Tabs의 입구 (docs/security/security-vaadin-grid.md 7절 조건 ① ~ ⑤, 이슈 #201). 앱은 이 파일을 import()로 늦게 부른다 — 첫 묶음에 들지 않게 (정할 것 2 (ㄱ)).
// 위의 import 차례가 뜻이다: 통계를 끄는 줄이 Tabs의 등록보다 먼저 (VA20 · VA22). TabSheet는 부르지 않는다.
// 탭 이름은 React 자식(글 노드)으로, 이름표(aria-label)는 고정 낱말로 (조건 ③). 탭 안의 고리는 앱이 준다 — 앱 안 주소만 (조건 ⑤).
// 탭 안에 고리가 있으면 Vaadin이 Enter · Space에 그 고리를 누른다(vaadin-tab의 _onKeyUp) — 주소가 바뀌는 길은 고리 하나다

export type TabDef = { key: string; content: ReactNode } // key = 고정 낱말 (주소에 실을 때도 이것만 — 조건 ④)

type Props = {
  label: string // 고정 낱말
  tabs: TabDef[]
  selected: number // 고른 탭의 차례 (-1 = 없음)
  className?: string
}

export function TabsVaadin({ label, tabs, selected, className }: Props) {
  return (
    <Tabs className={className} aria-label={label} selected={selected}>
      {tabs.map((t) => (
        <Tab key={t.key} data-tab={t.key}>
          {t.content}
        </Tab>
      ))}
    </Tabs>
  )
}
