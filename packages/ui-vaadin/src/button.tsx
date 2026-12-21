import './statistics-off.ts'
import { Button } from '@vaadin/react-components/Button.js'
import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react'
import './button.css'

// 공통 버튼의 Vaadin 어댑터 (docs/spec/spec-button.md, 이슈 #172). 첫 묶음에 실리는 Vaadin은 이 파일과 이것이 부르는 것뿐이다 (docs/security/security-ui-vaadin.md VA19 ~ VA26).
// 위의 두 import는 차례가 뜻이다: 통계를 끄는 줄이 버튼의 등록보다 먼저 (VA20).
// 꼴은 foundry의 ButtonDraw와 맞는다 — 이 꾸러미는 foundry를 부르지 않으므로 apps/core/src/app/ui-libraries.ts의 형이 둘을 맞춰 본다
type Props = {
  className?: string
  theme?: string // 시안의 상태표(trial/design.tsx)만
  id?: string
  title?: string // 아이콘 단추의 이름표 — 글만, 고정 낱말 (security-vaadin-grid.md VG11 · VG6). 남은 속성으로 넓히지 않는다 (VA24)
  submit?: boolean
  disabled?: boolean
  onClick?: (e: MouseEvent<HTMLElement>) => void
  onKeyDownCapture?: (e: KeyboardEvent) => void
  ref?: Ref<HTMLElement>
  children?: ReactNode
  [attr: `data-${string}` | `aria-${string}`]: string | number | boolean | undefined
}

export function ButtonVaadin({ className, theme, id, title, submit, disabled = false, onClick, onKeyDownCapture, ref, children, ...rest }: Props) {
  // 남은 것은 data-* · aria-*만 — innerHTML은 넘기기만 해도 HTML로 읽힌다 (VA24). 참 · 거짓은 글자로: React는 새 요소의 true를 빈 글로 적는다
  const attrs = Object.fromEntries(Object.entries(rest).flatMap(([k, v]) => (/^(?:data|aria)-/.test(k) && v != null ? [[k, String(v)]] : [])))
  return (
    <>
      <Button
        {...attrs}
        ref={ref as never}
        className={className}
        theme={theme}
        id={id}
        title={typeof title === 'string' ? title : undefined}
        disabled={disabled} // aria-disabled는 Vaadin이 적는다. 초점이 남는 것은 statistics-off.ts의 깃발 (VA23)
        onKeyDownCapture={(e) => {
          if (disabled && e.key === ' ') e.preventDefault() // 막힌 동안 Vaadin은 글쇠를 삼키기만 해서 화면이 굴러간다
          onKeyDownCapture?.(e)
        }}
        onClick={(e) => {
          if (disabled) return
          onClick?.(e)
          if (submit && !e.isDefaultPrevented()) e.currentTarget.closest('form')?.requestSubmit()
        }}
      >
        {children}
      </Button>
      {submit && <button type="submit" hidden disabled={disabled} />} {/* 칸에서 친 Enter가 부르는 것. 막히면 브라우저가 제출하지 않는다 */}
    </>
  )
}
