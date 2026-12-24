import { useEffect, useImperativeHandle, useRef, type KeyboardEvent, type Ref } from 'react'

// 여러 줄 글 칸 하나 (docs/plan/plan-memo-module.md 4절, plan-memo-pruning.md 11절 "첫 걸음이 격자를 막지 않게"). 무엇의 글인지 모른다 —
// 단추 · 글자 수 · 저장 · 여백은 감싸는 쪽이 갖고, 크기는 놓인 그릇이 정한다.
// 맡는 것: 치기 · 한글 조합 · Enter는 줄바꿈 · ⌘/Ctrl+Enter는 자리가 준 일(onCommand) — 조합 중에 눌러도 조합을 끝낸 글로 한 번만

// 글자 수 — 한글 · 그림 글자를 한 자로 (UTF-16 길이가 아니라 코드 포인트)
export const countChars = (s: string) => [...s].length

export type TextFieldHandle = {
  focus: () => void
  // 조합이 끝난 글로 일을 한다. 조합 중이면 끝내고(글자가 빠지거나 겹치지 않게) 그다음에, 아니면 바로
  settled: (then: (text: string) => void) => void
}

type Props = {
  id: string
  name: string
  labelledBy: string
  describedBy?: string
  placeholder?: string
  text: string
  onText: (text: string) => void
  onComposing?: (composing: boolean) => void
  onCommand?: (text: string) => void // ⌘/Ctrl+Enter. 없으면 키도 아무 일 없음
  autoFocus?: boolean
  readOnly?: boolean // 잠가도 글과 초점은 남는다
  raw?: boolean // 맞춤법 검사 · 자동 고침 · 첫 글자 크게를 끈다 (명령을 쓰는 칸)
  ref?: Ref<TextFieldHandle>
}

const SETTLE_MS = 100 // 조합 끝 사건이 오지 않는 브라우저에서도 멈추지 않게
const SAME_PRESS_MS = 250 // 한 번 눌렀는데 조합 끝에 키가 한 번 더 오는 브라우저가 있다

export function TextField({ id, name, labelledBy, describedBy, placeholder, text, onText, onComposing, onCommand, autoFocus = true, readOnly, raw, ref }: Props) {
  const el = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)
  const pressed = useRef(0) // 마지막으로 받은 ⌘/Ctrl+Enter의 때

  // 있던 글을 이어 쓰게 커서는 끝에 (그냥 두면 맨 앞에 선다). 처음 그릴 때 한 번
  useEffect(() => {
    const field = el.current
    if (field && document.activeElement === field) field.setSelectionRange(field.value.length, field.value.length)
  }, [])

  function settled(then: (text: string) => void, late = false) {
    const field = el.current
    if (!field) return
    if (!composing.current && !late) return then(field.value)
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.clearTimeout(limit)
      then(field.value)
    }
    // 끝 사건과 마지막 글자가 칸에 드는 차례가 브라우저마다 다르다 — 둘 다 지난 다음 차례에 읽는다.
    // 입력기가 스스로 끝내기를 기다린다: 곧바로 초점을 빼면 브라우저가 글자를 확정하고 맥 입력기가 같은 글자를 또 넣는다. 끝내지 않을 때만 뺀다
    const ended = () => window.setTimeout(finish)
    const limit = window.setTimeout(
      () => {
        if (composing.current) field.blur()
        ended()
      },
      composing.current ? SETTLE_MS : 0,
    )
    if (composing.current) field.addEventListener('compositionend', ended, { once: true })
  }
  useImperativeHandle(ref, () => ({ focus: () => el.current?.focus(), settled }))

  function mark(on: boolean) {
    composing.current = on
    onComposing?.(on)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // 조합 중에는 키 이름이 다르게 올 수 있어 글쇠 자리(code)로도 본다
    if (!(e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter')) {
      pressed.current = 0 // 다른 글쇠가 사이에 왔으면(⌘를 새로 누름까지) 새로 누른 것이다
      return
    }
    if (!(e.ctrlKey || e.metaKey) || !onCommand) return
    e.preventDefault()
    const again = e.repeat || (pressed.current > 0 && e.timeStamp - pressed.current < SAME_PRESS_MS)
    pressed.current = e.timeStamp
    if (again) return
    // 229: Safari는 조합 끝 사건이 먼저 오고 이 키가 isComposing 없이 온다
    const late = e.nativeEvent.isComposing || e.keyCode === 229
    settled((now) => {
      if (late && document.activeElement !== el.current) el.current?.focus() // 조합을 끝내느라 잃은 초점
      onCommand(now)
    }, late)
  }

  return (
    <textarea
      ref={el}
      id={id}
      name={name}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      autoComplete="off"
      autoFocus={autoFocus}
      {...(raw && { spellCheck: false, autoCorrect: 'off', autoCapitalize: 'off' })}
      readOnly={readOnly}
      placeholder={placeholder}
      value={text}
      onChange={(e) => onText(e.target.value)}
      onCompositionStart={() => mark(true)}
      onCompositionEnd={() => mark(false)}
      onKeyDown={onKeyDown}
    />
  )
}
