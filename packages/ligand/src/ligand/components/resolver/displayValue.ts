import type { FieldSchema } from '../../types'

// Mirrors Vue's `{{ }}` interpolation for non-nullish values.
function toDisplayString(value: unknown): string {
  if (value !== null && typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

// In view mode, map select-like values to their display labels.
export function displayValue(schema: FieldSchema, value: unknown): string {
  if (schema.type === 'select' || schema.type === 'radio-group') {
    const opt = schema.options.find(o => o.value === value)
    return toDisplayString(opt?.label ?? value ?? '-')
  }
  if (schema.type === 'checkbox-group') {
    const values = (value as (string | number)[] | undefined) ?? []
    const labels = values
      .map(v => schema.options.find(o => o.value === v)?.label ?? v)
      .filter(Boolean)
    return labels.length > 0 ? labels.join(', ') : '-'
  }
  if (schema.type === 'checkbox') {
    return value ? 'Y' : 'N'
  }
  return toDisplayString(value ?? '-')
}
