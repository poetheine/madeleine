import { useEffect, useId, useRef, useState } from 'react'
import './color-pick.css'

// 색을 고르는 부품 (이슈 #211, docs/plan/plan-book-info.md 16-6절): 늘어놓은 색 · 저절로 · 직접 적기 · 컴퓨터의 색 고르는 창. 자리마다 켤 것만 켠다.
// 값은 부르는 쪽의 글 하나다 — '#rrggbb'이거나 색의 이름. '' = 저절로 (auto를 준 자리에서만). 이름인 값은 적는 칸에 옮기지 않는다.
// 화살표는 라디오의 것 그대로다. 적는 동안에는 여섯 자가 다 맞을 때만 값이 바뀌고, 세 자는 칸을 떠나거나 Enter에서 바뀐다 (#1f6…을 치는 중일 수 있다)
export type Swatch = { value: string; label: string; css: string; named?: boolean } // named = 점 옆에 이름도 보인다
type Props = {
  label: string // 화면 읽기에 묶음의 이름. 보이는 이름은 부르는 쪽의 칸에 있다
  swatches: readonly Swatch[]
  value: string
  onChange: (value: string) => void
  auto?: string // 저절로 정해질 색
  free?: boolean // 직접 적기 · 색 고르는 창
}

// 'FFF' · '#FfF' · 'ff00aa' → '#rrggbb'. 아니면 null
export function hexOf(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/^#/, '')
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/.test(s)) return null
  return `#${s.length === 3 ? [...s].map((c) => c + c).join('') : s}`
}

// 고른 색의 이름. 늘어놓은 것에 없으면 적은 값
export const colorName = (value: string, swatches: readonly Swatch[]) => (value ? (swatches.find((s) => s.value === value)?.label ?? value) : '저절로')

const WRONG = '#과 여섯 자로 적는다. 예: #1f63e0'

export function ColorPick({ label, swatches, value, onChange, auto, free = false }: Props) {
  const name = useId()
  const field = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState<string | null>(null) // 적는 동안의 글
  const [told, setTold] = useState(false)
  const wrong = !!typed?.trim() && hexOf(typed) === null
  useEffect(() => field.current?.setCustomValidity(wrong ? WRONG : ''), [wrong]) // 틀린 글을 둔 채 저장하면 폼이 멈춘다 (stopAtRefused)
  const pick = (v: string) => {
    setTyped(null)
    setTold(false)
    onChange(v)
  }
  const settle = () => {
    if (typed === null) return
    if (wrong) return setTold(true)
    const v = hexOf(typed) ?? (auto === undefined ? value : '')
    setTyped(null)
    if (v !== value) onChange(v)
  }
  const all = auto === undefined ? swatches : [{ value: '', label: '저절로', css: auto }, ...swatches]
  return (
    <fieldset className="cpick">
      <legend>
        <span className="sr-only">{label}: </span>
        {colorName(value, swatches)}
      </legend>
      <div className="cpick__row">
        {all.map((s) => (
          <label key={s.value} className="cpick__one" data-auto={s.value === '' || undefined} data-named={s.named} title={s.label}>
            <input type="radio" name={name} checked={value === s.value} aria-label={s.label} onChange={() => pick(s.value)} />
            <span className="cpick__dot" style={{ background: s.css }} />
            {(s.value === '' || s.named) && s.label}
          </label>
        ))}
      </div>
      {free && (
        <div className="cpick__free">
          <input type="color" aria-label={`${label} 색 고르는 창`} value={hexOf(value) ?? hexOf(auto ?? '') ?? '#000000'} onChange={(e) => pick(e.target.value)} />
          <input
            ref={field}
            type="text"
            aria-label={`${label} 직접 적기`}
            aria-invalid={told || undefined}
            aria-describedby={told ? `${name}-wrong` : undefined}
            placeholder="#1f63e0"
            value={typed ?? (value.startsWith('#') ? value : '')}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              const text = e.target.value
              setTyped(text)
              setTold(false)
              const v = hexOf(text)
              if (v && text.trim().replace('#', '').length === 6) onChange(v)
            }}
            onBlur={settle}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && settle()}
            onInvalid={() => setTold(true)}
          />
          {told && (
            <span id={`${name}-wrong`} className="error" role="alert">
              {WRONG}
            </span>
          )}
        </div>
      )}
    </fieldset>
  )
}
