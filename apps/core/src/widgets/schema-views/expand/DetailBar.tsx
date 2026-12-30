import { useLayoutEffect, useRef, type FocusEvent, type ReactNode, type RefObject } from 'react'
import { Ask, Button, ScrollArea, type Asked } from '@madeleine/foundry/ui'
import './expand.css' // kb-detail · kb-top · kb-bar — 이 틀을 쓰는 다른 화면(내 로컬 서비스 설정 탭)도 같은 꼴로

// 옆 칸(고른 줄)의 틀: 앞뒤 단추 · 접기 · 고치던 것 묻기. 줄이 바뀌어도 그대로 있어 단추의 초점이 남는다 (plan-keyword-link-ui.md 4절)

// 좁아서 옆 칸이 목록 아래로 쌓였고, 초점이 그 안에 있나
export function heldBelow(aside: HTMLElement | null): boolean {
  const list = aside?.parentElement?.firstElementChild
  return !!list && aside.contains(document.activeElement) && aside.getBoundingClientRect().top >= list.getBoundingClientRect().bottom
}

// 옆 칸에서 스크롤되는 상자: 떠 있는 스크롤바를 입힌 옆 칸(floating)이면 그 안쪽 상자, 아니면 옆 칸 제 몸 (#64)
export function detailScroller(inside: Element | null | undefined): HTMLElement | null {
  return inside?.closest<HTMLElement>('.kb-detail > .kb-detail__scroll > .scroll-area__view, .kb-detail') ?? null
}

type Props = {
  asideRef: RefObject<HTMLElement | null>
  rowKey: number | string | null // 펼친 줄
  label: string
  at: number // 목록(찾은 것 · 모든 쪽)에서 몇째, 0부터. 목록 밖이면 -1
  total: number
  outside?: string // 목록 밖일 때 셈 자리의 말
  open: boolean // 펼친 것이 있나 (새로 더하는 폼 포함)
  stepping: boolean // 앞뒤로 넘길 수 있나
  said: string // 저장 · 붙이기 · 복사 알림
  asked: Asked | null
  onStep: (by: 1 | -1) => void
  onClose: () => void
  onEscape: () => void
  floating?: boolean // 길면 떠 있는 스크롤바(ScrollArea)로 민다 — 키워드 · 링크 (#64). 없으면 옆 칸이 제 기본 막대로 (내 로컬 서비스 설정 탭)
  children: ReactNode
}

// 초점이 마지막으로 있던 칸: [계속 고치기]는 그리로 돌아간다
function useStay(asked: Asked | null, onEscape: () => void) {
  const last = useRef<HTMLElement | null>(null)
  return {
    onFocus: (e: FocusEvent) => {
      if (e.target.matches('input, textarea, select, vaadin-select-value-button')) last.current = e.target as HTMLElement
    },
    onStay: () => {
      asked?.stay()
      if (last.current?.isConnected) last.current.focus()
      else onEscape()
    },
  }
}

// 앞뒤 · 알림 · 묻기 줄
type TopProps = Pick<Props, 'label' | 'at' | 'total' | 'stepping' | 'said' | 'asked' | 'outside' | 'onStep' | 'onClose'> & { onStay: () => void }

function DetailTop({ label, at, total, stepping, said, asked, outside = '목록 밖', onStep, onClose, onStay }: TopProps) {
  const prev = at > 0
  const next = at >= 0 ? at < total - 1 : total > 0
  const step = (by: 1 | -1, can: boolean) => (
    <button type="button" className="btn" data-size="sm" data-icon-only aria-label={by < 0 ? `앞 ${label}` : `다음 ${label}`} aria-disabled={!can || undefined} onClick={() => can && onStep(by)}>
      <span aria-hidden="true">{by < 0 ? '‹' : '›'}</span>
    </button>
  )
  return (
    <div className="kb-top">
      <div className="kb-bar">
        {stepping && (
          <span className="kb-bar__step">
            {step(-1, prev)}
            <span className="kb-sec__n">{at < 0 ? `${outside} · ${total}` : `${at + 1} / ${total}`}</span>
            {step(1, next)}
          </span>
        )}
        <span className="kb-bar__said" role="status">
          {said}
        </span>
        <Button label="접기" kind="ghost" size="sm" onClick={onClose} />
      </div>
      {asked && <Ask asked={asked} onStay={onStay} />}
    </div>
  )
}

export function Detail({ asideRef, rowKey, label, at, total, open, stepping, said, asked, outside, onStep, onClose, onEscape, floating, children }: Props) {
  const { onFocus, onStay } = useStay(asked, onEscape)
  const view = useRef<HTMLDivElement>(null) // floating일 때 스크롤되는 상자
  useLayoutEffect(() => {
    const box = floating ? view.current : asideRef.current
    if (box) box.scrollTop = 0 // 다른 줄은 처음부터
  }, [rowKey, asideRef, floating])
  const top = open && <DetailTop {...{ label, at, total, stepping, said, asked, outside, onStep, onClose, onStay }} />
  return (
    <aside
      ref={asideRef}
      className="kb-detail"
      data-floating={floating ? '' : undefined}
      aria-label={`고른 ${label}`}
      onFocus={onFocus}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || (e.target as Element).closest('[opened]')) return // 열린 펼침 판은 제가 닫는다
        e.preventDefault()
        e.stopPropagation()
        if (asked) asked.stay()
        onEscape()
      }}
    >
      {floating ? (
        <ScrollArea className="kb-detail__scroll" ref={view}>
          {top}
          {children}
        </ScrollArea>
      ) : (
        <>
          {top}
          {children}
        </>
      )}
    </aside>
  )
}
