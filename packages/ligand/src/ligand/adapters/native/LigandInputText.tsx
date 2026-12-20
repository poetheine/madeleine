import type { CellProps, TextFieldSchema } from '../../types'

export function LigandInputText({ schema, value, onChange }: CellProps<TextFieldSchema, string>) {
  return (
    <input
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      type="text"
      placeholder={schema.placeholder}
      disabled={schema.disabled}
      readOnly={schema.readonly}
      required={schema.required}
      aria-label={schema.label}
      className="ligand-input"
    />
  )
}
