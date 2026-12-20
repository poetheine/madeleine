import type { CellProps, RadioGroupFieldSchema } from '../../types'
import './LigandRadioGroup.css'

export function LigandRadioGroup({ schema, value, onChange }: CellProps<RadioGroupFieldSchema, string | number>) {
  return (
    <div className="ligand-radio-group" role="radiogroup" aria-label={schema.label}>
      {schema.options.map(option => (
        <label key={option.value} className="ligand-radio-group__item">
          <input
            checked={value === option.value}
            type="radio"
            name={`radio-${schema.key}`}
            value={option.value}
            disabled={schema.disabled}
            required={schema.required}
            onChange={() => onChange(option.value)}
            className="ligand-radio-group__input"
          />
          <span className="ligand-radio-group__label">{option.label}</span>
        </label>
      ))}
    </div>
  )
}
