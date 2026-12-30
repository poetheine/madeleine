import { useRef, type KeyboardEvent, type ReactNode, type Ref } from 'react'

// 목록 위 덩어리 (키워드 · 링크 화면이 함께 쓴다, #64 2026-12-21): 이름표 · 찾기 칸 · 레이블 거르기 줄 · 요약 줄 · 알림.
// 칸은 combobox — 목록(listbox)을 가리키고 고른 줄을 aria-activedescendant로 알린다. 가리킬 목록이 없으면(책장 보기) 보통 찾기 칸이다. 키는 부르는 쪽이 받는다 (onKeyDown).
// 무엇을 하는 칸인지(찾거나 더하기 · 찾기만)는 부르는 쪽이 이름표 · 요약 글로 말한다. end = 요약 줄 오른쪽 (링크의 [+ 새로])

type Props = {
  id: string
  label: string
  placeholder: string
  value: string
  inputRef?: Ref<HTMLInputElement>
  onChange: (value: string) => void
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
  listId?: string // 가리키는 목록. 없으면 보통 찾기 칸
  expanded?: boolean
  activeId?: string
  under?: ReactNode // 칸 바로 아래 (새 키워드를 담을 상황)
  filter?: ReactNode
  summary: ReactNode
  end?: ReactNode
  notice?: string
  pick: string
}

export function FindBox({ id, label, placeholder, value, inputRef, onChange, onKeyDown, listId, expanded, activeId, under, filter, summary, end, notice, pick }: Props) {
  // 지우기 단추: 글이 있을 때만, 누르면 비우고 칸으로 초점
  const own = useRef<HTMLInputElement | null>(null)
  const setRef = (el: HTMLInputElement | null) => {
    own.current = el
    if (typeof inputRef === 'function') inputRef(el)
    else if (inputRef) inputRef.current = el
  }
  const clear = () => {
    onChange('')
    own.current?.focus()
  }
  const sum = (
    <p className="kb-find__sum" aria-live="polite">
      {summary}
    </p>
  )
  return (
    <div className="kb-find">
      <label htmlFor={id} className="kb-find__label">
        {label}
      </label>
      <div className="kb-find__field">
        <input
          ref={setRef}
          id={id}
          className="kb-find__input"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          maxLength={200}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          {...(listId === undefined ? { role: 'searchbox' } : { role: 'combobox', 'aria-expanded': expanded, 'aria-controls': listId, 'aria-activedescendant': activeId })}
        />
        {value && (
          <button type="button" className="kb-find__clear" aria-label="찾는 말 지우기" title="찾는 말 지우기" onClick={clear}>
            ✕
          </button>
        )}
      </div>
      {under}
      {filter}
      {end ? (
        <div className="kb-find__foot">
          {sum}
          {end}
        </div>
      ) : (
        sum
      )}
      {notice && (
        <p className="kb-notice" role="status">
          {notice}
        </p>
      )}
      <p className="sr-only" role="status">
        {pick}
      </p>
    </div>
  )
}
