import { describe, expect, it } from 'vitest'
import type { FieldSchema } from '../../types'
import { toRows } from './toRows'

const f = (key: string, span?: number): FieldSchema => ({ key, label: key, type: 'text', span })
const shape = (fields: FieldSchema[]) => toRows(fields).map(r => r.fields.map(x => x.key).join('+') + (r.isSingle ? '!' : ''))

describe('row grouping (PORTING 5-5)', () => {
  it('pairs fields two per row', () => {
    expect(shape([f('a'), f('b'), f('c'), f('d')])).toEqual(['a+b', 'c+d'])
  })

  it('gives a trailing single field its own row', () => {
    expect(shape([f('a'), f('b'), f('c')])).toEqual(['a+b', 'c!'])
  })

  it('gives a field with span >= 2 its own row', () => {
    expect(shape([f('a', 2), f('b'), f('c')])).toEqual(['a!', 'b+c'])
    expect(shape([f('a', 3)])).toEqual(['a!'])
  })

  it('does not pair a field with a following full-span field', () => {
    expect(shape([f('a'), f('b', 2), f('c')])).toEqual(['a!', 'b!', 'c!'])
  })

  it('returns no rows for no fields', () => {
    expect(toRows([])).toEqual([])
  })
})
