import { useRef, useState } from 'react'
import type { LigandMode } from '../types'

type FormData = Record<string, unknown>

/**
 * useLigandMode
 *
 * Hook for managing `LigandLayout` mode and edit/save/cancel flow.
 * Works for test UIs and production pages with real edit actions.
 *
 * Usage example:
 *   const [formData, setFormData] = useState({})
 *   const { mode, isEditing, startEdit, save, cancel } = useLigandMode(formData, setFormData)
 */
export function useLigandMode(
  value: FormData,
  setValue: (next: FormData) => void,
  options?: {
    initialMode?: LigandMode
    onSave?: (data: FormData) => Promise<void> | void
    onCancel?: () => void
  }
) {
  const [mode, setMode] = useState<LigandMode>(options?.initialMode ?? 'view')
  const isEditing = mode === 'edit'

  // Snapshot before editing for cancel rollback.
  const snapshot = useRef<FormData>({})

  function startEdit() {
    snapshot.current = JSON.parse(JSON.stringify(value))
    setMode('edit')
  }

  async function save() {
    await options?.onSave?.(value)
    setMode('view')
  }

  function cancel() {
    // Roll back to snapshot (replaces the state; the Vue version mutates the Ref in place).
    setValue(snapshot.current)
    options?.onCancel?.()
    setMode('view')
  }

  return {
    mode,
    isEditing,
    startEdit,
    save,
    cancel,
  }
}
