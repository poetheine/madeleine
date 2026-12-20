import { NumberField, type NumberFieldElement } from '@vaadin/react-components/NumberField.js'
import { useRef, useState } from 'react'
import type { CellProps, NumberFieldSchema } from '@madeleine/ligand'
import { InputBoundary, inputOf } from './InputBoundary.tsx'

// text 칸에 보이는 글 · start 치기 전 폼의 값 · form 지금 폼의 값
type Draft = { text: string; start: number | null; form: number | null; error: string }

// 비우면 null (native와 같은 약속). 읽을 수 없는 글 · 소수 자리 넘침 · 범위 밖은 폼에 보내지 않는다 (VA17)
export function NumberCell({ schema, value, onChange }: CellProps<NumberFieldSchema, number | null>) {
  const field = useRef<NumberFieldElement>(null)
  const form = value ?? null
  // 치는 동안의 글. 폼의 값으로 되쓰지 않아야 "1.0"에서 "1.05"로 넘어간다. 폼의 값이 밖에서 바뀌면 버린다
  const [draft, setDraft] = useState<Draft | null>(null)
  const live = draft?.form === form ? draft : null

  const refuse = (input: HTMLInputElement) => {
    const digits = schema.maxFractionDigits ?? 0
    const { min = -Infinity, max = Infinity } = schema
    const n = Number(input.value)
    if (input.validity.badInput) return '수로 읽을 수 없다'
    if (input.value === '') return ''
    if (!/^-?\d*\.?\d*$/.test(input.value) || Math.abs(n) > Number.MAX_SAFE_INTEGER) return `수로 읽을 수 없다: ${input.value}`
    if ((input.value.split('.')[1] ?? '').length > digits) return digits ? `소수점 아래는 ${digits}자리까지다: ${input.value}` : `소수는 적을 수 없다: ${input.value}`
    if (n < min || n > max) return `${Number.isFinite(min) ? `${min} 이상` : ''}${Number.isFinite(max) ? ` ${max} 이하` : ''}만 적을 수 있다: ${input.value}`.trim()
    return ''
  }
  const typed = () => {
    const input = inputOf(field.current)
    const why = refuse(input)
    const start = live ? live.start : form // 받지 않으면 치기 전으로 — 치다 만 앞부분(300의 30)이 남지 않게
    const next = why ? start : input.value === '' ? null : Number(input.value)
    setDraft({ text: input.value, start, form: next, error: why && `${why} · 앞 값(${start ?? '빈 칸'})을 그대로 둔다` })
    if (next !== form) onChange(next)
  }

  return (
    <InputBoundary field={field} error={live?.error ?? ''} typing={live !== null}>
      <NumberField
        ref={field}
        value={live ? live.text : form === null ? '' : String(form)}
        onInput={typed}
        onBlur={() => live && !live.error && setDraft(null)} // "007" · "1.0"은 떠날 때 폼의 값대로
        min={schema.min}
        max={schema.max}
        step={10 ** -(schema.maxFractionDigits ?? 0)}
        placeholder={schema.placeholder}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        accessibleName={schema.label}
      />
    </InputBoundary>
  )
}
