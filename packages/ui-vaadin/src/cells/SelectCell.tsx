import { Boundary } from '../Boundary.tsx'
import { Select, type SelectElement } from '@vaadin/react-components/Select.js'
import type { CellProps, SelectFieldSchema } from '@madeleine/ligand'
import { isEmpty, tagOf } from './options.tsx'

// 선택지에 없는 옛 값은 자리 글로 보인다 — 고를 수 있는 선택지로 만들지 않는다
export function SelectCell({ schema, value, onChange }: CellProps<SelectFieldSchema, string | number>) {
  const known = schema.options.some((o) => o.value === value)
  const old = !known && !isEmpty(value)
  return (
    <Boundary kind="cell">
      <Select
        items={schema.options.map((o) => ({ label: o.label, value: tagOf(o.value) }))}
        value={known ? tagOf(value!) : ''}
        onChange={(e) => {
          const picked = schema.options.find((o) => tagOf(o.value) === (e.target as SelectElement).value)
          if (picked) onChange(picked.value)
        }}
        placeholder={old ? String(value) : schema.placeholder}
        className={old ? 'ui-vaadin-old-shown' : undefined}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        manualValidation // TextCell과 같은 까닭
        accessibleName={schema.label}
      />
    </Boundary>
  )
}
