import type { CellProps, NumberFieldSchema } from '../../types'

export function LigandInputNumber({ schema, value, onChange }: CellProps<NumberFieldSchema, number | null>) {
  return (
    <input
      value={value ?? ''}
      // An emptied (or not-yet-numeric) input reports '' -> `null` (PORTING 7-1).
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      type="number"
      min={schema.min}
      max={schema.max}
      step={schema.maxFractionDigits ? 10 ** -schema.maxFractionDigits : undefined}
      placeholder={schema.placeholder}
      disabled={schema.disabled}
      readOnly={schema.readonly}
      required={schema.required}
      aria-label={schema.label}
      className="ligand-input"
    />
  )
}
