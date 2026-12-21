import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'

// Grid · Tabs 입구를 앱처럼 import()로 늦게 받아 그린다 (docs/security/security-vaadin-grid.md 6-3 8 · 7절 ②). 글은 지어낸 "남의 글"
const HOSTILE = '<img src=x onerror="window.__x=1"><b>굵게</b>'
type Item = { id: number; text: string }
const Cell = ({ item }: { item: Item }) => h('span', { 'data-cell': '' }, item.text)
const [grid, tabs] = await Promise.all([import('../../src/grid.tsx'), import('../../src/tabs.tsx')])
createRoot(document.getElementById('root')!).render(
  h(
    'div',
    null,
    h(tabs.TabsVaadin, { label: '시험 탭', selected: 0, tabs: [{ key: 'a', content: '하나' }, { key: 'b', content: HOSTILE }] }),
    h(grid.GridVaadin<Item>, { label: '시험 표', items: [{ id: 1, text: HOSTILE }, { id: 2, text: '둘째' }], columns: [{ key: 'text', header: '글', cell: Cell }], allRowsVisible: true }),
  ),
)
