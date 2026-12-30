import { NoticeCommand } from '@madeleine/shell'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { putOff, useApiBehind } from '@/shared/api-behind'
import { PUBLIC_EDITION, START_COMMAND } from '@/shared/config/notice'
import './api-behind.css'

const [WHAT, WHAT_OBJ] = PUBLIC_EDITION ? ['앱', '앱을'] : ['API', 'API를'] // 공개판에서는 켜는 것이 앱 하나다

// 화면만 새로 짓고 API는 옛 코드로 돌 때의 한 줄 (이슈 #251, docs/spec/spec-api-behind.md 2절). 본문 칸의 맨 위에 선다.
// 다시 켜는 단추는 두지 않는다 — 언제 켤지는 사람이 정한다. 명령 칸은 안내 쪽의 것 그대로
export function ApiBehind() {
  const on = useApiBehind()
  const place = useRef<HTMLDivElement>(null)
  // 알리는 자리(role=status)는 늘 서 있어야 화면 읽기가 새 글을 읽는다
  return (
    <div ref={place} tabIndex={-1} role="status" className="api-behind-place" data-api-behind={on || undefined}>
      {on && <Line place={place} />}
    </div>
  )
}

function Line({ place }: { place: RefObject<HTMLElement | null> }) {
  const [open, setOpen] = useState(false)
  const [holds, setHolds] = useState(false)
  const box = useRef<HTMLElement>(null)
  // 끊기는 것은 지금 켜져 있는(옛) API의 세션이다 → 그 API에게 묻는다. 답이 없거나 모르면 끊긴다고 말한다 (#219)
  useEffect(() => {
    if (PUBLIC_EDITION) return
    let on = true
    fetch('/api/term/roots')
      .then((r) => r.json())
      .then((v: { holds?: unknown }) => on && setHolds(v.holds === true))
      .catch(() => undefined)
    return () => {
      on = false
    }
  }, [])
  // 사라질 때 초점이 안에 있었으면 늘 서 있는 자리로 — body로 떨어지면 키보드가 화면의 맨 앞에서 다시 시작한다. 치우기는 이 줄이 문서에서 빠지기 전에 돈다
  useLayoutEffect(
    () => () => {
      if (box.current?.contains(document.activeElement)) place.current?.focus({ preventScroll: true })
    },
    [place],
  )
  return (
    <section ref={box} className="api-behind" aria-label={`${WHAT} 다시 켜기`}>
      <div className="api-behind__line">
        <p>{WHAT_OBJ} 다시 켜면 새 버전이 적용된다</p>
        <div className="api-behind__buttons">
          <button type="button" className="notice__action" aria-expanded={open} aria-controls="api-behind-how" onClick={() => setOpen(!open)}>
            켜는 법
          </button>
          <button type="button" className="notice__action" onClick={putOff}>
            나중에
          </button>
        </div>
      </div>
      <div id="api-behind-how" className="api-behind__how" hidden={!open}>
        {/* 공개판에는 웹 터미널이 없다 */}
        {!PUBLIC_EDITION && <p>{holds ? '세션 이력에서 연 세션은 다시 켜도 계속 돈다. 에이전트 공간의 터미널은 끊긴다.' : '다시 켜면 웹 터미널의 세션이 끊긴다.'}</p>}
        <NoticeCommand text={START_COMMAND} label={`${WHAT_OBJ} 켠 터미널에서 Ctrl+C로 끈 뒤 다시 켠다`} />
      </div>
    </section>
  )
}
