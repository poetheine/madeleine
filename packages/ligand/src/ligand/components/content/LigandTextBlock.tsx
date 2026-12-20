import type { TextBlockNode } from '../../types'
import './LigandTextBlock.css'

export function LigandTextBlock({ node }: { node: TextBlockNode }) {
  if (node.variant === 'heading') {
    return <h2 className="ligand-text-block ligand-text-block--heading">{node.content}</h2>
  }
  if (node.variant === 'subheading') {
    return <h3 className="ligand-text-block ligand-text-block--subheading">{node.content}</h3>
  }
  if (node.variant === 'caption') {
    return <p className="ligand-text-block ligand-text-block--caption">{node.content}</p>
  }
  return <p className="ligand-text-block ligand-text-block--body">{node.content}</p>
}
