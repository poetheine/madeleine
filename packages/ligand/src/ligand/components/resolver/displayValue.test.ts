import { describe, expect, it } from 'vitest'
import type { FieldSchema } from '../../types'
import { displayValue } from './displayValue'

const options = [
  { label: 'Seoul', value: 'SEL' },
  { label: 'Busan', value: 2 },
]
const select: FieldSchema = { key: 'city', label: 'City', type: 'select', options }
const radio: FieldSchema = { key: 'city', label: 'City', type: 'radio-group', options }
const group: FieldSchema = { key: 'cities', label: 'Cities', type: 'checkbox-group', options }
const checkbox: FieldSchema = { key: 'agree', label: 'Agree', type: 'checkbox' }
const text: FieldSchema = { key: 'name', label: 'Name', type: 'text' }
const number: FieldSchema = { key: 'age', label: 'Age', type: 'number' }

describe('view-mode display (PORTING 5-7)', () => {
  it.each([
    ['select', select],
    ['radio-group', radio],
  ])('%s shows the option label, then the raw value, then "-"', (_type, schema) => {
    expect(displayValue(schema, 'SEL')).toBe('Seoul')
    expect(displayValue(schema, 2)).toBe('Busan')
    expect(displayValue(schema, 'XYZ')).toBe('XYZ')
    expect(displayValue(schema, undefined)).toBe('-')
    expect(displayValue(schema, null)).toBe('-')
  })

  it('checkbox-group joins labels with ", ", falling back to the raw value', () => {
    expect(displayValue(group, ['SEL', 2])).toBe('Seoul, Busan')
    expect(displayValue(group, ['SEL', 'XYZ'])).toBe('Seoul, XYZ')
  })

  it('checkbox-group shows "-" when empty or missing', () => {
    expect(displayValue(group, [])).toBe('-')
    expect(displayValue(group, undefined)).toBe('-')
  })

  it('checkbox-group drops falsy entries like the Vue version (PORTING 7-5)', () => {
    expect(displayValue(group, [0, 'SEL'])).toBe('Seoul')
  })

  it('checkbox shows "Y" / "N"', () => {
    expect(displayValue(checkbox, true)).toBe('Y')
    expect(displayValue(checkbox, false)).toBe('N')
    expect(displayValue(checkbox, undefined)).toBe('N')
  })

  it('other types show the value or "-"', () => {
    expect(displayValue(text, 'Kim')).toBe('Kim')
    expect(displayValue(text, undefined)).toBe('-')
    expect(displayValue(number, 0)).toBe('0')
  })

  it('other types keep an empty string as-is (only null/undefined become "-")', () => {
    expect(displayValue(text, '')).toBe('')
  })
})
