import { Boundary } from '../Boundary.tsx'
import { Checkbox, type CheckboxElement } from '@vaadin/react-components/Checkbox.js'
import type { CellProps, CheckboxFieldSchema } from '@madeleine/ligand'

export function CheckboxCell({ schema, value, onChange }: CellProps<CheckboxFieldSchema, boolean>) {
  return (
    <Boundary kind="check">
      <Checkbox
        checked={value ?? false}
        onChange={(e) => onChange((e.currentTarget as CheckboxElement).checked)}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        accessibleName={schema.label}
      />
    </Boundary>
  )
}
