import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LigandAdapterProvider } from '../../context/LigandAdapterContext'
import type { FieldSchema, LigandBlock as LigandBlockNode, LigandMode, LigandNode } from '../../types'
import { createFakeAdapter } from '../../../test/fakeAdapter'
import type { FormData, RenderFieldMap } from './layout.types'
import { LigandBlock } from './LigandBlock'
import { LigandLayout } from './LigandLayout'
import type { LigandLayoutProps } from './LigandLayout'

const text = (key: string, extra: Partial<FieldSchema> = {}): FieldSchema =>
  ({ key, label: key, type: 'text', ...extra }) as FieldSchema
const block = (fields: FieldSchema[], extra: Partial<LigandBlockNode> = {}): LigandBlockNode =>
  ({ type: 'block', columns: 2, fields, ...extra })

function renderLayout(props: LigandLayoutProps) {
  return render(
    <LigandAdapterProvider adapter={createFakeAdapter()}>
      <LigandLayout {...props} />
    </LigandAdapterProvider>,
  )
}

// The fake cell reports raw input strings.
function type(label: string, next: string) {
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value: next } })
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.values(obj).forEach(deepFreeze)
    Object.freeze(obj)
  }
  return obj
}

// A field in edit mode renders a textbox; in view mode it renders `.lig-field-view`.
function modeOf(label: string): LigandMode {
  return screen.queryByRole('textbox', { name: label }) ? 'edit' : 'view'
}

describe('layout (PORTING 5)', () => {
  it('5-1 immutable updates: each level emits a new object with the changed key merged', () => {
    const nodes: LigandNode[] = [
      { type: 'card', children: [{ type: 'section', blocks: [block([text('name'), text('city')])] }] },
    ]
    const value = deepFreeze({ name: 'A', city: 'Seoul', other: { keep: true } })
    const onChange = vi.fn()
    renderLayout({ nodes, value, onChange })

    type('name', 'B')

    const next = onChange.mock.calls[0][0] as FormData
    expect(next).toEqual({ name: 'B', city: 'Seoul', other: { keep: true } })
    expect(next).not.toBe(value)
    expect(value.name).toBe('A')
  })

  it('5-1 immutable updates: a controlled owner sees each change', () => {
    const nodes: LigandNode[] = [block([text('name')])]
    function Owner() {
      const [value, setValue] = useState<FormData>({ name: 'A' })
      return (
        <>
          <LigandLayout nodes={nodes} value={value} onChange={setValue} />
          <output>{JSON.stringify(value)}</output>
        </>
      )
    }
    render(<LigandAdapterProvider adapter={createFakeAdapter()}><Owner /></LigandAdapterProvider>)
    type('name', 'B')
    expect(screen.getByRole('status')).toHaveTextContent('{"name":"B"}')
  })

  it('5-2 card key scoping: a keyed card reads and writes formData[key], merged', () => {
    const nodes: LigandNode[] = [
      { type: 'card', key: 'address', children: [block([text('city'), text('zip')])] },
    ]
    const value = deepFreeze({ title: 'T', address: { city: 'Seoul', zip: '01' } })
    const onChange = vi.fn()
    renderLayout({ nodes, value, onChange })

    expect(screen.getByRole('textbox', { name: 'city' })).toHaveValue('"Seoul"')
    type('city', 'Busan')
    expect(onChange).toHaveBeenLastCalledWith({ title: 'T', address: { city: 'Busan', zip: '01' } })
  })

  it('5-2 card key scoping: a keyed card starts from {} when formData[key] is missing', () => {
    const nodes: LigandNode[] = [{ type: 'card', key: 'address', children: [text('city')] }]
    const onChange = vi.fn()
    renderLayout({ nodes, value: { title: 'T' }, onChange })
    type('city', 'Busan')
    expect(onChange).toHaveBeenLastCalledWith({ title: 'T', address: { city: 'Busan' } })
  })

  it('5-2 card key scoping: nested keyed cards nest the data', () => {
    const nodes: LigandNode[] = [
      { type: 'card', key: 'a', children: [{ type: 'card', key: 'b', children: [text('x')] }] },
    ]
    const onChange = vi.fn()
    renderLayout({ nodes, value: { a: { b: { x: '1', y: '2' }, z: 3 } }, onChange })
    expect(screen.getByRole('textbox', { name: 'x' })).toHaveValue('"1"')
    type('x', '9')
    expect(onChange).toHaveBeenLastCalledWith({ a: { b: { x: '9', y: '2' }, z: 3 } })
  })

  it('5-3 sub-block key scoping: a keyed sub-block reads and writes value[sub.key][field.key]', () => {
    const nodes: LigandNode[] = [
      block([text('name')], { subBlocks: [{ label: 'Contact', key: 'contact', fields: [text('phone'), text('email')] }] }),
    ]
    const value = deepFreeze({ name: 'A', contact: { phone: '010', email: 'a@x' } })
    const onChange = vi.fn()
    renderLayout({ nodes, value, onChange })

    expect(screen.getByText('Contact')).toHaveClass('ligand-block__sub-title')
    expect(screen.getByRole('textbox', { name: 'phone' })).toHaveValue('"010"')
    type('phone', '011')
    expect(onChange).toHaveBeenLastCalledWith({ name: 'A', contact: { phone: '011', email: 'a@x' } })
  })

  it('5-3 sub-block key scoping: a sub-block without key reads and writes the block level', () => {
    const nodes: LigandNode[] = [block([], { subBlocks: [{ fields: [text('phone')] }] })]
    const onChange = vi.fn()
    renderLayout({ nodes, value: { phone: '010' }, onChange })
    expect(screen.getByRole('textbox', { name: 'phone' })).toHaveValue('"010"')
    type('phone', '011')
    expect(onChange).toHaveBeenLastCalledWith({ phone: '011' })
  })

  describe('5-4 field mode precedence', () => {
    const fields = [text('locked', { mode: 'view' }), text('open'), text('listed')]

    it('block without fieldModes: field.mode, then layout mode, then edit', () => {
      renderLayout({ nodes: [block(fields)] })
      expect([modeOf('locked'), modeOf('open'), modeOf('listed')]).toEqual(['view', 'edit', 'edit'])
    })

    it('block with an empty fieldModes map behaves as without one', () => {
      renderLayout({ nodes: [block(fields)], fieldModes: {} })
      expect(modeOf('locked')).toBe('view')
    })

    it('block with fieldModes: fieldModes[key], then layout mode; field.mode is ignored', () => {
      renderLayout({ nodes: [block(fields)], mode: 'edit', fieldModes: { listed: 'view' } })
      expect([modeOf('locked'), modeOf('open'), modeOf('listed')]).toEqual(['edit', 'edit', 'view'])
    })

    it('renderer field: fieldModes[key], then layout mode; field.mode is always ignored', () => {
      renderLayout({ nodes: [text('locked', { mode: 'view' })] })
      expect(modeOf('locked')).toBe('edit')
      renderLayout({ nodes: [text('listed')], mode: 'edit', fieldModes: { listed: 'view' } })
      expect(modeOf('listed')).toBe('view')
    })

    it('layout mode reaches nested fields', () => {
      renderLayout({ nodes: [{ type: 'card', children: [block([text('a')]), text('b')] }], mode: 'view' })
      expect([modeOf('a'), modeOf('b')]).toEqual(['view', 'view'])
    })
  })

  describe('5-5 row grouping in the block', () => {
    it('renders paired rows and single rows with the single modifier', () => {
      const { container } = renderLayout({ nodes: [block([text('a'), text('b'), text('c', { span: 2 })])] })
      const rows = container.querySelectorAll('.ligand-block__row')
      expect(rows).toHaveLength(2)
      expect(rows[0]).not.toHaveClass('ligand-block__row--single')
      expect(rows[0].querySelectorAll('.ligand-block__label')).toHaveLength(2)
      expect(rows[1]).toHaveClass('ligand-block__row--single')
    })

    it('marks required labels', () => {
      renderLayout({ nodes: [block([text('a', { required: true }), text('b')])] })
      expect(screen.getByText('a')).toHaveClass('ligand-block__label--required')
      expect(screen.getByText('b')).not.toHaveClass('ligand-block__label--required')
    })
  })

  describe('5-6 block variants', () => {
    function renderBlock(b: LigandBlockNode) {
      return render(
        <LigandAdapterProvider adapter={createFakeAdapter()}>
          <LigandBlock block={b} onChange={() => {}} />
        </LigandAdapterProvider>,
      ).container.querySelector('.ligand-block') as HTMLElement
    }

    it('default variant with a 160px label width by default', () => {
      const el = renderBlock(block([text('a')], { columns: 3 }))
      expect(el).toHaveClass('ligand-block--default')
      expect(el.style.getPropertyValue('--label-width')).toBe('160px')
      expect(el.style.getPropertyValue('--ligand-columns')).toBe('3')
    })

    it('table variant; numeric labelWidth becomes px, strings pass through', () => {
      expect(renderBlock(block([text('a')], { variant: 'table', labelWidth: 120 })).style.getPropertyValue('--label-width')).toBe('120px')
      const el = renderBlock(block([text('a')], { variant: 'table', labelWidth: '30%' }))
      expect(el).toHaveClass('ligand-block--table')
      expect(el.style.getPropertyValue('--label-width')).toBe('30%')
    })

    it('variant changes styles only: same markup for default and table', () => {
      const markup = (variant: 'default' | 'table') =>
        renderBlock(block([text('a'), text('b')], { variant, label: 'Title' }))
          .innerHTML
      expect(markup('default')).toBe(markup('table'))
    })
  })

  describe('renderField (replaces named slots)', () => {
    const renderField: RenderFieldMap = {
      name: ({ value, onChange }) => (
        <button onClick={() => onChange(`${String(value)}!`)}>custom {String(value)}</button>
      ),
    }

    it('overrides a block field, forwarded through card and section', () => {
      const nodes: LigandNode[] = [{ type: 'card', children: [{ type: 'section', blocks: [block([text('name')])] }] }]
      const onChange = vi.fn()
      renderLayout({ nodes, value: { name: 'A' }, renderField, onChange })
      fireEvent.click(screen.getByRole('button', { name: 'custom A' }))
      expect(onChange).toHaveBeenLastCalledWith({ name: 'A!' })
      expect(screen.queryByRole('textbox')).toBeNull()
    })

    it('overrides a renderer field and a keyed sub-block field with scoped values', () => {
      const nodes: LigandNode[] = [
        text('name'),
        block([], { subBlocks: [{ key: 'sub', fields: [text('name')] }] }),
      ]
      const onChange = vi.fn()
      renderLayout({ nodes, value: { name: 'A', sub: { name: 'S' } }, renderField, onChange })
      expect(screen.getByRole('button', { name: 'custom A' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'custom S' }))
      expect(onChange).toHaveBeenLastCalledWith({ name: 'A', sub: { name: 'S!' } })
    })
  })

  it('layout carries the mode class, edit by default', () => {
    const { container, rerender } = renderLayout({ nodes: [] })
    expect(container.firstChild).toHaveClass('ligand-layout', 'ligand-layout--edit')
    rerender(<LigandAdapterProvider adapter={createFakeAdapter()}><LigandLayout nodes={[]} mode="view" /></LigandAdapterProvider>)
    expect(container.firstChild).toHaveClass('ligand-layout--view')
  })

  it('renders card and section titles', () => {
    renderLayout({ nodes: [{ type: 'card', title: 'Card T', children: [{ type: 'section', title: 'Sec T', blocks: [] }] }] })
    expect(screen.getByText('Card T')).toHaveClass('ligand-card__header')
    expect(screen.getByText('Sec T')).toHaveClass('ligand-section__title')
  })
})
