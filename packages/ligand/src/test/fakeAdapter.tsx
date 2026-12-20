import { FIELD_TYPES } from '../ligand/types'
import type { CellMap, CellProps, FieldSchema, FieldType, LigandAdapter } from '../ligand/types'

// A cell that shows what it received and reports changes as raw strings.
function FakeCell({ schema, value, onChange }: CellProps<FieldSchema, unknown>) {
  return (
    <input
      aria-label={schema.label}
      data-cell={schema.type}
      value={value === undefined ? '' : JSON.stringify(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

// Test adapter with one plain cell per field type (no external package).
export function createFakeAdapter(overrides: Partial<LigandAdapter> = {}): LigandAdapter {
  const cells = Object.fromEntries(FIELD_TYPES.map((t: FieldType) => [t, FakeCell])) as unknown as CellMap
  return { name: 'fake', cells, ...overrides }
}
