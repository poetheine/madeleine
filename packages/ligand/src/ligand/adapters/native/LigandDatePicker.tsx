import type { CellProps, DateFieldSchema } from '../../types'

export function LigandDatePicker({ schema, value, onChange }: CellProps<DateFieldSchema, string>) {
  return (
    <input
      // <input type="date"> already speaks `YYYY-MM-DD`; no conversion needed.
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      type="date"
      min={schema.minDate}
      max={schema.maxDate}
      disabled={schema.disabled}
      readOnly={schema.readonly}
      required={schema.required}
      aria-label={schema.label}
      className="ligand-input"
    />
  )
}
