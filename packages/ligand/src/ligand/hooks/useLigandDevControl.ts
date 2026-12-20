import { useState } from 'react'
import type { LigandMode } from '../types'
import type { LigandRole } from './useLigandPermission'
import type { LigandDevMode } from './useLigandDevMode'

export type DevControlType = 'mode' | 'permission'

/**
 * useLigandDevControl
 *
 * Manages DevBar mode control and permission control as mutually exclusive states.
 *
 * activeControl = 'mode'       -> permission controls are inactive, mode is manual
 * activeControl = 'permission' -> mode controls are inactive, role-based control is active
 */
export function useLigandDevControl(
  permissions: Record<string, LigandRole[]> = {}
) {
  const [activeControl, setActiveControl] = useState<DevControlType>('mode')

  // ── Mode control ───────────────────────────────────
  const [devMode, setDevModeState] = useState<LigandDevMode>('view')

  const modeLigandMode: LigandMode = devMode === 'view' ? 'view' : 'edit'

  function setDevMode(m: LigandDevMode) {
    setActiveControl('mode')
    setDevModeState(m)
  }

  // ── Permission control ─────────────────────────────
  const [role, setRoleState] = useState<LigandRole>('viewer')

  function getFieldMode(fieldKey: string): LigandMode {
    if (role === 'admin') return 'edit'
    if (role === 'viewer') return 'view'
    const allowed = permissions[fieldKey] ?? []
    return allowed.includes('editor') ? 'edit' : 'view'
  }

  const permLayoutMode: LigandMode = role === 'viewer' ? 'view' : 'edit'

  const fieldModes: Record<string, LigandMode> = {}
  Object.keys(permissions).forEach(key => {
    fieldModes[key] = getFieldMode(key)
  })

  function setRole(r: LigandRole) {
    setActiveControl('permission')
    setRoleState(r)
  }

  // ── Effective outputs ──────────────────────────────
  // Decide final mode/fieldModes from activeControl.

  const activeLayoutMode: LigandMode =
    activeControl === 'mode'
      ? modeLigandMode
      : permLayoutMode

  const activeFieldModes: Record<string, LigandMode> =
    activeControl === 'permission' ? fieldModes : {}

  return {
    activeControl,
    // mode control
    devMode,
    setDevMode,
    isModeActive: activeControl === 'mode',
    // permission control
    role,
    setRole,
    isPermissionActive: activeControl === 'permission',
    // effective outputs
    activeLayoutMode,
    activeFieldModes,
  }
}
