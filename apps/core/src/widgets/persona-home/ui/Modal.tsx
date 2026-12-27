import { useEffect, useId, useRef, type ReactNode } from 'react'

// 홈의 모달 — 서비스 화면의 확인 창(pages/services/ui/Dialog.tsx)과 같은 결: 브라우저의 dialog를 showModal로 (초점 가두기 · Esc).
// locked = 답을 기다리는 동안 Esc와 바깥 누름으로 닫히지 않는다. `그만두기`는 부르는 쪽이 잠근다
// 더한 것은 바깥 누름으로 닫기 · Enter로 마치기(onSubmit) · 긴 몸의 스크롤. 닫은 뒤 초점을 되돌리는 것은 부르는 쪽
type Props = { open: boolean; title: string; small?: boolean; locked?: boolean; onClose: () => void; onSubmit?: () => void; children: ReactNode; actions: ReactNode }

export function Modal({ open, title, small, locked, onClose, onSubmit, children, actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false) // 누르기 시작한 곳이 바깥 — 글을 긁다가 밖에서 놓아도 닫히지 않게
  const uid = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      ;(d.querySelector<HTMLElement>('input:checked') ?? d.querySelector<HTMLElement>('input, [data-first]'))?.focus()
    }
    if (!open && d.open) d.close()
  }, [open])
  // cancel만 막으면 두 번째 Esc에 닫히는 브라우저가 있다. 바깥이나 잠긴 단추를 누르면 초점이 창 밖으로 빠지므로 문서에서 듣는다
  useEffect(() => {
    if (!open || !locked) return
    const stop = (e: KeyboardEvent) => e.key === 'Escape' && e.preventDefault()
    document.addEventListener('keydown', stop, true)
    return () => document.removeEventListener('keydown', stop, true)
  }, [open, locked])
  return (
    <dialog
      ref={ref}
      className="home-dialog"
      data-small={small || undefined}
      aria-labelledby={uid}
      onClose={() => open && onClose()}
      onCancel={(e) => locked && e.preventDefault()}
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget
      }}
      onClick={(e) => !locked && outside.current && e.target === e.currentTarget && onClose()}
    >
      {open && (
        <form
          // 누르고 있는 Enter가 창을 연 뒤 이어서 창을 마치거나 닫지 않게
          onKeyDown={(e) => e.key === 'Enter' && e.repeat && e.preventDefault()}
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit?.()
          }}
        >
          <h3 id={uid}>{title}</h3>
          <div className="home-dialog__body">{children}</div>
          <div className="home-dialog__acts">{actions}</div>
        </form>
      )}
    </dialog>
  )
}
