import type { CellProps, CheckboxFieldSchema } from '../../types'

export function LigandCheckbox({ schema, value, onChange }: CellProps<CheckboxFieldSchema, boolean>) {
  return (
    <input
      checked={value ?? false}
      onChange={(e) => onChange(e.target.checked)}
      type="checkbox"
      disabled={schema.disabled}
      required={schema.required}
      aria-label={schema.label}
      className="ligand-checkbox"
    />
  )
}
