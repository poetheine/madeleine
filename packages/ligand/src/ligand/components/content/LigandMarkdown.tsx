import type { MarkdownNode } from '../../types'
import './LigandMarkdown.css'

/**
 * Markdown renderer.
 * By default, it displays raw content inside `<pre>`.
 * Consumer projects can replace this with `marked`, `markdown-it`, or inject a custom renderer.
 */
export function LigandMarkdown({ node }: { node: MarkdownNode }) {
  return (
    <div className="ligand-markdown">
      <pre className="ligand-markdown__content">{node.content}</pre>
    </div>
  )
}
