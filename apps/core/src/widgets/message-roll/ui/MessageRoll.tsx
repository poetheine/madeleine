import { Icon } from '@madeleine/icons'
import { useState } from 'react'
import { useMock, useTerms } from '@madeleine/foundry/lib'
import { usePersona, type PersonaMessage } from '@madeleine/foundry/persona'

// 메시지 줄: 페르소나의 문구 가운데 하나를 보이고 그대로 둔다. 저절로 넘어가지 않는다 — 사람이 하지 않았는데 화면이 움직이면 시선을 빼앗는다.
// 닫기 없음 · 보기만. 색은 어느 문구나 같다(styles.css). 다른 것은 아이콘뿐

// 페르소나가 바뀌면 App이 key로 다시 그린다 → 그때 새로 고른다
export function MessageRoll() {
  const persona = usePersona()
  const [pick] = useState(Math.random) // 처음 한 번만. 페르소나 정의가 새로 와도 보이던 문구가 바뀌지 않게
  const messages: PersonaMessage[] = persona.messages?.length ? persona.messages : [{ text: persona.note, icon: 'info-circle' }]
  const message = messages[Math.floor(pick * messages.length)]
  // 갈무리 보기: 문구의 출처(도구 설명)에는 책 폴더 경로가 든다 — 켬이면 빼고 문구만 (plan-capture-safe 4절 2와 같은 결)
  const mock = useMock()
  const capture = mock.on && !mock.forced // 시안 공간의 늘 켬은 지금 그대로
  const terms = useTerms() // 출처는 만드는 사람의 문서 자리라, 그 말을 보이지 않는 판에서는 뺀다
  return (
    <div className="message-roll">
      <p className="message-roll__line" title={capture || !terms ? undefined : message.source}>
        <Icon name={message.icon ?? 'info-circle'} />
        <span>{message.text}</span>
      </p>
    </div>
  )
}
