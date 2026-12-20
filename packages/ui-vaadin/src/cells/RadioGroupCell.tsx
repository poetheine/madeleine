import { Boundary } from '../Boundary.tsx'
import { RadioButton } from '@vaadin/react-components/RadioButton.js'
import { RadioGroup } from '@vaadin/react-components/RadioGroup.js'
import type { CellProps, RadioGroupFieldSchema } from '@madeleine/ligand'
import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { isEmpty, OldValues, tagOf } from './options.tsx'

// 없는 값은 Vaadin에 주지 않는다 — 주면 그 값이 콘솔 경고에 찍힌다 (docs/security/security-ui-vaadin.md 10-5절)
export function RadioGroupCell({ schema, value, onChange }: CellProps<RadioGroupFieldSchema, string | number>) {
  const known = schema.options.some((o) => o.value === value)
  // 값이 먼저 들어가고 듣는 함수가 나중에 바뀐다 → 앞 그림의 함수가 불려도 지금 값과 견주게 한다.
  // flushSync: React가 모르는 사건이라 늦게 그린다 → 누르고 바로 저장하면 앞 값이 나간다
  const latest = useRef({ value, options: schema.options })
  latest.current = { value, options: schema.options }
  return (
    <Boundary kind="cell-group">
      <RadioGroup
        theme="horizontal"
        value={known ? tagOf(value!) : ''}
        onValueChanged={(e) => {
          const picked = latest.current.options.find((o) => tagOf(o.value) === e.detail.value)
          if (picked && picked.value !== latest.current.value) flushSync(() => onChange(picked.value))
        }}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        accessibleName={schema.label}
      >
        {schema.options.map((o) => (
          <RadioButton key={tagOf(o.value)} value={tagOf(o.value)} label={o.label} />
        ))}
      </RadioGroup>
      <OldValues values={known || isEmpty(value) ? [] : [value!]} />
    </Boundary>
  )
}
