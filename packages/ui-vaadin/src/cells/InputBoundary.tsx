import { useLayoutEffect, useState, type ReactNode, type RefObject } from 'react'
import { Boundary } from '../Boundary.tsx'

type Field = HTMLElement & { value: string; invalid: boolean; inputElement?: HTMLElement; validate: () => boolean }
export const inputOf = (field: unknown) => (field as Field).inputElement as HTMLInputElement

// 수 · 날짜 칸의 껍데기. 받지 않은 글(error)은 폼에 보내지 않고 칸에 남겨 둔다. 그동안 저장이 멈추도록 칸의 진짜 <input>에 표시한다
// (setCustomValidity — 폼은 저장하기 전에 @madeleine/ligand의 stopAtRefused로 묻는다). 치는 동안에는 알리지 않고, 칸을 떠나거나 저장할 때 알린다
export function InputBoundary({ field, error, typing, children }: { field: RefObject<HTMLElement | null>; error: string; typing: boolean; children: ReactNode }) {
  const [told, setTold] = useState(false)
  useLayoutEffect(() => {
    const el = field.current as Field | null
    const input = el && inputOf(el)
    if (!input) return
    input.setCustomValidity(error)
    if (error) return
    setTold(false)
    // 폼이 값을 바꿔 치던 글을 버렸는데 Vaadin의 값은 이미 비어 있으면, 글은 스스로 지워지지 않는다
    if (!typing && el.value === '' && (input.value || input.validity.badInput)) input.value = ''
    if (el.invalid) el.validate()
  }, [field, error, typing])
  useLayoutEffect(() => {
    if (told && error) (field.current as Field | null)?.validate() // 칸을 떠나지 않고 저장했을 때도 틀림 모양으로
  }, [field, told, error])
  return (
    <Boundary kind="cell" onBlur={() => setTold(true)} onInvalidCapture={() => setTold(true)}>
      {children}
      {told && error && (
        <small role="alert" className="ui-vaadin-refused">
          {error}
        </small>
      )}
    </Boundary>
  )
}
