import { lazy } from 'react'
import type { CellMap, FieldType, LigandAdapter } from '@madeleine/ligand'

// 칸 8종을 모두 Vaadin으로. 칸마다 늦게 실린다 (native · primeui 어댑터와 같은 길).
// Provider는 두지 않는다 — 준비(통계 끄기)와 경계(Boundary)는 칸 안에 있다 (기획안 3-1절)
const LOADERS: { [T in FieldType]: () => Promise<{ default: CellMap[T] }> } = {
  text: () => import('./cells/TextCell.tsx').then((m) => ({ default: m.TextCell })),
  textarea: () => import('./cells/TextareaCell.tsx').then((m) => ({ default: m.TextareaCell })),
  number: () => import('./cells/NumberCell.tsx').then((m) => ({ default: m.NumberCell })),
  date: () => import('./cells/DateCell.tsx').then((m) => ({ default: m.DateCell })),
  select: () => import('./cells/SelectCell.tsx').then((m) => ({ default: m.SelectCell })),
  checkbox: () => import('./cells/CheckboxCell.tsx').then((m) => ({ default: m.CheckboxCell })),
  'checkbox-group': () => import('./cells/CheckboxGroupCell.tsx').then((m) => ({ default: m.CheckboxGroupCell })),
  'radio-group': () => import('./cells/RadioGroupCell.tsx').then((m) => ({ default: m.RadioGroupCell })),
}

export const adapterVaadin: LigandAdapter = {
  name: 'vaadin',
  cells: {
    text: lazy(LOADERS.text),
    textarea: lazy(LOADERS.textarea),
    number: lazy(LOADERS.number),
    date: lazy(LOADERS.date),
    select: lazy(LOADERS.select),
    checkbox: lazy(LOADERS.checkbox),
    'checkbox-group': lazy(LOADERS['checkbox-group']),
    'radio-group': lazy(LOADERS['radio-group']),
  },
}

// 쓸 칸을 다 받은 뒤에 어댑터를 준다 (docs/security/security-ui-vaadin.md VA16). 늦은 칸은 못 받으면 그리다가 화면째 무너지므로,
// 실제 화면은 이것으로 받고 못 받으면(reject) 고치기를 열지 않는다
export async function readyVaadin(types: FieldType[]): Promise<LigandAdapter> {
  const got = await Promise.all(types.map(async (type) => [type, (await LOADERS[type]()).default]))
  return { ...adapterVaadin, cells: { ...adapterVaadin.cells, ...Object.fromEntries(got) } }
}
