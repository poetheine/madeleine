import type { Line, LineShape } from '../model/types'

// 한 줄 입력 모듈 (docs/plan/plan-memo-module.md 4절 · plan-top-header.md 4-4절 (나)): <input> 하나, 문 · 글자 수 · 저절로 초점 없음, 키의 뜻은 자리가 정한다.
// 여러 줄 칸은 TextField — 서로 코드를 나누지 않는다
type Props = {
  shape: LineShape
  id: string
  name: string
  placeholder?: string
  text: string
  onText: (text: string) => void
  line: Line
}

export function InputModule({ id, name, placeholder, text, onText, line: { onKeyDown, onComposing, ...line } }: Props) {
  return (
    <div>
      <input
        autoComplete="off"
        spellCheck={false}
        {...line}
        id={id}
        name={name}
        type="text"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          onText(e.target.value)
          onComposing((e.nativeEvent as InputEvent).isComposing === true)
        }}
        onCompositionEnd={() => onComposing(false)}
        onKeyDown={(e) => {
          // 한글 조합 중의 Enter · 화살표 · Esc는 입력기 몫. 229: 조합을 끝내는 키가 isComposing 없이 오는 브라우저(Safari)
          if (!e.nativeEvent.isComposing && e.keyCode !== 229) onKeyDown(e)
        }}
      />
    </div>
  )
}
