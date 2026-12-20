import { Boundary } from '../Boundary.tsx'
import { TextField } from '@vaadin/react-components/TextField.js'
import type { CellProps, TextFieldSchema } from '@madeleine/ligand'
import { typed } from './typed.ts'

// 값은 사람이 친 때(input)만 알린다 — value-changed는 우리가 값을 넣을 때도 와서 되울린다
export function TextCell({ schema, value, onChange }: CellProps<TextFieldSchema, string>) {
  return (
    <Boundary kind="cell">
      <TextField
        value={value ?? ''}
        onInput={(e) => onChange(typed(e))}
        placeholder={schema.placeholder}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        manualValidation // 꼭 적을 칸을 비우고 떠나도 까닭 없는 빨간 테두리를 두지 않는다 — 까닭은 저장할 때 서버가 준다
        accessibleName={schema.label}
      />
    </Boundary>
  )
}
