import { Button } from '@madeleine/foundry/ui'

// 재생 줄. 막대의 한 칸 = 한 장
type Props = { at: number; count: number; playing: boolean; ready: boolean; text: string; toggle: () => void; step: (by: number) => void; seek: (at: number) => void }
export function Transport({ at, count, playing, ready, text, toggle, step, seek }: Props) {
  return (
    <div className="sf-transport">
      <Button label={playing ? '멈춤' : '재생'} title="빈칸" disabled={!ready} onClick={toggle} />
      <Button label="앞 장" title="←" disabled={!ready || at <= 0} onClick={() => step(-1)} />
      <Button label="다음 장" title="→" disabled={!ready || at >= count - 1} onClick={() => step(1)} />
      <input type="range" min={0} max={Math.max(1, count - 1)} step={1} value={at} disabled={!ready} aria-label="재생 자리" aria-valuetext={text} onChange={(e) => seek(Number(e.currentTarget.value))} />
      <output className="sf-num">{text}</output>
    </div>
  )
}
