import type { ImageNode } from '../../types'
import './LigandImage.css'

export function LigandImage({ node }: { node: ImageNode }) {
  return (
    <figure className="ligand-image">
      <img
        src={node.src}
        alt={node.alt ?? ''}
        style={node.width ? { width: node.width } : {}}
        className="ligand-image__img"
      />
      {node.caption && <figcaption className="ligand-image__caption">{node.caption}</figcaption>}
    </figure>
  )
}
