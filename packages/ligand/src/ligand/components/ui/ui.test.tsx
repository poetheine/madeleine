import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ActionButton } from '../../types'
import { LigandDevBar } from './LigandDevBar'
import { LigandModeBar } from './LigandModeBar'
import { isVisible, LigandPageActions } from './LigandPageActions'

describe('LigandModeBar', () => {
  it('view state shows only Edit', () => {
    const onEdit = vi.fn()
    render(<LigandModeBar isEditing={false} onEdit={onEdit} />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(onEdit).toHaveBeenCalledOnce()
  })

  it('edit state shows Save and Cancel with custom labels', () => {
    const onSave = vi.fn()
    const onCancel = vi.fn()
    render(<LigandModeBar isEditing saveLabel="저장" cancelLabel="취소" onSave={onSave} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(onSave).toHaveBeenCalledOnce()
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('loading disables both buttons and shows Saving...', () => {
    render(<LigandModeBar isEditing loading saveLabel="저장" />)
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  })

  it('savingLabel replaces the loading text (gliam)', () => {
    render(<LigandModeBar isEditing loading saveLabel="저장" savingLabel="저장 중…" />)
    expect(screen.getByRole('button', { name: '저장 중…' })).toBeDisabled()
  })
})

describe('page actions (PORTING 5-9)', () => {
  const btn = (extra: Partial<ActionButton>): ActionButton => ({ type: 'save', label: 'Save', ...extra })

  it('visibility: missing visibleIn or "all" shows in every mode', () => {
    expect(isVisible(btn({}), 'view')).toBe(true)
    expect(isVisible(btn({ visibleIn: 'all' }), 'create')).toBe(true)
  })

  it('visibility: a single mode or a list shows only in those modes', () => {
    expect(isVisible(btn({ visibleIn: 'edit' }), 'edit')).toBe(true)
    expect(isVisible(btn({ visibleIn: 'edit' }), 'view')).toBe(false)
    expect(isVisible(btn({ visibleIn: ['edit', 'create'] }), 'create')).toBe(true)
    expect(isVisible(btn({ visibleIn: ['edit', 'create'] }), 'view')).toBe(false)
  })

  it('visibility: without a current mode every button shows', () => {
    expect(isVisible(btn({ visibleIn: 'edit' }), undefined)).toBe(true)
  })

  it('hidden buttons stay mounted with display: none, like v-show', () => {
    const { container } = render(<LigandPageActions mode="view" actions={[btn({ visibleIn: 'edit' })]} />)
    const button = container.querySelector('button')!
    expect(button).toHaveTextContent('Save')
    expect(button).toHaveStyle({ display: 'none' })
    expect(button).not.toBeVisible()
  })

  it('variant classes: primary / secondary (default) / danger', () => {
    render(
      <LigandPageActions
        actions={[
          { type: 'save', label: 'Save', variant: 'primary' },
          { type: 'list', label: 'List' },
          { type: 'delete', label: 'Delete', variant: 'danger' },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: 'Save' })).toHaveClass('ligand-action-btn', 'ligand-action-btn--primary')
    expect(screen.getByRole('button', { name: 'List' })).toHaveClass('ligand-action-btn--secondary')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('ligand-action-btn--danger')
  })

  it('click reports the button definition; disabled buttons do not', () => {
    const onAction = vi.fn()
    const save = btn({})
    render(<LigandPageActions actions={[save, { type: 'delete', label: 'Delete', disabled: true }]} onAction={onAction} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onAction).toHaveBeenCalledOnce()
    expect(onAction).toHaveBeenCalledWith(save)
  })
})

describe('LigandDevBar (PORTING 5-8)', () => {
  afterEach(() => {
    document.cookie = 'lig-dev-show-data=; max-age=0; path=/'
  })

  it('mode control active: mode buttons highlight, role section is inactive', () => {
    const { container } = render(<LigandDevBar devMode="edit" role="admin" activeControl="mode" />)
    const [modeSection, roleSection] = container.querySelectorAll('.lig-dev-bar__section')
    expect(modeSection).not.toHaveClass('lig-dev-bar__section--inactive')
    expect(roleSection).toHaveClass('lig-dev-bar__section--inactive')
    expect(screen.getByRole('button', { name: 'edit' })).toHaveClass('lig-dev-bar__btn--active')
    expect(screen.getByRole('button', { name: 'admin' })).not.toHaveClass('lig-dev-bar__btn--active')
    expect(container.querySelector('.lig-dev-bar__status')).toHaveTextContent('edit')
  })

  it('permission control active: role buttons highlight and the status shows the role', () => {
    const { container } = render(<LigandDevBar devMode="edit" role="editor" activeControl="permission" />)
    expect(screen.getByRole('button', { name: 'editor' })).toHaveClass('lig-dev-bar__btn--active')
    expect(screen.getByRole('button', { name: 'edit' })).not.toHaveClass('lig-dev-bar__btn--active')
    expect(container.querySelector('.lig-dev-bar__status')).toHaveTextContent('editor')
  })

  it('reports mode and role clicks', () => {
    const onSetMode = vi.fn()
    const onSetRole = vi.fn()
    render(<LigandDevBar devMode="view" role="viewer" activeControl="mode" onSetMode={onSetMode} onSetRole={onSetRole} />)
    fireEvent.click(screen.getByRole('button', { name: 'create' }))
    fireEvent.click(screen.getByRole('button', { name: 'viewer' }))
    expect(onSetMode).toHaveBeenCalledWith('create')
    expect(onSetRole).toHaveBeenCalledWith('viewer')
  })

  it('data toggle uses the shared dev state and its cookie', () => {
    render(<LigandDevBar devMode="view" role="viewer" activeControl="mode" />)
    const toggle = screen.getByRole('checkbox', { name: 'data' })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    expect(toggle).toBeChecked()
    expect(document.cookie).toContain('lig-dev-show-data=true')
  })
})
