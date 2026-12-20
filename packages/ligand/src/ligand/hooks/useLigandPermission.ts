import { useState } from 'react'
import type { LigandMode } from '../types'

export type LigandRole = 'admin' | 'editor' | 'viewer'

/**
 * useLigandPermission
 *
 * Role-based field access hook.
 * Injects a permission map externally without modifying schema definitions.
 *
 * admin  -> edit on all fields
 * editor -> edit/view by permission map
 * viewer -> view on all fields
 *
 * Example `permissions`:
 *   { name: ['admin', 'editor'], grade: ['admin'] }
 */
export function useLigandPermission(
  permissions: Record<string, LigandRole[]> = {}
) {
  const [role, setRole] = useState<LigandRole>('viewer')

  // Return access mode for current role on a specific field.
  function getFieldMode(fieldKey: string): LigandMode {
    if (role === 'admin') return 'edit'
    if (role === 'viewer') return 'view'
    // editor: check permission map
    const allowed = permissions[fieldKey] ?? []
    return allowed.includes('editor') ? 'edit' : 'view'
  }

  // `fieldModes` map passed to layout.
  const fieldModes: Record<string, LigandMode> = {}
  Object.keys(permissions).forEach(key => {
    fieldModes[key] = getFieldMode(key)
  })

  // Layout mode (`view` for viewer, `edit` potential otherwise).
  const layoutMode: LigandMode = role === 'viewer' ? 'view' : 'edit'

  return {
    role,
    // The Vue version returns `role` as a writable Ref; React needs the setter.
    setRole,
    fieldModes,
    layoutMode,
    getFieldMode,
  }
}
