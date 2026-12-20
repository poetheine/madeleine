import type { FieldSchema, FieldType } from '@madeleine/ligand'
import { createElement as h, Suspense, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'

// 실제 화면과 같은 길로 칸 여덟을 띄운 작은 페이지: 어댑터를 늦게 부르고, 다 받은 뒤 그린다. 글은 모두 지어낸 "남의 글"
const HOSTILE = '<img src=x onerror="window.__x=1"><b>굵게</b>'
// 줄을 통째로 넘긴 흉내: label · value 말고 딸려 온 칸은 어댑터가 버려야 한다
const options = [
  { label: `${HOSTILE} 하나`, value: 'a', component: 'img', className: 'x' },
  { label: `${HOSTILE} 둘`, value: 'b', component: 'img', renderer: () => undefined },
]
const VALUES: Record<FieldType, unknown> = { text: HOSTILE, textarea: HOSTILE, number: 3, date: '2026-01-02', select: 'a', checkbox: true, 'checkbox-group': ['a'], 'radio-group': 'a' }
const TYPES = Object.keys(VALUES) as FieldType[]
const given: Record<string, unknown> = {}
Object.assign(window, { __given: given })

const { readyVaadin } = await import('../../src/index.ts')
const { cells } = await readyVaadin(TYPES)

function Cell({ type }: { type: FieldType }) {
  const [value, setValue] = useState(VALUES[type])
  const Any = cells[type] as unknown as ComponentType<{ schema: FieldSchema; value: unknown; onChange: (v: unknown) => void }>
  const onChange = (next: unknown) => (setValue(next), (given[type] = next))
  return h(Any, { schema: { key: type, type, label: HOSTILE, placeholder: HOSTILE, options } as unknown as FieldSchema, value, onChange })
}
createRoot(document.getElementById('root')!).render(h(Suspense, null, TYPES.map((type) => h(Cell, { key: type, type }))))
