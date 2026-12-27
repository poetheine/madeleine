import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button, ButtonProvider } from '@madeleine/foundry/ui'
import { asking, catchLinks, openNow } from '@/shared/outside'
import { useHomePieces } from '@/widgets/persona-home'
import { Modal } from '@/widgets/persona-home/ui/Modal'

// 브런치 링크를 열기 전에 묻는 창 — 앱에 하나 (이슈 #221). 답은 기억하지 않는다. 묻지 않게 하는 것은 톱니 메뉴에서 (shared/outside/ask-switch.ts)
export function BrunchAsk() {
  const { button } = useHomePieces()
  const href = useSyncExternalStore(asking.listen, asking.now)
  const [opened, setOpened] = useState(false) // 닫은 뒤에도 남겨 둔다 — dialog가 초점을 되돌리게
  if (href && !opened) setOpened(true)
  useEffect(catchLinks, [])
  if (!opened) return null
  return (
    <ButtonProvider value={button}>
      {/* 이 창의 Esc는 이 창만 닫는다 — 뒤에 열린 서랍은 그대로 */}
      <div data-brunch-ask data-takes-esc={href ? true : undefined} onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()}>
        <Modal
          open={!!href}
          small
          title="브런치에 로그인했나?"
          onClose={asking.done}
          actions={
            <>
              <Button label="취소" data-first onClick={asking.done} />
              <Button
                label="열기"
                kind="primary"
                onClick={() => {
                  if (href) openNow(href)
                  asking.done()
                }}
              />
            </>
          }
        >
          <p>로그인하지 않고 열면 조회수가 올라간다.</p>
        </Modal>
      </div>
    </ButtonProvider>
  )
}
