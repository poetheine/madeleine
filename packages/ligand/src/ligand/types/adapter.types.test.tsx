import { lazy } from 'react'
import type { ComponentProps } from 'react'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { FIELD_TYPES } from './schema.types'
import type { FieldType, SelectFieldSchema } from './schema.types'
import type { CellComponent, CellMap, CellProps, FieldValue, FieldValueMap, LigandAdapter } from './adapter.types'

function TextCell({ schema, value, onChange }: CellProps<{ type: 'text'; key: string; label: string }, string>) {
  return <input aria-label={schema.label} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
}

const stub = <T extends FieldType>(): CellComponent<T> => () => null

const fullCells: CellMap = {
  text: stub(),
  number: stub(),
  select: stub(),
  checkbox: stub(),
  'radio-group': stub(),
  'checkbox-group': stub(),
  date: stub(),
  textarea: stub(),
}

describe('adapter contract', () => {
  it('has a schema-side value type for every field type', () => {
    expectTypeOf<keyof FieldValueMap>().toEqualTypeOf<FieldType>()
    expect(FIELD_TYPES).toHaveLength(8)
  })

  it('fixes the schema-side value shapes', () => {
    expectTypeOf<FieldValue<'number'>>().toEqualTypeOf<number | null>()
    expectTypeOf<FieldValue<'checkbox'>>().toEqualTypeOf<boolean>()
    expectTypeOf<FieldValue<'checkbox-group'>>().toEqualTypeOf<(string | number)[]>()
    expectTypeOf<FieldValue<'date'>>().toEqualTypeOf<string>()
  })

  it('narrows the schema passed to a cell by field type', () => {
    expectTypeOf<ComponentProps<CellComponent<'select'>>['schema']>().toEqualTypeOf<SelectFieldSchema>()
  })

  it('accepts lazy cells and an optional Provider', () => {
    const adapter: LigandAdapter = {
      name: 'test',
      cells: { ...fullCells, text: lazy(async () => ({ default: TextCell })) },
    }
    expect(adapter.Provider).toBeUndefined()
  })

  it('rejects an adapter missing a cell', () => {
    const { date: _date, ...partial } = fullCells
    // @ts-expect-error every FieldType needs a cell
    const adapter: LigandAdapter = { name: 'partial', cells: partial }
    expect(Object.keys(adapter.cells)).not.toContain('date')
  })

  it('rejects a cell whose value type does not match its field type', () => {
    const wrong: CellComponent<'checkbox'> = stub<'checkbox'>()
    // @ts-expect-error a checkbox cell cannot fill the number slot
    const cells: CellMap = { ...fullCells, number: wrong }
    expect(cells.number).toBe(wrong)
  })
})
