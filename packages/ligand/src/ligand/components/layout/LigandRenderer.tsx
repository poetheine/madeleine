import { lazy, Suspense } from 'react'
import { FIELD_TYPES } from '../../types'
import type { FieldSchema, LigandMode, LigandNode } from '../../types'
import { LigandResolver } from '../resolver/LigandResolver'
import { LigandBlock } from './LigandBlock'
import { LigandCard } from './LigandCard'
import { LigandSection } from './LigandSection'
import type { FormData, LayoutLevelProps } from './layout.types'

const LigandTextBlock = lazy(() => import('../content/LigandTextBlock').then(m => ({ default: m.LigandTextBlock })))
const LigandImage     = lazy(() => import('../content/LigandImage').then(m => ({ default: m.LigandImage })))
const LigandMarkdown  = lazy(() => import('../content/LigandMarkdown').then(m => ({ default: m.LigandMarkdown })))
const LigandDivider   = lazy(() => import('../content/LigandDivider').then(m => ({ default: m.LigandDivider })))

export interface LigandRendererProps extends LayoutLevelProps {
  node: LigandNode
}

function isField(node: LigandNode): node is FieldSchema {
  return (FIELD_TYPES as readonly string[]).includes(node.type)
}

export function LigandRenderer({ node, value, mode, fieldModes, renderField, onChange }: LigandRendererProps) {
  const currentMode: LigandMode = mode ?? 'edit'

  function onUpdate(next: FormData) {
    onChange({ ...value, ...next })
  }

  // Card: pass scoped `value` when key exists
  if (node.type === 'card') {
    const card = node
    const cardValue = card.key ? ((value?.[card.key] ?? {}) as FormData) : value
    const onCardUpdate = (next: FormData) => {
      if (!card.key) {
        onChange({ ...value, ...next })
      } else {
        onChange({
          ...value,
          [card.key]: { ...((value?.[card.key] as object | undefined) ?? {}), ...next },
        })
      }
    }
    return (
      <LigandCard
        card={card}
        value={cardValue}
        mode={currentMode}
        fieldModes={fieldModes}
        renderField={renderField}
        onChange={onCardUpdate}
      />
    )
  }

  if (node.type === 'section') {
    return (
      <LigandSection
        section={node}
        value={value}
        mode={currentMode}
        fieldModes={fieldModes}
        renderField={renderField}
        onChange={onUpdate}
      />
    )
  }

  if (node.type === 'block') {
    return (
      <LigandBlock
        block={node}
        value={value}
        mode={currentMode}
        fieldModes={fieldModes}
        renderField={renderField}
        onChange={onUpdate}
      />
    )
  }

  if (isField(node)) {
    const fieldValue = value?.[node.key]
    const onFieldUpdate = (next: unknown) => onChange({ ...value, [node.key]: next })
    // Render override when available; otherwise render default field
    const override = renderField?.[node.key]
    if (override) return override({ value: fieldValue, onChange: onFieldUpdate })
    // Field mode resolution: prefer `fieldModes`, fall back to `currentMode`
    // (schema `field.mode` is not consulted here, unlike LigandBlock; PORTING 5-4).
    return (
      <LigandResolver
        schema={node}
        value={fieldValue}
        mode={fieldModes?.[node.key] ?? currentMode}
        onChange={onFieldUpdate}
      />
    )
  }

  // Content nodes
  return (
    <Suspense fallback={null}>
      {node.type === 'text-block' && <LigandTextBlock node={node} />}
      {node.type === 'image' && <LigandImage node={node} />}
      {node.type === 'markdown' && <LigandMarkdown node={node} />}
      {node.type === 'divider' && <LigandDivider />}
    </Suspense>
  )
}
