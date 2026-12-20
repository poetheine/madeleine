import type { LigandCard as LigandCardNode } from '../../types'
import { LigandRenderer } from './LigandRenderer'
import type { FormData, LayoutLevelProps } from './layout.types'
import './LigandCard.css'

export interface LigandCardProps extends LayoutLevelProps {
  card: LigandCardNode
}

export function LigandCard({ card, value, mode, fieldModes, renderField, onChange }: LigandCardProps) {
  function onChildUpdate(next: FormData) {
    onChange({ ...value, ...next })
  }

  return (
    <div className="ligand-card">
      {card.title && <div className="ligand-card__header">{card.title}</div>}
      <div className="ligand-card__body">
        {/*
          Pass `children` back into `LigandRenderer`.
          This is where recursion is composed:
            LigandCard → LigandRenderer → LigandCard → ...
        */}
        {card.children.map((child, i) => (
          <LigandRenderer
            key={i}
            node={child}
            value={value}
            mode={mode}
            fieldModes={fieldModes}
            renderField={renderField}
            onChange={onChildUpdate}
          />
        ))}
      </div>
    </div>
  )
}
