import { useEffect, useRef } from 'react'
import { usePersonas } from '@madeleine/foundry/persona'
import { Button } from '@madeleine/foundry/ui'
import { hasSample } from '../model/sample'

// 예시로 채운 홈의 위에 늘 있는 띠: 저장된 것이 아니라는 말 · 누구의 홈인지 · 걷기. 페르소나를 실제로 바꾸지 않는다 — 여기서 보는 것만 바뀐다
export function SampleBar({ who, onWho, onEnd }: { who: string; onWho: (id: string) => void; onEnd: () => void }) {
  const list = usePersonas().filter((p) => hasSample(p.id))
  const end = useRef<HTMLElement>(null)
  useEffect(() => end.current?.focus(), []) // 누른 단추가 사라졌다 → 돌아갈 길로
  return (
    <div className="home-sample" role="group" aria-label="예시" data-sample>
      <p>
        <b>예시로 채운 홈이다.</b> 저장된 것이 아니다. 내 것을 하나 저장하면 저절로 걷힌다.
      </p>
      {list.length > 1 && (
        <div className="home-tools" role="group" aria-label="누구의 홈">
          {list.map((p) => (
            <Button key={p.id} label={p.label} size="sm" pressed={p.id === who} data-sample-who={p.id} onClick={() => onWho(p.id)} />
          ))}
        </div>
      )}
      <Button ref={end} label="예시 걷기" size="sm" data-sample-end onClick={onEnd} />
    </div>
  )
}
