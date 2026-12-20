import type { ReactNode } from 'react'
import type { LigandMode } from '../../types'

export type FormData = Record<string, unknown>

/** Props a field override receives (replaces the Vue version's per-field named slot props). */
export interface FieldRenderProps {
  value: unknown
  onChange: (next: unknown) => void
}

/** Field overrides keyed by field key, forwarded down the tree (replaces named slots). */
export type RenderFieldMap = Record<string, (props: FieldRenderProps) => ReactNode>

/** Props shared by every layout level below `LigandLayout`. */
export interface LayoutLevelProps {
  value?: FormData
  mode?: LigandMode
  /** Permission-based per-field mode override map. */
  fieldModes?: Record<string, LigandMode>
  renderField?: RenderFieldMap
  onChange: (next: FormData) => void
}
