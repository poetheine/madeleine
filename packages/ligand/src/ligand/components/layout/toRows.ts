import type { FieldSchema } from '../../types'

// Convert flat field list into row groups.
// Fields with `span >= 2` always get their own row.
export type FieldRow = { fields: FieldSchema[]; isSingle: boolean }

export function toRows(fields: FieldSchema[]): FieldRow[] {
  const rows: FieldRow[] = []
  let i = 0
  while (i < fields.length) {
    const field = fields[i]
    const isFullSpan = (field.span ?? 1) >= 2
    if (isFullSpan) {
      rows.push({ fields: [field], isSingle: true })
      i++
    } else if (i + 1 < fields.length && (fields[i + 1].span ?? 1) < 2) {
      rows.push({ fields: [field, fields[i + 1]], isSingle: false })
      i += 2
    } else {
      rows.push({ fields: [field], isSingle: true })
      i++
    }
  }
  return rows
}
