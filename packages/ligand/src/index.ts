// ── Types ────────────────────────────────────────────────────
export * from './ligand/types'
export type { FieldRenderProps, FormData, RenderFieldMap } from './ligand/components/layout/layout.types'

// ── Adapter ──────────────────────────────────────────────────
export { LigandAdapterProvider, useLigandAdapter } from './ligand/context/LigandAdapterContext'

// ── Adapters ─────────────────────────────────────────────────
export { adapterNative } from './ligand/adapters/native/native.adapter'

// ── Core ─────────────────────────────────────────────────────
export { LigandResolver } from './ligand/components/resolver/LigandResolver'
export type { LigandResolverProps } from './ligand/components/resolver/LigandResolver'

// ── Save guard (gliam) ───────────────────────────────────────
export { stopAtRefused } from './ligand/refused'

// ── Layout ───────────────────────────────────────────────────
// As in the Vue version, these component exports shadow the same-named schema
// types (`LigandCard`, `LigandSection`, `LigandBlock`) from `./ligand/types`.
export { LigandLayout }   from './ligand/components/layout/LigandLayout'
export { LigandRenderer } from './ligand/components/layout/LigandRenderer'
export { LigandCard }     from './ligand/components/layout/LigandCard'
export { LigandSection }  from './ligand/components/layout/LigandSection'
export { LigandBlock }    from './ligand/components/layout/LigandBlock'
export type { LigandLayoutProps }   from './ligand/components/layout/LigandLayout'
export type { LigandRendererProps } from './ligand/components/layout/LigandRenderer'
export type { LigandCardProps }     from './ligand/components/layout/LigandCard'
export type { LigandSectionProps }  from './ligand/components/layout/LigandSection'
export type { LigandBlockProps }    from './ligand/components/layout/LigandBlock'

// ── UI ───────────────────────────────────────────────────────
export { LigandModeBar }     from './ligand/components/ui/LigandModeBar'
export { LigandDevBar }      from './ligand/components/ui/LigandDevBar'
export { LigandPageActions } from './ligand/components/ui/LigandPageActions'
export type { LigandModeBarProps }     from './ligand/components/ui/LigandModeBar'
export type { LigandDevBarProps }      from './ligand/components/ui/LigandDevBar'
export type { LigandPageActionsProps } from './ligand/components/ui/LigandPageActions'

// ── Hooks ────────────────────────────────────────────────────
// Same set as the Vue version's `ligand/app.ts` (its package `index.ts` exports no composables).
export { useLigandMode }       from './ligand/hooks/useLigandMode'
export { useLigandDevControl } from './ligand/hooks/useLigandDevControl'
export type { DevControlType } from './ligand/hooks/useLigandDevControl'
export type { LigandDevMode }  from './ligand/hooks/useLigandDevMode'
export type { LigandRole }     from './ligand/hooks/useLigandPermission'
