import { Suspense } from 'react'
import type { ComponentType, CSSProperties } from 'react'
import { useLigandAdapter } from '../../context/LigandAdapterContext'
import { TEXTAREA_ROWS } from '../../types'
import type { CellProps, FieldSchema, LigandMode } from '../../types'
import { displayValue } from './displayValue'
import './LigandResolver.css'

export interface LigandResolverProps {
  schema: FieldSchema
  mode?: LigandMode
  value: unknown
  onChange: (next: unknown) => void
}

// An empty text is shown as "-" too, so an empty field keeps its place in view mode (gliam).
const shown = (schema: FieldSchema, value: unknown) => displayValue(schema, value) || '-'

// The invisible sheet that fixes the height of a field, the same in view and edit (LigandResolver.css).
// Its text lives in attributes, so it is not read, searched or copied.
function FieldSize({ schema, value }: { schema: FieldSchema; value: unknown }) {
  if (schema.type === 'radio-group' || schema.type === 'checkbox-group') {
    // Old values outside the options are shown beside them while editing (@madeleine/ui-vaadin OldValues).
    const old = [value ?? []].flat().filter((v) => v !== '' && !schema.options.some((o) => o.value === v))
    return (
      <div className="lig-field-size lig-field-size--options" aria-hidden="true">
        {schema.options.map((o) => (
          <span key={o.value} className="lig-field-size__option" data-text={o.label} />
        ))}
        {old.length > 0 && <span className="lig-field-size__option" data-text={old.join(', ')} />}
      </div>
    )
  }
  const rows = schema.type === 'textarea' ? (schema.rows ?? TEXTAREA_ROWS) : 1
  // The zero-width space keeps a trailing empty line.
  return (
    <div
      className="lig-field-size"
      aria-hidden="true"
      data-text={`${shown(schema, value)}\u200b`}
      style={{ '--lig-rows': rows } as CSSProperties}
    />
  )
}

export function LigandResolver({ schema, mode, value, onChange }: LigandResolverProps) {
  const adapter = useLigandAdapter()
  // `CellMap` pairs each type with its own schema/value; indexing by a union
  // type loses that pairing, so the cell is widened here, at the one lookup.
  const Cell = adapter.cells[schema.type] as ComponentType<CellProps<FieldSchema, unknown>>
  return (
    <div className={`lig-field lig-field--${schema.type}`}>
      <FieldSize schema={schema} value={value} />
      {mode === 'view' ? (
        // View mode: display value only
        <div className="lig-field-view">{schema.viewText?.(value) || shown(schema, value)}</div>
      ) : (
        // Edit mode: render input component.
        <Suspense fallback={null}>
          <Cell schema={schema} value={value} onChange={onChange} />
        </Suspense>
      )}
    </div>
  )
}
