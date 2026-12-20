import type { CSSProperties, ReactNode } from 'react'
import { LigandResolver } from '../resolver/LigandResolver'
import type { FieldSchema, LigandBlock as LigandBlockNode, LigandMode, LigandSubBlock } from '../../types'
import type { FormData, LayoutLevelProps } from './layout.types'
import { toRows } from './toRows'
import type { FieldRow } from './toRows'
import './LigandBlock.css'

export interface LigandBlockProps extends LayoutLevelProps {
  block: LigandBlockNode
}

export function LigandBlock({ block, value, mode, fieldModes, renderField, onChange }: LigandBlockProps) {
  function onUpdate(key: string, next: unknown, parentKey?: string) {
    if (parentKey) {
      const parentData = (value?.[parentKey] as FormData | undefined) ?? {}
      onChange({ ...value, [parentKey]: { ...parentData, [key]: next } })
    } else {
      onChange({ ...value, [key]: next })
    }
  }

  /**
   * Field mode priority (PORTING 5-4):
   * - with a non-empty `fieldModes` (permission control): `fieldModes[key]` -> `mode` -> `'edit'`
   * - otherwise: `field.mode` -> `mode` -> `'edit'`
   */
  function resolveFieldMode(fieldKey: string, fieldMode?: LigandMode): LigandMode {
    // When `fieldModes` is injected (permission control active),
    // ignore schema hardcoding and prioritize permission mapping.
    if (fieldModes && Object.keys(fieldModes).length > 0) {
      return fieldModes[fieldKey] ?? mode ?? 'edit'
    }
    // Without `fieldModes` (manual mode control),
    // preserve the standard field-first precedence.
    return fieldMode ?? mode ?? 'edit'
  }

  function renderRows(rows: FieldRow[], rowKey: (ri: number) => string, sub?: LigandSubBlock) {
    return rows.map((row, ri) => (
      <div
        key={rowKey(ri)}
        className={row.isSingle ? 'ligand-block__row ligand-block__row--single' : 'ligand-block__row'}
      >
        {row.fields.map((field: FieldSchema) => {
          const fieldValue = sub?.key
            ? (value?.[sub.key] as FormData | undefined)?.[field.key]
            : value?.[field.key]
          const onFieldChange = (next: unknown) => onUpdate(field.key, next, sub?.key)
          const override = renderField?.[field.key]
          return (
            <FieldCell key={field.key} field={field}>
              {/* Render override when available; otherwise use default field */}
              {override ? (
                override({ value: fieldValue, onChange: onFieldChange })
              ) : (
                <LigandResolver
                  schema={field}
                  value={fieldValue}
                  mode={resolveFieldMode(field.key, field.mode)}
                  onChange={onFieldChange}
                />
              )}
            </FieldCell>
          )
        })}
      </div>
    ))
  }

  const labelWidth = block.labelWidth ?? 160
  const cssVars = {
    '--label-width': typeof labelWidth === 'number' ? `${labelWidth}px` : labelWidth,
    '--ligand-columns': block.columns,
  } as CSSProperties

  return (
    <div
      className={`ligand-block ${block.variant === 'table' ? 'ligand-block--table' : 'ligand-block--default'}`}
      style={cssVars}
    >
      {/* ── Block title ───────────────────────────────── */}
      {block.label && <div className="ligand-block__title">{block.label}</div>}

      {/* ── Main field rows ───────────────────────────── */}
      {renderRows(toRows(block.fields), (ri) => `main-${ri}`)}

      {/* ── subBlocks ────────────────────────────────── */}
      {(block.subBlocks ?? []).map((sub, si) => [
        // Subheading row
        <div key={`sub-${si}`} className="ligand-block__sub-title">{sub.label ?? ''}</div>,
        // subBlock field rows
        ...renderRows(toRows(sub.fields), (ri) => `sub-${si}-row-${ri}`, sub),
      ])}
    </div>
  )
}

// Label + value pair; both are direct grid items of the row.
function FieldCell({ field, children }: { field: FieldSchema; children: ReactNode }) {
  return (
    <>
      <div className={field.required ? 'ligand-block__label ligand-block__label--required' : 'ligand-block__label'}>
        {field.label}
      </div>
      <div className="ligand-block__value">{children}</div>
    </>
  )
}
