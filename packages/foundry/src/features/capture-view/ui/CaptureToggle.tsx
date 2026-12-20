import { Icon } from '@madeleine/icons'
import { useMock } from '../../../shared/lib'
import { ARIA_KEYS, KEY_TEXT } from '../model/keys'

// 머리 오른쪽(메모 단추 옆)의 갈무리 보기 단추 (plan-capture-safe 정한 것 2 (가) · 15). 아이콘 단추 — 켬은 aria-pressed와 테두리 색 + 상태바 알약(글)으로.
// 이름은 늘 "갈무리 보기" (눌림 상태가 켬 · 끔을 말한다)
export function CaptureToggle() {
  const { on, available, toggle } = useMock()
  if (!available) return null
  return (
    <button
      type="button"
      className="app-header__button capture-toggle"
      aria-label="갈무리 보기"
      aria-pressed={on}
      aria-keyshortcuts={ARIA_KEYS}
      title={`갈무리 보기 ${on ? '켬' : '끔'} — 찍기 전에 비공개 값을 가린다 (${KEY_TEXT})`}
      onClick={toggle}
      data-capture-toggle
    >
      <Icon name="camera" />
    </button>
  )
}
