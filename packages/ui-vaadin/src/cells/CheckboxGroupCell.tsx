import { Boundary } from '../Boundary.tsx'
import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { Checkbox } from '@vaadin/react-components/Checkbox.js'
import { CheckboxGroup } from '@vaadin/react-components/CheckboxGroup.js'
import type { CellProps, CheckboxGroupFieldSchema } from '@madeleine/ligand'
import { OldValues, tagOf } from './options.tsx'

// value-changed는 우리가 값을 넣을 때도 온다 → 지금 값과 다를 때만 알린다.
// 선택지에 없는 옛 값은 그대로 두고, 새로 고른 것은 뒤에 붙인다 (native · primeui와 같은 차례)
export function CheckboxGroupCell({ schema, value, onChange }: CellProps<CheckboxGroupFieldSchema, (string | number)[]>) {
  const now = value ?? []
  const options = schema.options.map((o) => o.value)
  // 값이 먼저 들어가고 듣는 함수가 나중에 바뀐다 → 앞 그림의 함수가 불려도 지금 값과 견주게 한다.
  // flushSync: React가 모르는 사건이라 늦게 그린다 → 누르고 바로 저장하면 앞 값이 나간다
  const latest = useRef({ now, options })
  latest.current = { now, options }
  return (
    <Boundary kind="cell-group">
      <CheckboxGroup
        theme="horizontal"
        value={now.map(tagOf)}
        onValueChanged={(e) => {
          const { now, options } = latest.current
          const checked = (v: string | number) => e.detail.value.includes(tagOf(v))
          const next = [...now.filter((v) => !options.includes(v) || checked(v)), ...options.filter((v) => checked(v) && !now.includes(v))]
          if (next.length !== now.length || next.some((v) => !now.includes(v))) flushSync(() => onChange(next))
        }}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        accessibleName={schema.label}
      >
        {schema.options.map((o) => (
          <Checkbox key={tagOf(o.value)} value={tagOf(o.value)} label={o.label} />
        ))}
      </CheckboxGroup>
      <OldValues values={now.filter((v) => !options.includes(v))} />
    </Boundary>
  )
}
