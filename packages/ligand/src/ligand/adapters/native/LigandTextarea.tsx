import { TEXTAREA_ROWS, type CellProps, type TextareaFieldSchema } from '../../types'

export function LigandTextarea({ schema, value, onChange }: CellProps<TextareaFieldSchema, string>) {
  return (
    <textarea
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      rows={schema.rows ?? TEXTAREA_ROWS}
      placeholder={schema.placeholder}
      disabled={schema.disabled}
      readOnly={schema.readonly}
      required={schema.required}
      aria-label={schema.label}
      className="ligand-textarea"
    />
  )
}
