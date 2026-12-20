import type { LigandDevMode } from '../../hooks/useLigandDevMode'
import type { LigandRole } from '../../hooks/useLigandPermission'
import type { DevControlType } from '../../hooks/useLigandDevControl'
import { useLigandDevState } from '../../hooks/useLigandDevState'
import './LigandDevBar.css'

export interface LigandDevBarProps {
  devMode: LigandDevMode
  role: LigandRole
  activeControl: DevControlType
  onSetMode?: (mode: LigandDevMode) => void
  onSetRole?: (role: LigandRole) => void
}

const modes: { value: LigandDevMode; label: string }[] = [
  { value: 'create', label: 'create' },
  { value: 'edit',   label: 'edit'   },
  { value: 'view',   label: 'view'   },
]

const roles: { value: LigandRole; label: string }[] = [
  { value: 'admin',  label: 'admin'  },
  { value: 'editor', label: 'editor' },
  { value: 'viewer', label: 'viewer' },
]

export function LigandDevBar({ devMode, role, activeControl, onSetMode, onSetRole }: LigandDevBarProps) {
  const { showDevData, toggleShowDevData } = useLigandDevState()

  const sectionClass = (inactive: boolean) =>
    inactive ? 'lig-dev-bar__section lig-dev-bar__section--inactive' : 'lig-dev-bar__section'
  const btnClass = (active: boolean) =>
    active ? 'lig-dev-bar__btn lig-dev-bar__btn--active' : 'lig-dev-bar__btn'

  return (
    <div className="lig-dev-bar">

      {/* Mode section */}
      <div className={sectionClass(activeControl === 'permission')}>
        <span className="lig-dev-bar__badge">DEV</span>
        <div className="lig-dev-bar__btns">
          {modes.map(m => (
            <button
              key={m.value}
              className={btnClass(devMode === m.value && activeControl === 'mode')}
              onClick={() => onSetMode?.(m.value)}
            >{m.label}</button>
          ))}
        </div>
      </div>

      <div className="lig-dev-bar__divider" />

      {/* Permission section */}
      <div className={sectionClass(activeControl === 'mode')}>
        <span className="lig-dev-bar__badge lig-dev-bar__badge--perm">ROLE</span>
        <div className="lig-dev-bar__btns">
          {roles.map(r => (
            <button
              key={r.value}
              className={btnClass(role === r.value && activeControl === 'permission')}
              onClick={() => onSetRole?.(r.value)}
            >{r.label}</button>
          ))}
        </div>
      </div>

      <div className="lig-dev-bar__divider" />

      {/* Data toggle */}
      <label className="lig-dev-bar__data-toggle">
        <input
          type="checkbox"
          checked={showDevData}
          onChange={(e) => toggleShowDevData(e.target.checked)}
        />
        <span>data</span>
      </label>

      {/* Current state indicator */}
      <span className="lig-dev-bar__status">
        {activeControl === 'mode' ? devMode : role}
      </span>

    </div>
  )
}
