import { lazy, useState } from 'react'
import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { LigandAdapterProvider } from '../../context/LigandAdapterContext'
import type { CellProps, FieldSchema, LigandAdapter, LigandMode, TextFieldSchema } from '../../types'
import { createFakeAdapter } from '../../../test/fakeAdapter'
import { LigandResolver } from './LigandResolver'

const text: FieldSchema = { key: 'name', label: 'Name', type: 'text' }
const select: FieldSchema = {
  key: 'city', label: 'City', type: 'select',
  options: [{ label: 'Seoul', value: 'SEL' }],
}

function renderResolver(
  props: { schema: FieldSchema; mode?: LigandMode; value: unknown; onChange?: (v: unknown) => void },
  adapter: LigandAdapter = createFakeAdapter(),
) {
  return render(
    <LigandAdapterProvider adapter={adapter}>
      <LigandResolver onChange={() => {}} {...props} />
    </LigandAdapterProvider>,
  )
}

describe('LigandResolver', () => {
  it('view mode shows the display value instead of a cell', () => {
    const { container } = renderResolver({ schema: select, mode: 'view', value: 'SEL' })
    expect(container.querySelector('.lig-field-view')).toHaveTextContent('Seoul')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  // gliam: the invisible sheet under a field is the same in view and edit, so nothing moves when the mode changes
  it.each<[string, FieldSchema, unknown]>([
    ['text', text, 'Kim'],
    ['empty text', text, ''],
    ['select', select, 'SEL'],
    ['textarea', { key: 'm', label: 'M', type: 'textarea', rows: 2 }, 'a\nb\n'],
    ['checkbox-group', { key: 'c', label: 'C', type: 'checkbox-group', options: [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }] }, [2]],
  ])('%s: the sheet that fixes the height is the same in both modes', (_name, schema, value) => {
    const sheet = (mode: LigandMode) => {
      const { container, unmount } = renderResolver({ schema, mode, value })
      const html = container.querySelector('.lig-field-size')!.outerHTML
      unmount()
      return html
    }
    expect(sheet('view')).toBe(sheet('edit'))
  })

  it('the sheet keeps a trailing empty line and at least `rows` lines, without adding text to the page', () => {
    const { container } = renderResolver({ schema: { key: 'm', label: 'M', type: 'textarea', rows: 2 }, mode: 'edit', value: 'a\n' })
    const sheet = container.querySelector<HTMLElement>('.lig-field-size')!
    expect(sheet.dataset.text).toBe('a\n\u200b')
    expect(sheet.style.getPropertyValue('--lig-rows')).toBe('2')
    expect(sheet).toHaveTextContent('')
  })

  it('view mode: an empty text is "-", and viewText replaces what is shown but not the sheet', () => {
    const view = (value: unknown, viewText?: (v: unknown) => string) => {
      const { container, unmount } = renderResolver({ schema: { ...text, viewText }, mode: 'view', value })
      const out = [container.querySelector('.lig-field-view')!.textContent, container.querySelector<HTMLElement>('.lig-field-size')!.dataset.text]
      unmount()
      return out
    }
    expect(view('')).toEqual(['-', '-\u200b'])
    expect(view('[[a]]', () => 'a')).toEqual(['a', '[[a]]\u200b'])
    expect(view('', () => '')).toEqual(['-', '-\u200b'])
  })

  it.each<LigandMode | undefined>(['edit', 'create', undefined])(
    'mode %s renders the adapter cell for the field type with the value',
    (mode) => {
      renderResolver({ schema: select, mode, value: 'SEL' })
      const cell = screen.getByRole('textbox', { name: 'City' })
      expect(cell).toHaveAttribute('data-cell', 'select')
      expect(cell).toHaveValue('"SEL"')
    },
  )

  it('passes cell changes up through onChange without storing them', async () => {
    const onChange = vi.fn()
    renderResolver({ schema: text, mode: 'edit', value: undefined, onChange })
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'K')
    expect(onChange).toHaveBeenCalledWith('K')
    // Controlled: the parent did not update `value`, so the cell still shows nothing.
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('')
  })

  it('reflects the new value once the owner of the state updates it', async () => {
    function Owner() {
      const [value, setValue] = useState<unknown>('A')
      return <LigandResolver schema={text} mode="edit" value={value} onChange={setValue} />
    }
    render(<LigandAdapterProvider adapter={createFakeAdapter()}><Owner /></LigandAdapterProvider>)
    const cell = screen.getByRole('textbox', { name: 'Name' })
    await userEvent.clear(cell)
    expect(cell).toHaveValue('""')
  })

  it('renders a lazy cell once it has loaded', async () => {
    function LoadedCell({ schema }: CellProps<TextFieldSchema, string>) {
      return <span>loaded {schema.label}</span>
    }
    const base = createFakeAdapter()
    const adapter = createFakeAdapter({
      cells: { ...base.cells, text: lazy(async () => ({ default: LoadedCell })) },
    })
    renderResolver({ schema: text, mode: 'edit', value: '' }, adapter)
    expect(await screen.findByText('loaded Name')).toBeInTheDocument()
  })

  it('wraps the app in the adapter Provider when it has one', () => {
    function Provider({ children }: { children: ReactNode }) {
      return <div data-testid="adapter-provider">{children}</div>
    }
    renderResolver({ schema: text, mode: 'edit', value: '' }, createFakeAdapter({ Provider }))
    expect(screen.getByTestId('adapter-provider')).toContainElement(screen.getByRole('textbox'))
  })

  it('fails with a clear error outside LigandAdapterProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<LigandResolver schema={text} value="" onChange={() => {}} />))
      .toThrow(/LigandAdapterProvider/)
    vi.restoreAllMocks()
  })
})
