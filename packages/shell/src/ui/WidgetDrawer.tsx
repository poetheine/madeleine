import { Icon } from '@madeleine/icons'
import { useEffect, useLayoutEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { useWidgetBar } from '../model/useWidgetBar'

// 위젯 Drawer 틀 (plan-shell-package.md 3-6 #36 · 3-8 #51, 이슈 #100 걸음 4): 위젯 막대 아래 묶음의 단추가 여는 오른쪽 Drawer.
// 틀(머리 · 핀 · 닫기 · hidden · 밀어 넣기 움직임 · 바깥 누름과 Esc로 닫기)은 여기, 몸(Madeleine은 공통 메모의 글 칸 · 안내 줄 · 저장)은 쓰는 앱이 준다.
// UI 라이브러리의 Drawer를 쓰지 않는다: 포털로 body에 그려지고 열 때마다 새로 올라와 화면 이동 · 핀 전환에서 칸이 이어지지 않고,
// 핀을 꽂은 것도 Esc에 닫힌다 (문서 전체의 Esc를 늘 듣는다). 여기서는 같은 요소의 자리만 핀이 바꾼다 (shell.css의 --rightside-w)

// 쓰는 앱이 주는 것 — ShellFrame의 widgets.drawer
export type ShellDrawer = {
  title: ReactNode // 머리의 제목 (h2)
  titleId: string // 그 h2의 id — Drawer의 aria-labelledby, 몸의 글 칸도 이 id로 이름을 받을 수 있다
  body: ReactNode // 몸 (.widget-drawer__body 안). 처음 열 때 올리고, 닫아도 남는다
  focusId?: string // 손으로 열면 초점을 줄 요소의 id (몸 안의 글 칸)
  notOutside?: string // 눌러도 "바깥"이 아닌 것 (선택자, 앱의 것) — Drawer · 여닫는 단추는 늘 포함
  keepsEsc?: string // Esc를 제가 쓰는 것 (선택자, 앱의 것) — 펼친 메뉴 · [data-takes-esc]는 늘 포함
}

export type WidgetDrawerProps = Omit<ComponentProps<'aside'>, 'className' | 'children' | 'title' | 'id'> &
  Omit<ShellDrawer, 'body'> & {
    suspend?: boolean // 바깥 누름 · Esc로 닫기를 쉰다 (Madeleine 집중 모드 — 숨은 동안)
    children?: ReactNode
  }

export function WidgetDrawer({ title, titleId, focusId, notOutside, keepsEsc, suspend = false, inert, children, ...props }: WidgetDrawerProps) {
  const { open, pinned, docked, byHand, close, togglePin, drawerId } = useWidgetBar()
  const [used, setUsed] = useState(open) // 처음 열 때 올리고 읽는다. 닫아도 칸은 남는다 (되돌리기 기록)
  if (open && !used) setUsed(true)

  // 손으로 열면 칸으로
  useLayoutEffect(() => {
    if (open && byHand && focusId) document.getElementById(focusId)?.focus({ preventScroll: true })
  }, [open, byHand, focusId])

  // 핀이 없으면 바깥을 누르거나 Esc로 닫힌다. 안쪽에서 끌기 시작해 밖에서 놓은 것은 바깥 누름이 아니다
  const light = open && !pinned && !suspend
  useEffect(() => {
    if (!light) return
    // 눌러도 "바깥"이 아닌 것: Drawer · 여닫는 단추(제가 닫는다) + 앱이 더한 것
    const inside = `#${drawerId}, [data-memo-toggle]${notOutside ? `, ${notOutside}` : ''}`
    // Esc를 제가 쓰는 것: 펼친 메뉴 · 할 일이 있다고 표시한 것 + 앱이 더한 것
    const takesEsc = `[role="menu"], [data-takes-esc]${keepsEsc ? `, ${keepsEsc}` : ''}`
    let outside = false
    const onDown = (e: PointerEvent) => {
      outside = e.target instanceof Element && !e.target.closest(inside)
    }
    const onClick = () => {
      if (outside) close()
      outside = false
    }
    // 잡는 차례(capture): 위에 뜬 Drawer가 먼저 닫히고, 아래 화면의 Esc는 다음 번에. 제 Esc를 쓰는 것은 그대로 둔다
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || (e.target instanceof Element && e.target.closest(takesEsc))) return
      e.stopPropagation()
      close()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('click', onClick, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [light, close, drawerId, notOutside, keepsEsc])

  // inert: 닫는 순간부터 탭 차례 · 누르기 · 화면 읽기에서 빠진다 — 나가는 모습은 CSS만 안다 (shell.css "여닫힘")
  return (
    <aside
      inert={inert || !open}
      {...props}
      id={drawerId}
      className="widget-drawer"
      aria-labelledby={titleId}
      hidden={!open}
      data-docked={docked || undefined}
      data-slide={byHand || undefined}
      onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()} // Drawer 안의 Esc(한글 조합 취소 등)가 옆에 열린 페이지 Drawer를 닫지 않게
    >
      {used && (
        <>
          <header className="widget-drawer__head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="drawer__close" aria-label="핀" aria-pressed={pinned} onClick={togglePin}>
              <Icon name="pin" state={pinned ? 'active' : 'default'} /> 핀 {pinned ? '켜짐' : '꺼짐'}
            </button>
            <button type="button" className="drawer__close" aria-label="닫기" onClick={close}>
              닫기 ✕
            </button>
          </header>
          <div className="widget-drawer__body">{children}</div>
        </>
      )}
    </aside>
  )
}
