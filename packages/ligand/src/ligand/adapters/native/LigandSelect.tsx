import { useLayoutEffect, useRef } from 'react'
import type { CellProps, SelectFieldSchema } from '../../types'

export function LigandSelect({ schema, value, onChange }: CellProps<SelectFieldSchema, string | number>) {
  const ref = useRef<HTMLSelectElement>(null)
  const offset = schema.placeholder ? 1 : 0

  // Select the option matching `value`, or none (blank) when nothing matches,
  // like Vue's `v-model` on <select>. A controlled React <select> would fall back
  // to showing the first option instead. Values compare as strings (Vue's looseEqual),
  // so the placeholder (`value=""`) shows only when `value === ''`.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (offset && String(value) === '') {
      el.selectedIndex = 0
      return
    }
    const i = schema.options.findIndex(opt => String(opt.value) === String(value))
    el.selectedIndex = i === -1 ? -1 : i + offset
  })

  return (
    <select
      ref={ref}
      // Emit the option's own value so numbers stay numbers.
      onChange={(e) => onChange(schema.options[e.target.selectedIndex - offset].value)}
      disabled={schema.disabled}
      required={schema.required}
      aria-label={schema.label}
      className="ligand-select"
    >
      {schema.placeholder && <option value="" disabled>{schema.placeholder}</option>}
      {schema.options.map(opt => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  )
}
