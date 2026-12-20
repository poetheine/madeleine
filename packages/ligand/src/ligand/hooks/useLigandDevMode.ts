import { useState } from 'react'

export type LigandDevMode = 'create' | 'edit' | 'view'

/**
 * useLigandDevMode
 *
 * Dev-screen mode switching hook.
 * The DevBar is shown only when `?mode=dev` is present.
 *
 * create — initialize an empty form
 * edit   — load server data and allow editing
 * view   — read-only mode
 */
export function useLigandDevMode(
  initial: LigandDevMode = 'create',
  options?: {
    onEnterCreate?: () => void
    onEnterEdit?: () => Promise<void> | void
    onEnterView?: () => Promise<void> | void
  }
) {
  const [mode, setMode] = useState<LigandDevMode>(initial)

  // Detect `?mode=dev` in an SSR-safe way.
  // Read once, like the Vue version's dependency-free `computed`.
  const [isDevMode] = useState(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('mode') === 'dev'
  })

  // Mode passed to `LigandLayout` (`create` behaves like `edit`).
  const ligandMode = mode === 'view' ? 'view' : 'edit'

  async function toCreate() {
    options?.onEnterCreate?.()
    setMode('create')
  }

  async function toEdit() {
    await options?.onEnterEdit?.()
    setMode('edit')
  }

  async function toView() {
    await options?.onEnterView?.()
    setMode('view')
  }

  return {
    mode,
    ligandMode,
    isDevMode,
    toCreate,
    toEdit,
    toView,
  }
}
