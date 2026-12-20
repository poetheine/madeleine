import { Boundary } from '../Boundary.tsx'
import { TextArea } from '@vaadin/react-components/TextArea.js'
import { TEXTAREA_ROWS, type CellProps, type TextareaFieldSchema } from '@madeleine/ligand'
import { typed } from './typed.ts'

export function TextareaCell({ schema, value, onChange }: CellProps<TextareaFieldSchema, string>) {
  return (
    <Boundary kind="cell">
      <TextArea
        value={value ?? ''}
        onInput={(e) => onChange(typed(e))}
        minRows={schema.rows ?? TEXTAREA_ROWS}
        placeholder={schema.placeholder}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        manualValidation // TextCell과 같은 까닭
        accessibleName={schema.label}
      />
    </Boundary>
  )
}
