import type { ComponentType, ReactNode } from 'react'
import type { FieldSchema, FieldType } from './schema.types'

// Schema-side value per `FieldType`. Adapters convert at the cell boundary;
// this shape never changes because of an adapter.
export interface FieldValueMap {
  text: string
  /** `null` when the field is emptied (PORTING 7-1). */
  number: number | null
  select: string | number
  checkbox: boolean
  'radio-group': string | number
  'checkbox-group': (string | number)[]
  /** `YYYY-MM-DD`, the shape of a native `<input type="date">`. */
  date: string
  textarea: string
}
export type FieldValue<T extends FieldType> = FieldValueMap[T]

// Field schema narrowed to one `FieldType`.
export type FieldSchemaOf<T extends FieldType> = Extract<FieldSchema, { type: T }>

// Controlled cell props (replaces Vue's `defineModel()` / `update:modelValue`).
export interface CellProps<TSchema extends FieldSchema, TValue> {
  schema: TSchema
  value: TValue | undefined
  onChange: (next: TValue) => void
}

export type CellComponent<T extends FieldType> = ComponentType<CellProps<FieldSchemaOf<T>, FieldValue<T>>>

// Cell component mapping for every `FieldType`, no gaps.
export type CellMap = { [T in FieldType]: CellComponent<T> }

// Adapter contract.
export interface LigandAdapter {
  /** Adapter identifier (used for debugging/docs). */
  name: string
  /** UI library setup; wraps the app once (replaces Vue's `install(app)`). Dependency-free adapters omit it. */
  Provider?: ComponentType<{ children: ReactNode }>
  /** `FieldType` -> cell component mapping. */
  cells: CellMap
}
