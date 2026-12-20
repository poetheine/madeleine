import type { Memo } from '@/entities/memo'
import { Icon } from '@madeleine/icons'
import { titleOf, when } from '../lib/text'

type Props = {
  id: string
  memo: Memo
  whose?: string
  unsaved: boolean
  gone?: boolean
  elsewhere?: boolean // 이 문서의 다른 자리에서 고치는 중
  fixed?: boolean // 여기서 방금 고쳤다
  stop: boolean // Tab이 서는 줄
  onFocus: () => void
  onOpen: () => void
  onCopy: () => void
}

// 목록 한 줄: 누르면 그 자리에서 열어 고친다. 줄 사이는 화살표로 옮긴다 (MemoList) — Tab은 한 줄에만 선다.
// 복사의 이름은 "복사 + 그 줄의 제목"이다. 글을 속성에 옮겨 적지 않고 제목 칸을 가리킨다
export function MemoRow({ id, memo, whose, unsaved, gone, elsewhere, fixed, stop, onFocus, onOpen, onCopy }: Props) {
  const { title, more } = titleOf(memo.text)
  const tabIndex = stop ? 0 : -1
  return (
    <li className="memo-row" onFocus={onFocus}>
      <button type="button" id={id} className="memo-row__open" tabIndex={tabIndex} onClick={onOpen}>
        <span className="memo-row__title">
          <span id={`${id}-title`} dir="auto">
            {title}
          </span>
          {more > 0 && <small>+{more}줄</small>}
        </span>
        <small>
          {whose && <span data-whose>{whose} · </span>}
          {elsewhere ? <b>다른 자리에서 고치는 중 · </b> : gone ? <b>고치던 글 · 원본은 다른 탭에서 지움 · </b> : unsaved && <b>고치던 글 있음 · </b>}
          {fixed && <b>방금 고침 · </b>}
          {memo.otherTab && <b>다른 탭에서 고친 글 · </b>}
          {memo.elsewhere && <b>다른 곳에서 먼저 바뀐 글 · </b>}
          {memo.refused && <b>옮기지 못함: {memo.refused} · </b>}
          {when(memo.updatedAt)}
        </small>
      </button>
      {/* 공통 버튼은 tabIndex를 받지 않아 같은 클래스로 그린다 */}
      <button type="button" id={`${id}-copy`} className="btn memo-row__copy" data-kind="ghost" data-size="sm" data-icon-only title="복사" aria-label="복사" aria-labelledby={`${id}-copy ${id}-title`} tabIndex={tabIndex} onClick={onCopy}>
        <Icon name="copy" />
      </button>
    </li>
  )
}
