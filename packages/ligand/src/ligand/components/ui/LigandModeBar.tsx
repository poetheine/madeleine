import './LigandModeBar.css'

/**
 * LigandModeBar
 *
 * UI component that renders Edit/Save/Cancel actions.
 * Designed to work with `useLigandMode`.
 *
 * You can use this as-is in test screens,
 * and place it in a page header or action bar in production.
 *
 * Usage example:
 *   <LigandModeBar
 *     isEditing={isEditing}
 *     loading={loading}
 *     onEdit={startEdit}
 *     onSave={save}
 *     onCancel={cancel}
 *   />
 */
export interface LigandModeBarProps {
  isEditing: boolean
  loading?: boolean
  editLabel?: string
  saveLabel?: string
  /** Text of the save button while `loading`. */
  savingLabel?: string
  cancelLabel?: string
  onEdit?: () => void
  onSave?: () => void
  onCancel?: () => void
}

export function LigandModeBar({
  isEditing, loading, editLabel, saveLabel, savingLabel, cancelLabel, onEdit, onSave, onCancel,
}: LigandModeBarProps) {
  return (
    <div className="ligand-mode-bar">
      {!isEditing ? (
        // View state. Keyed, so this button does not turn into Save under the same focus or second click.
        <button key="edit" type="button" className="ligand-mode-bar__btn ligand-mode-bar__btn--edit" onClick={() => onEdit?.()}>
          {editLabel ?? 'Edit'}
        </button>
      ) : (
        // Edit state
        <>
          <button
            key="save"
            type="button"
            className="ligand-mode-bar__btn ligand-mode-bar__btn--save"
            disabled={loading}
            onClick={() => onSave?.()}
          >
            {loading ? (savingLabel ?? 'Saving...') : (saveLabel ?? 'Save')}
          </button>
          <button
            type="button"
            className="ligand-mode-bar__btn ligand-mode-bar__btn--cancel"
            disabled={loading}
            onClick={() => onCancel?.()}
          >
            {cancelLabel ?? 'Cancel'}
          </button>
        </>
      )}
    </div>
  )
}
