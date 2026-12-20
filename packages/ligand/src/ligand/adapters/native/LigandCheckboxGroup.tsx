import type { CellProps, CheckboxGroupFieldSchema } from '../../types'
import './LigandCheckboxGroup.css'

export function LigandCheckboxGroup({ schema, value, onChange }: CellProps<CheckboxGroupFieldSchema, (string | number)[]>) {
  const arr = value ?? []

  function toggle(optionValue: string | number) {
    if (arr.includes(optionValue)) {
      onChange(arr.filter(v => v !== optionValue))
    } else {
      onChange([...arr, optionValue])
    }
  }

  return (
    <div className="ligand-checkbox-group" role="group" aria-label={schema.label}>
      {schema.options.map(option => (
        <label key={option.value} className="ligand-checkbox-group__item">
          <input
            checked={arr.includes(option.value)}
            type="checkbox"
            disabled={schema.disabled}
            required={schema.required}
            onChange={() => toggle(option.value)}
            className="ligand-checkbox-group__input"
          />
          <span className="ligand-checkbox-group__label">{option.label}</span>
        </label>
      ))}
    </div>
  )
}
