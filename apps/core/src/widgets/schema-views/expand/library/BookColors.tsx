import type { RenderFieldMap } from '@madeleine/ligand'
import { useRef } from 'react'
import { Button, ColorPick, colorName, type Swatch } from '@madeleine/foundry/ui'
import { Cover } from './Faces'
import { colorsOf, contrast, COVER_SWATCHES, inkOn, INK_SWATCHES, READS, type ColorBook } from './look'

// 책의 바탕색 · 글자색 칸 (이슈 #211, docs/plan/plan-book-info.md 16-5절). 비우면 저절로. 두 칸을 짝짓는 것은 look.ts의 pairColors.
// 글자가 잘 읽히지 않으면 알리기만 한다 — 저장은 된다

type Now = ColorBook & { publisher: string }
type Pick = { value: string; onChange: (v: string) => void }

export const colorCells = (now: Now, editing: boolean): RenderFieldMap =>
  editing
    ? {
        coverColor: ({ value, onChange }) => <CoverPick now={now} value={String(value ?? '')} onChange={onChange} />,
        inkColor: ({ value, onChange }) => <InkPick now={now} value={String(value ?? '')} onChange={onChange} />,
      }
    : { coverColor: () => <See value={now.coverColor ?? ''} swatches={COVER_SWATCHES} css={colorsOf(now).cloth} />, inkColor: () => <See value={now.inkColor ?? ''} swatches={INK_SWATCHES} css={colorsOf(now).ink} /> }

const See = ({ value, swatches, css }: { value: string; swatches: readonly Swatch[]; css: string }) => (
  <div className="lig-field">
    <div className="lig-field-view bs-color__see">
      <span className="bs-color__dot" style={{ background: css }} aria-hidden="true" />
      {colorName(value, swatches)}
    </div>
  </div>
)

function CoverPick({ now, value, onChange }: Pick & { now: Now }) {
  return (
    <div className="bs-color">
      <Cover book={now} />
      <ColorPick label="바탕색" swatches={COVER_SWATCHES} value={value} onChange={onChange} auto={colorsOf({ title: now.title, author: now.author }).cloth} free />
    </div>
  )
}

function InkPick({ now, value, onChange }: Pick & { now: Now }) {
  const root = useRef<HTMLDivElement>(null)
  const { cloth, ink } = colorsOf(now)
  const ratio = contrast(cloth, ink)
  const low = ratio < READS
  const said = `${(low ? Math.floor(ratio * 10) / 10 : ratio).toFixed(1)} : 1` // 낮으면 내린다 — 4.46을 4.5라고 하지 않는다
  return (
    <div className="bs-color" ref={root}>
      <ColorPick label="글자색" swatches={INK_SWATCHES} value={value} onChange={onChange} auto={inkOn(cloth)} free />
      <p role="status">{low ? `⚠ 글자가 잘 읽히지 않는다. 글자와 바탕의 대비 ${said} (${READS}부터 또렷하다)` : `글자와 바탕의 대비 ${said}`}</p>
      {low && (
        <Button
          label="글자색을 저절로"
          size="sm"
          onClick={() => {
            onChange('')
            root.current?.querySelector<HTMLElement>('input')?.focus() // 이 단추는 사라진다
          }}
        />
      )}
    </div>
  )
}
