import type { LigandMode, LigandNode } from '../../types'
import { LigandRenderer } from './LigandRenderer'
import type { FormData, RenderFieldMap } from './layout.types'
import './LigandLayout.css'

export interface LigandLayoutProps {
  nodes: LigandNode[]
  value?: FormData
  mode?: LigandMode
  fieldModes?: Record<string, LigandMode>
  /** Field overrides keyed by field key, forwarded to every level (replaces named slots). */
  renderField?: RenderFieldMap
  onChange?: (next: FormData) => void
}

export function LigandLayout({ nodes, value, mode, fieldModes, renderField, onChange }: LigandLayoutProps) {
  function onUpdate(next: FormData) {
    onChange?.({ ...value, ...next })
  }

  return (
    <div className={`ligand-layout ligand-layout--${mode ?? 'edit'}`}>
      {nodes.map((node, i) => (
        <LigandRenderer
          key={i}
          node={node}
          value={value}
          mode={mode}
          fieldModes={fieldModes}
          renderField={renderField}
          onChange={onUpdate}
        />
      ))}
    </div>
  )
}
