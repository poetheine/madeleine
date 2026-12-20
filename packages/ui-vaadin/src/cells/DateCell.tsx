import { DatePicker, type DatePickerElement } from '@vaadin/react-components/DatePicker.js'
import { useRef, useState } from 'react'
import type { CellProps, DateFieldSchema } from '@madeleine/ligand'
import { DATE_KO, parseDate } from '../i18n.ts'
import { InputBoundary, inputOf } from './InputBoundary.tsx'

// text 칸에 보이는 글 · held 그때 Vaadin이 든 값 (그대로 되돌려 주어야 치던 글을 다시 쓰지 않는다) · start 치기 전 폼의 값 · form 지금 폼의 값
type Draft = { text: string; held: string; start: string; form: string; error: string }

const isoOf = (text: string) => {
  const date = parseDate(text)
  return date ? DATE_KO.formatDate!(date) : ''
}

// 값은 YYYY-MM-DD 글 그대로다 (Vaadin도 같은 모양) — Date로 바꾸지 않으니 하루가 밀릴 일이 없다.
// Vaadin은 펼침 판이 다 닫힌 뒤에야(움직임 120ms) 친 날짜를 값으로 삼는다 → 그 전에 저장을 누르면 앞 날짜가 나간다. 그래서 보이는 글을 우리가 바로 읽는다 (VA17)
export function DateCell({ schema, value, onChange }: CellProps<DateFieldSchema, string>) {
  const field = useRef<DatePickerElement>(null)
  const opened = useRef(false)
  const form = value ?? ''
  const base = /^\d{4}-\d{2}-\d{2}$/.test(form) && isoOf(form) ? form : '' // 시각이 붙은 옛 값 등은 자리 글로 보인다
  const [draft, setDraft] = useState<Draft | null>(null)
  const live = draft?.form === form ? draft : null

  const refuse = (text: string) => {
    const iso = isoOf(text)
    const { minDate: min, maxDate: max } = schema
    if (text === '') return ''
    if (!iso) return `날짜로 읽을 수 없다: ${text}`
    if ((min && iso < min) || (max && iso > max)) return `${[min && `${min}부터`, max && `${max}까지`].filter(Boolean).join(' ')}만 적을 수 있다: ${text}`
    return ''
  }
  const read = (typed: boolean) => {
    const el = field.current
    if (!el) return // 화면에서 걷히며 달력이 닫힐 때
    const text = inputOf(el).value.trim()
    if (text === (live?.text ?? base)) return live && setDraft({ ...live, held: el.value })
    if (!typed && text === '' && live) {
      setDraft(null) // Esc: 친 글을 버리고 치기 전으로
      return live.start !== form && onChange(live.start)
    }
    const why = refuse(text)
    const start = live ? live.start : form // 받지 않으면 치기 전으로 — 치다 만 날짜가 남지 않게
    const next = why ? start : isoOf(text)
    setDraft({ text, held: el.value, start, form: next, error: why && `${why} · 앞 날짜(${start || '빈 칸'})를 그대로 둔다` })
    if (next !== form) onChange(next)
  }

  return (
    <InputBoundary field={field} error={live?.error ?? ''} typing={live !== null}>
      <DatePicker
        ref={field}
        value={live ? live.held : base}
        onInput={() => read(true)}
        onChange={() => read(false)}
        onUnparsableChange={() => read(false)}
        onOpenedChanged={(e) => {
          if (opened.current && !e.detail.value) read(false) // 달력에서 글쇠로 옮긴 날짜 · Esc로 되돌린 글
          opened.current = e.detail.value
        }}
        onBlur={() => live && !live.error && setDraft(null)}
        i18n={DATE_KO}
        min={schema.minDate}
        max={schema.maxDate}
        placeholder={form && !base ? form : schema.placeholder}
        className={form && !base ? 'ui-vaadin-old-shown' : undefined}
        disabled={schema.disabled}
        readonly={schema.readonly}
        required={schema.required}
        accessibleName={schema.label}
      />
    </InputBoundary>
  )
}
