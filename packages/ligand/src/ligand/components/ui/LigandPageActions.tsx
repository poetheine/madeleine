import type { ActionButton, LigandMode } from '../../types'
import './LigandPageActions.css'

export interface LigandPageActionsProps {
  /** Array of action button definitions. */
  actions: ActionButton[]
  /** Current page mode (`edit | view | create`). */
  mode?: LigandMode
  /**
   * Called when a button is clicked.
   * Example: `onAction={handleAction}` -> payload is `{ type: 'save', label: 'Save' }`.
   */
  onAction?: (button: ActionButton) => void
}

/**
 * Determines button visibility.
 * - If `visibleIn` is missing: always visible (default: `all`)
 * - If array: visible only in listed modes
 * - If `all`: visible in every mode
 * - If single mode: visible only in that mode
 */
export function isVisible(button: ActionButton, currentMode?: LigandMode): boolean {
  const visibleIn = button.visibleIn ?? 'all'

  // If current mode is missing, always show.
  if (!currentMode) return true

  // Array form: ['edit', 'view', 'create'], etc.
  if (Array.isArray(visibleIn)) {
    return visibleIn.includes(currentMode)
  }

  // `all` -> visible in every mode.
  if (visibleIn === 'all') return true

  // Single mode: 'edit' | 'view' | 'create'.
  return visibleIn === currentMode
}

export function LigandPageActions({ actions, mode, onAction }: LigandPageActionsProps) {
  return (
    <div className="ligand-page-actions">
      {actions.map(button => (
        <button
          key={button.type}
          // Hidden buttons stay mounted, like the Vue version's `v-show`.
          style={isVisible(button, mode) ? undefined : { display: 'none' }}
          disabled={button.disabled ?? false}
          className={`ligand-action-btn ligand-action-btn--${button.variant ?? 'secondary'}`}
          onClick={() => onAction?.(button)}
        >
          {button.label}
        </button>
      ))}
    </div>
  )
}
