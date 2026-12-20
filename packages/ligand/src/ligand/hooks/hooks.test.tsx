import { useState } from 'react'
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LigandRole } from './useLigandPermission'
import { useLigandDevControl } from './useLigandDevControl'
import { useLigandDevMode } from './useLigandDevMode'
import { useLigandMode } from './useLigandMode'
import { useLigandPermission } from './useLigandPermission'

const permissions: Record<string, LigandRole[]> = {
  name: ['admin', 'editor'],
  grade: ['admin'],
}

function clearCookies() {
  document.cookie.split('; ').filter(Boolean).forEach(c => {
    document.cookie = `${c.split('=')[0]}=; max-age=0; path=/`
  })
}

describe('useLigandMode', () => {
  function useHarness(initial: Record<string, unknown>, options?: Parameters<typeof useLigandMode>[2]) {
    const [value, setValue] = useState(initial)
    return { value, setValue, ...useLigandMode(value, setValue, options) }
  }

  it('starts in view by default, or in initialMode', () => {
    expect(renderHook(() => useHarness({})).result.current.mode).toBe('view')
    expect(renderHook(() => useHarness({}, { initialMode: 'edit' })).result.current.isEditing).toBe(true)
  })

  it('cancel restores the snapshot taken at startEdit as a new object', () => {
    const onCancel = vi.fn()
    const { result } = renderHook(() => useHarness({ name: 'A', nested: { x: 1 } }, { onCancel }))
    act(() => result.current.startEdit())
    expect(result.current.mode).toBe('edit')
    const edited = { name: 'B', extra: true }
    act(() => result.current.setValue(edited))
    act(() => result.current.cancel())
    expect(result.current.value).toEqual({ name: 'A', nested: { x: 1 } })
    expect(result.current.value).not.toBe(edited)
    expect(result.current.mode).toBe('view')
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('cancel without startEdit restores the empty snapshot, like the Vue version', () => {
    const { result } = renderHook(() => useHarness({ name: 'A' }, { initialMode: 'edit' }))
    act(() => result.current.cancel())
    expect(result.current.value).toEqual({})
  })

  it('save awaits onSave with the current data, then switches to view', async () => {
    let resolve!: () => void
    const onSave = vi.fn(() => new Promise<void>(r => { resolve = r }))
    const { result } = renderHook(() => useHarness({ name: 'A' }, { initialMode: 'edit', onSave }))
    let saving!: Promise<void>
    act(() => { saving = result.current.save() })
    expect(onSave).toHaveBeenCalledWith({ name: 'A' })
    expect(result.current.mode).toBe('edit')
    await act(async () => { resolve(); await saving })
    expect(result.current.mode).toBe('view')
  })
})

describe('useLigandDevMode', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('dev bar flag is on only with ?mode=dev (PORTING 5-8)', () => {
    expect(renderHook(() => useLigandDevMode()).result.current.isDevMode).toBe(false)
    window.history.replaceState(null, '', '/?mode=other')
    expect(renderHook(() => useLigandDevMode()).result.current.isDevMode).toBe(false)
    window.history.replaceState(null, '', '/?a=1&mode=dev')
    expect(renderHook(() => useLigandDevMode()).result.current.isDevMode).toBe(true)
  })

  it('starts in create, and create maps to the edit layout mode', () => {
    const { result } = renderHook(() => useLigandDevMode())
    expect(result.current.mode).toBe('create')
    expect(result.current.ligandMode).toBe('edit')
  })

  it('runs the enter hook before switching mode', async () => {
    const order: string[] = []
    const { result } = renderHook(() =>
      useLigandDevMode('create', {
        onEnterCreate: () => { order.push('create') },
        onEnterEdit: async () => { order.push('edit') },
        onEnterView: async () => { order.push('view') },
      }),
    )
    await act(() => result.current.toView())
    expect(result.current.mode).toBe('view')
    expect(result.current.ligandMode).toBe('view')
    await act(() => result.current.toEdit())
    expect(result.current.mode).toBe('edit')
    await act(() => result.current.toCreate())
    expect(result.current.mode).toBe('create')
    expect(order).toEqual(['view', 'edit', 'create'])
  })
})

describe('useLigandPermission (PORTING 5-8 roles)', () => {
  it('viewer (default) views every listed field and the layout', () => {
    const { result } = renderHook(() => useLigandPermission(permissions))
    expect(result.current.role).toBe('viewer')
    expect(result.current.fieldModes).toEqual({ name: 'view', grade: 'view' })
    expect(result.current.layoutMode).toBe('view')
  })

  it('admin edits every field', () => {
    const { result } = renderHook(() => useLigandPermission(permissions))
    act(() => result.current.setRole('admin'))
    expect(result.current.fieldModes).toEqual({ name: 'edit', grade: 'edit' })
    expect(result.current.getFieldMode('unlisted')).toBe('edit')
    expect(result.current.layoutMode).toBe('edit')
  })

  it('editor edits only fields whose map lists editor', () => {
    const { result } = renderHook(() => useLigandPermission(permissions))
    act(() => result.current.setRole('editor'))
    expect(result.current.fieldModes).toEqual({ name: 'edit', grade: 'view' })
    expect(result.current.getFieldMode('unlisted')).toBe('view')
    expect(result.current.layoutMode).toBe('edit')
  })
})

describe('useLigandDevControl (PORTING 5-8)', () => {
  it('starts with mode control active in view', () => {
    const { result } = renderHook(() => useLigandDevControl(permissions))
    expect(result.current).toMatchObject({
      activeControl: 'mode', devMode: 'view', role: 'viewer',
      isModeActive: true, isPermissionActive: false,
      activeLayoutMode: 'view', activeFieldModes: {},
    })
  })

  it('setRole activates permission control and its field modes', () => {
    const { result } = renderHook(() => useLigandDevControl(permissions))
    act(() => result.current.setRole('editor'))
    expect(result.current.isPermissionActive).toBe(true)
    expect(result.current.isModeActive).toBe(false)
    expect(result.current.activeLayoutMode).toBe('edit')
    expect(result.current.activeFieldModes).toEqual({ name: 'edit', grade: 'view' })
  })

  it('mode and permission control are mutually exclusive', () => {
    const { result } = renderHook(() => useLigandDevControl(permissions))
    act(() => result.current.setRole('admin'))
    act(() => result.current.setDevMode('create'))
    expect(result.current.activeControl).toBe('mode')
    expect(result.current.activeLayoutMode).toBe('edit')
    // Permission map is dropped while mode control is active; the chosen role is kept.
    expect(result.current.activeFieldModes).toEqual({})
    expect(result.current.role).toBe('admin')
    act(() => result.current.setDevMode('view'))
    expect(result.current.activeLayoutMode).toBe('view')
  })
})

describe('useLigandDevState (PORTING 5-8 show dev data)', () => {
  afterEach(() => {
    clearCookies()
    vi.resetModules()
  })

  async function freshModule() {
    vi.resetModules()
    return import('./useLigandDevState')
  }

  it('reads the initial value from the lig-dev-show-data cookie', async () => {
    document.cookie = 'lig-dev-show-data=true; path=/'
    const { useLigandDevState } = await freshModule()
    expect(renderHook(() => useLigandDevState()).result.current.showDevData).toBe(true)
  })

  it('defaults to false without the cookie', async () => {
    const { useLigandDevState } = await freshModule()
    expect(renderHook(() => useLigandDevState()).result.current.showDevData).toBe(false)
  })

  it('toggle writes the cookie for 30 days', async () => {
    const { useLigandDevState } = await freshModule()
    const setter = vi.spyOn(document, 'cookie', 'set')
    const { result } = renderHook(() => useLigandDevState())
    act(() => result.current.toggleShowDevData(true))
    expect(setter).toHaveBeenCalledWith('lig-dev-show-data=true; path=/; max-age=2592000')
    setter.mockRestore()
  })

  it('is one shared state across components', async () => {
    const { useLigandDevState } = await freshModule()
    function Reader({ id }: { id: string }) {
      const { showDevData } = useLigandDevState()
      return <span data-testid={id}>{String(showDevData)}</span>
    }
    function Toggler() {
      const { toggleShowDevData } = useLigandDevState()
      return <button onClick={() => toggleShowDevData(true)}>on</button>
    }
    render(<><Reader id="a" /><Reader id="b" /><Toggler /></>)
    act(() => screen.getByRole('button').click())
    expect(screen.getByTestId('a')).toHaveTextContent('true')
    expect(screen.getByTestId('b')).toHaveTextContent('true')
  })
})
