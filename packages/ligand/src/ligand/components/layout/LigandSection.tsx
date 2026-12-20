import type { LigandSection as LigandSectionNode } from '../../types'
import { LigandBlock } from './LigandBlock'
import type { FormData, LayoutLevelProps } from './layout.types'
import './LigandSection.css'

export interface LigandSectionProps extends LayoutLevelProps {
  section: LigandSectionNode
}

export function LigandSection({ section, value, mode, fieldModes, renderField, onChange }: LigandSectionProps) {
  function onBlockUpdate(next: FormData) {
    onChange({ ...value, ...next })
  }

  return (
    <section className="ligand-section">
      {section.title && <div className="ligand-section__title">{section.title}</div>}
      <div className="ligand-section__body">
        {section.blocks.map((block, i) => (
          <LigandBlock
            key={i}
            block={block}
            value={value}
            mode={mode}
            fieldModes={fieldModes}
            renderField={renderField}
            onChange={onBlockUpdate}
          />
        ))}
      </div>
    </section>
  )
}
