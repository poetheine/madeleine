import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FIELD_TYPES } from '../../types'
import type { FieldSchema, SelectFieldSchema } from '../../types'
import { LigandAdapterProvider } from '../../context/LigandAdapterContext'
import { LigandLayout } from '../../components/layout/LigandLayout'
import { adapterNative } from './native.adapter'
import { LigandCheckbox } from './LigandCheckbox'
import { LigandCheckboxGroup } from './LigandCheckboxGroup'
import { LigandDatePicker } from './LigandDatePicker'
import { LigandInputNumber } from './LigandInputNumber'
import { LigandInputText } from './LigandInputText'
import { LigandRadioGroup } from './LigandRadioGroup'
import { LigandSelect } from './LigandSelect'
import { LigandTextarea } from './LigandTextarea'

const options = [
  { label: 'One', value: 1 },
  { label: 'Two', value: 'two' },
]

describe('native adapter', () => {
  it('has a cell for every field type', () => {
    expect(adapterNative.name).toBe('native')
    expect(Object.keys(adapterNative.cells).sort()).toEqual([...FIELD_TYPES].sort())
    expect(adapterNative.Provider).toBeUndefined()
  })

  it('every cell has the field label as its accessible name (gliam)', () => {
    render(
      <>
        <LigandInputText schema={{ key: 't', label: 'Text', type: 'text' }} value="" onChange={() => {}} />
        <LigandTextarea schema={{ key: 'm', label: 'Memo', type: 'textarea' }} value="" onChange={() => {}} />
        <LigandInputNumber schema={{ key: 'n', label: 'Number', type: 'number' }} value={1} onChange={() => {}} />
        <LigandDatePicker schema={{ key: 'd', label: 'Date', type: 'date' }} value="" onChange={() => {}} />
        <LigandSelect schema={{ key: 's', label: 'Select', type: 'select', options }} value={1} onChange={() => {}} />
        <LigandCheckbox schema={{ key: 'b', label: 'Check', type: 'checkbox' }} value={false} onChange={() => {}} />
        <LigandRadioGroup schema={{ key: 'r', label: 'Radio', type: 'radio-group', options }} value={1} onChange={() => {}} />
        <LigandCheckboxGroup schema={{ key: 'c', label: 'Checks', type: 'checkbox-group', options }} value={[]} onChange={() => {}} />
      </>,
    )
    for (const name of ['Text', 'Memo', 'Number', 'Date', 'Select', 'Check', 'Radio', 'Checks']) expect(screen.getByLabelText(name)).toBeInTheDocument()
  })

  it('text: controlled string, schema attributes on the input', () => {
    const onChange = vi.fn()
    render(
      <LigandInputText
        schema={{ key: 'n', label: 'N', type: 'text', placeholder: 'name', readonly: true, required: true }}
        value={undefined}
        onChange={onChange}
      />,
    )
    const input = screen.getByPlaceholderText('name')
    expect(input).toHaveValue('')
    expect(input).toHaveAttribute('readonly')
    expect(input).toBeRequired()
    expect(input).toHaveClass('ligand-input')
    fireEvent.change(input, { target: { value: 'Kim' } })
    expect(onChange).toHaveBeenCalledWith('Kim')
  })

  it('number: emits numbers, and null when emptied (PORTING 7-1)', () => {
    const onChange = vi.fn()
    render(
      <LigandInputNumber
        schema={{ key: 'a', label: 'A', type: 'number', min: 0, max: 9 }}
        value={3}
        onChange={onChange}
      />,
    )
    const input = screen.getByRole('spinbutton')
    expect(input).toHaveValue(3)
    expect(input).toHaveAttribute('min', '0')
    expect(input).toHaveAttribute('max', '9')
    fireEvent.change(input, { target: { value: '7.5' } })
    expect(onChange).toHaveBeenLastCalledWith(7.5)
    fireEvent.change(input, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('number: shows null and undefined as an empty input', () => {
    const schema: FieldSchema & { type: 'number' } = { key: 'a', label: 'A', type: 'number' }
    const { rerender } = render(<LigandInputNumber schema={schema} value={null} onChange={() => {}} />)
    expect(screen.getByRole('spinbutton')).toHaveValue(null)
    rerender(<LigandInputNumber schema={schema} value={undefined} onChange={() => {}} />)
    expect(screen.getByRole('spinbutton')).toHaveValue(null)
  })

  describe('select', () => {
    const schema: SelectFieldSchema = { key: 's', label: 'S', type: 'select', options }

    it('emits the option value with its original type', () => {
      const onChange = vi.fn()
      render(<LigandSelect schema={schema} value={undefined} onChange={onChange} />)
      fireEvent.change(screen.getByRole('combobox'), { target: { selectedIndex: 0 } })
      expect(onChange).toHaveBeenLastCalledWith(1)
      fireEvent.change(screen.getByRole('combobox'), { target: { selectedIndex: 1 } })
      expect(onChange).toHaveBeenLastCalledWith('two')
    })

    it('selects the matching option', () => {
      render(<LigandSelect schema={schema} value="two" onChange={() => {}} />)
      expect((screen.getByRole('combobox') as HTMLSelectElement).selectedIndex).toBe(1)
    })

    it('shows nothing selected when no option matches, like Vue (not the first option)', () => {
      const { rerender } = render(<LigandSelect schema={schema} value={undefined} onChange={() => {}} />)
      expect((screen.getByRole('combobox') as HTMLSelectElement).selectedIndex).toBe(-1)
      rerender(<LigandSelect schema={schema} value="missing" onChange={() => {}} />)
      expect((screen.getByRole('combobox') as HTMLSelectElement).selectedIndex).toBe(-1)
    })

    it("placeholder shows only when the value is '' (PORTING 7-8)", () => {
      const withPlaceholder = { ...schema, placeholder: 'Pick' }
      const { rerender } = render(<LigandSelect schema={withPlaceholder} value="" onChange={() => {}} />)
      const el = screen.getByRole('combobox') as HTMLSelectElement
      expect(el.selectedIndex).toBe(0)
      expect(screen.getByRole('option', { name: 'Pick' })).toBeDisabled()
      rerender(<LigandSelect schema={withPlaceholder} value={undefined} onChange={() => {}} />)
      expect(el.selectedIndex).toBe(-1)
      rerender(<LigandSelect schema={withPlaceholder} value={1} onChange={() => {}} />)
      expect(el.selectedIndex).toBe(1)
    })

    it('with a placeholder, emits the value of the chosen option', () => {
      const onChange = vi.fn()
      render(<LigandSelect schema={{ ...schema, placeholder: 'Pick' }} value="" onChange={onChange} />)
      fireEvent.change(screen.getByRole('combobox'), { target: { selectedIndex: 2 } })
      expect(onChange).toHaveBeenLastCalledWith('two')
    })
  })

  it('checkbox: false by default, emits checked', () => {
    const onChange = vi.fn()
    render(<LigandCheckbox schema={{ key: 'c', label: 'C', type: 'checkbox' }} value={undefined} onChange={onChange} />)
    const box = screen.getByRole('checkbox')
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('radio-group: checks the strictly equal option, shares a name per field key', () => {
    const onChange = vi.fn()
    render(
      <LigandRadioGroup schema={{ key: 'r', label: 'R', type: 'radio-group', options }} value={1} onChange={onChange} />,
    )
    expect(screen.getByRole('radio', { name: 'One' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Two' })).toHaveAttribute('name', 'radio-r')
    fireEvent.click(screen.getByRole('radio', { name: 'Two' }))
    expect(onChange).toHaveBeenCalledWith('two')
  })

  it('checkbox-group: toggles into a new array without mutating the old one', () => {
    const onChange = vi.fn()
    const value = Object.freeze([1]) as (string | number)[]
    render(
      <LigandCheckboxGroup schema={{ key: 'g', label: 'G', type: 'checkbox-group', options }} value={value} onChange={onChange} />,
    )
    expect(screen.getByRole('checkbox', { name: 'One' })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Two' }))
    expect(onChange).toHaveBeenLastCalledWith([1, 'two'])
    fireEvent.click(screen.getByRole('checkbox', { name: 'One' }))
    expect(onChange).toHaveBeenLastCalledWith([])
    expect(value).toEqual([1])
  })

  it('date: passes YYYY-MM-DD through, with min/max', () => {
    const onChange = vi.fn()
    const { container } = render(
      <LigandDatePicker
        schema={{ key: 'd', label: 'D', type: 'date', minDate: '2026-01-01', maxDate: '2026-12-31' }}
        value="2026-10-23"
        onChange={onChange}
      />,
    )
    const input = container.querySelector('input[type="date"]')!
    expect(input).toHaveValue('2026-10-23')
    expect(input).toHaveAttribute('min', '2026-01-01')
    fireEvent.change(input, { target: { value: '2026-11-01' } })
    expect(onChange).toHaveBeenCalledWith('2026-11-01')
  })

  it('textarea: 3 rows by default', () => {
    const { rerender } = render(<LigandTextarea schema={{ key: 't', label: 'T', type: 'textarea' }} value="x" onChange={() => {}} />)
    expect(screen.getByRole('textbox')).toHaveAttribute('rows', '3')
    rerender(<LigandTextarea schema={{ key: 't', label: 'T', type: 'textarea', rows: 5 }} value="x" onChange={() => {}} />)
    expect(screen.getByRole('textbox')).toHaveAttribute('rows', '5')
  })

  it('works end to end inside LigandLayout with lazy cells', async () => {
    function Page() {
      const [value, setValue] = useState<Record<string, unknown>>({ age: 1 })
      return (
        <>
          <LigandLayout
            nodes={[{ type: 'block', columns: 2, fields: [{ key: 'age', label: 'Age', type: 'number' }] }]}
            value={value}
            onChange={setValue}
          />
          <output>{JSON.stringify(value)}</output>
        </>
      )
    }
    render(<LigandAdapterProvider adapter={adapterNative}><Page /></LigandAdapterProvider>)
    const input = await screen.findByRole('spinbutton')
    fireEvent.change(input, { target: { value: '' } })
    expect(screen.getByRole('status')).toHaveTextContent('{"age":null}')
  })
})
