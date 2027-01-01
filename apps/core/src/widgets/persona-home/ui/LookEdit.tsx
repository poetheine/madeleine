import { LOOK_LIMITS, LOOK_NUMBERS, type CardLook, type Dress, type Gradient, type Picture } from '@schemas/card-look'
import { imageFor, paintLook, svgUrl, TOKENS } from '@schemas/card-look-paint'
import { SVG_LIMITS, tilesWell } from '@schemas/card-look-svg'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Button, ColorPick, type Swatch } from '@madeleine/foundry/ui'
import { readCardImages, type CardImageList } from '../api/images'
import type { RawCard } from '../model/decl'
import { useNight } from '../model/look'
import { LOOK_SET_KEYS, LOOK_SETS, type LookSetKey } from '../model/looks'
import { useDots } from '../model/picture'
import { cssLines, dressIn, heldSvg, kindOfImage, picturesIn, printed, printsFrom, svgWhy, toneOf, undress, unseenIn, withImage, withKind, withPart, withSvg, withTone, type ImageKind, type Seen, type Styling } from '../model/styling'
import { readSvg } from '../model/tidy-svg'
import { useDrawn, type Shown } from './LookCompare'
import { useForced } from './LookFace'
import './look-edit.css'

// 카드 더하기 · 고치기 창의 `꾸밈` 자리 (이슈 #264, docs/plan/plan-card-style.md 6절). 고른 것은 날것 카드의 look에만 쓰고, 저장은 홈의 `끝내기`가 한다

// ── 그림 파일의 목록 ── 파일을 쓰려는 동안에만 읽는다. 창을 다시 펴면 다시 읽는다
type Images = { state: 'off' | 'loading' | 'bad' } | ({ state: 'ok' } & CardImageList)
function useImages(on: boolean): { list: Images; again: () => void } {
  const [list, setList] = useState<Images>({ state: 'off' })
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!on) return setList({ state: 'off' })
    const stop = new AbortController()
    setList((was) => (was.state === 'ok' ? was : { state: 'loading' }))
    readCardImages(stop.signal).then((got) => setList({ state: 'ok', ...got }), () => !stop.signal.aborted && setList({ state: 'bad' }))
    return () => stop.abort()
  }, [on, turn])
  return { list, again: () => setTurn((n) => n + 1) }
}

const WHY: Record<Exclude<Shown, 'ok'> | 'lost' | 'list' | 'forced', string> = {
  drawing: '새 그림을 그려 보는 중이다…',
  slow: '새 그림을 1초 안에 그리지 못했다. 홈이 멈출 수 있어 저장하지 않는다. 더 가벼운 그림을 고른다',
  bad: '새 그림을 이 브라우저가 그리지 못해 저장하지 않는다',
  plain: '꾸밈을 끄고 연 화면(?plain)이라 새 그림을 그려 보이지 않는다. 그림을 넣으려면 주소에서 ?plain을 빼고 연다',
  lost: '그림 파일이 폴더에 없거나 받지 못할 파일이다',
  list: '그림 파일의 목록을 읽지 못했다',
  forced: '강제 색 모드라 새 그림을 그려 보일 수 없다. 그림을 넣으려면 그 모드를 끈다',
}
type Before = { raw: RawCard; look?: CardLook } // 홈의 답이 준 이 카드의 그릴 꾸밈
export type LookState = { sides: boolean; dress: Dress; names: readonly Picture[]; pictures: boolean; why?: string; note?: string; images: ReturnType<typeof useImages> }

// 창이 지금 그릴 것과, 저장을 막는 까닭. raw가 없으면 아무것도 읽거나 그리지 않는다. open = 꾸밈을 폈다 · before = 고치기 전의 글 · was = 고치기를 켠 때의 글과 그 그릴 꾸밈
export function useLookState({ raw, before, was, seen, styling, open, size }: { raw?: RawCard; before?: RawCard; was?: Before; seen: Seen; styling: Styling; open: boolean; size: readonly [number, number] }): LookState {
  const own: Dress = raw ? dressIn(raw) : {}
  const names = picturesIn(own)
  const files = names.some((p) => 'file' in p)
  const ask = open || (!!raw && unseenIn(raw, before, seen).length > 0)
  const images = useImages(ask && (files || (open && styling.kind === 'file')))
  const forced = useForced()
  const { list } = images
  const known = printsFrom(seen, was)
  const rowOf = (file: string) => (list.state === 'ok' ? list.images.find((x) => x.name === file) : undefined)
  // 목록의 지문이 본 것과 다르면 그사이 바뀐 파일이다
  const unseen = raw ? unseenIn(raw, before, seen, (i) => !rowOf(i.file) || rowOf(i.file)!.print === known(i)?.print) : []
  const sides = ask || unseen.length > 0
  // 지금 폴더에 있는 것의 지문이 먼저다 → 그사이 바뀐 파일은 다시 그려 보인다
  const ready = !files || !['loading', 'off'].includes(list.state)
  const dress = ready ? printed(own, (i) => {
    const row = rowOf(i.file)
    return row ? { print: row.print, ...(i.fit && { fit: i.fit }) } : known(i)
  }) : null
  const drawn = useDrawn(sides && dress ? { look: dress.look } : undefined, size, DRAW_WAIT)
  const state = !names.length ? 'ok' : !ready ? 'drawing' : !dress ? (list.state === 'bad' ? 'list' : 'lost') : forced && sides ? 'forced' : drawn
  const said = state === 'ok' ? undefined : WHY[state]
  const picking = styling.kind && !own.look?.image ? (styling.kind === 'svg' ? svgWhy(styling) : '이미지 파일을 고른다. 쓰지 않으려면 「없음」으로 둔다') : undefined
  return { sides, dress: dress ?? own, names, pictures: state === 'ok', why: picking ? `배경 이미지: ${picking}` : unseen.length ? (said ?? WHY.drawing) : undefined, note: said, images }
}
const DRAW_WAIT = 250 // ms. 코드를 치는 동안 글자마다 그려 보지 않게

// 고르기의 견본은 준비된 꾸밈의 색에서 가져온다 → 벌을 고른 뒤 다른 벌의 색으로 바꿔 보기 쉽다
const swatch = (value: string, label: string): Swatch => ({ value, label, css: value })
type Part = 'background' | 'title' | 'text' | 'borderColor'
const from = (at: Part, keys = LOOK_SET_KEYS): Swatch[] => keys.flatMap((k) => LOOK_SETS[k].tones.flatMap((t) => (t.look[at] ? [swatch(t.look[at], `${LOOK_SETS[k].name} ${t.name}`)] : [])))
const WHITE = swatch('#ffffff', '흰색')
const FACES = [...from('background', ['tint', 'blocks', 'dawn']), WHITE] // 모눈종이의 셋은 흰색과 가려지지 않는다
const INKS = [...from('title', ['tint', 'paper', 'blocks']), WHITE] // 새벽의 셋도 흰색에 가깝다
const TEXTS = [...from('text', ['tint']), WHITE]
// 지금 값이 늘어놓지 않은 준비된 색이면 그 하나만 더
const withNow = (list: readonly Swatch[], at: Part, value: string | undefined) => {
  const more = list.some((s) => s.value === value) ? undefined : from(at).find((s) => s.value === value)
  return more ? [...list, more] : list
}
const LINES = [...from('borderColor'), ...from('title', ['blocks'])]
const FIRST: Gradient = { angle: 150, stops: ['#def2da', '#d7efff'] }
const CLEAR: Swatch = { value: 'transparent', label: '투명', css: 'repeating-conic-gradient(var(--line-strong) 0 25%, var(--panel) 0 50%) 0 0 / 8px 8px', named: true }
const FAINT = 5 // %. 막대로는 여기까지. 아주 비우는 길은 `투명` 하나다
const dotOf = ({ image, borderColor, background }: CardLook) => (image && 'gradient' in image ? image.gradient.stops[0] : image ? borderColor : background)

type Props = { raw: RawCard; before?: RawCard; styling: Styling; state: LookState; problems?: readonly string[]; onChange: (raw: RawCard, styling: Styling) => void }
export function LookEdit({ raw, before, styling, state, problems, onChange }: Props) {
  const uid = useId()
  const root = useRef<HTMLDivElement>(null)
  const night = useNight()
  const here = night ? 'dark' : 'light'
  const look: CardLook = dressIn(raw).look ?? {}
  const { image } = look
  const tone = toneOf(look)
  const set = tone?.set ?? (raw.look === undefined ? undefined : styling.set)
  const at = tone?.at ?? styling.at ?? 0 // 직접 고친 뒤에는 마지막에 고른 색
  const held: Styling = { ...styling, set, at }
  const put = (over: Parameters<typeof withPart>[1]) => onChange(withPart(raw, over), held)
  const clear = look.opacity === 0
  const dress = (next: LookSetKey | null, to = 0) => onChange(next ? withTone(raw, next, to, set) : withPart(raw, Object.fromEntries(Object.keys((raw.look as object | undefined) ?? {}).map((k) => [k, undefined]))), next ? { set: next, at: to } : {})
  const auto = (bare: CardLook, at: 'title' | 'text') => paintLook({ ...bare, image: image && 'gradient' in image ? image : undefined }, false)[at]

  const kind: ImageKind = image ? kindOfImage(image) : (styling.kind ?? 'none')
  const send = (next: { raw: RawCard; styling: Styling }) => onChange(next.raw, next.styling)
  const gradient = image && 'gradient' in image ? image.gradient : null
  const bend = (over: Partial<Gradient>) => gradient && put({ image: { gradient: Object.fromEntries(Object.entries({ ...gradient, ...over }).filter(([, v]) => v !== undefined)) } })
  const picture = image && !('gradient' in image) ? image : null
  const now = heldSvg(raw, styling)
  const fit = kind === 'svg' ? now.fit : picture?.fit
  const code = now.svg ?? ''
  const typed = kind === 'svg' ? readSvg(code) : null
  const codeWhy = kind === 'svg' && code.trim() && !picture ? svgWhy(now) : undefined
  const small = !!typed && 'svg' in typed && !tilesWell(typed.svg) // 이어 깔 수 없는 SVG
  const { list, again } = state.images
  const fileName = picture && 'file' in picture ? picture.file : ''
  const names = list.state === 'ok' ? list.images : []
  const byFile = [before, raw].find((r) => r && typeof (r.look as CardLook | undefined)?.dark === 'object') // 창은 둘만 고른다. 파일에 따로 적은 값은 바꾸기 전까지 둔다
  const ownDark = byFile && (byFile.look as CardLook).dark
  // 저절로 덮일 막: 미리 보기와 같은 꾸밈(지문으로) · 같은 점으로 센다. 지금 화면의 것이다
  const { dotsOf } = useDots({ limit: Infinity, fresh: true })
  const drawnLook = picture && state.pictures ? state.dress.look : undefined
  const drawnNow = drawnLook && imageFor(drawnLook, night)
  const dots = drawnNow && !('gradient' in drawnNow) ? dotsOf(drawnNow) : null
  const veil = drawnLook && dots ? paintLook(drawnLook, night, dots).veil : undefined
  const css = cssLines(raw)

  return (
    <div ref={root} className="look-edit">
      <fieldset>
        <legend>준비된 꾸밈</legend>
        <div className="look-sets" role="radiogroup" aria-label="준비된 꾸밈">
          <label>
            <input type="radio" name={`${uid}-set`} checked={raw.look === undefined} onChange={() => dress(null)} data-look-set="none" />
            <Thumb dark={night} />
            꾸미지 않음
          </label>
          {LOOK_SET_KEYS.map((k) => (
            <label key={k}>
              <input type="radio" name={`${uid}-set`} checked={set === k} onChange={() => dress(k)} data-look-set={k} />
              <Thumb look={LOOK_SETS[k].tones[set === k ? at : 0].look} dark={night} />
              {LOOK_SETS[k].name}
            </label>
          ))}
        </div>
        {set && (
          <div className="look-tones" role="group" aria-label={`${LOOK_SETS[set].name}의 색`} data-look-tones>
            {LOOK_SETS[set].tones.map((t, i) => (
              <Button key={t.name} label={t.name} size="sm" pressed={tone?.set === set && tone.at === i} onClick={() => dress(set, i)}>
                <span className="look-tones__dot" style={{ background: dotOf(t.look) }} aria-hidden="true" />
                {t.name}
              </Button>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset>
        <legend>배경색</legend>
        <ColorPick label="배경색" swatches={[CLEAR, ...withNow(FACES, 'background', look.background)]} value={look.background ?? (clear ? CLEAR.value : '')} auto={TOKENS.panel[here]} free onChange={(v) => put({ background: v || undefined, ...((clear || v === CLEAR.value) && { opacity: undefined }) })} />
        <Range label="진하기" min={Math.min(FAINT, look.opacity ?? FAINT)} max={LOOK_NUMBERS.opacity} step={FAINT} value={look.opacity ?? 100} unit="%" disabled={!look.background} onChange={(v) => put({ opacity: faintest(v) })} />
      </fieldset>
      <fieldset>
        <legend>배경 이미지</legend>
        <div className="home-make__line" role="radiogroup" aria-label="배경 이미지">
          {KINDS.map(([k, name]) => (
            <label key={k}>
              <input type="radio" name={`${uid}-i`} value={k} checked={kind === k} onChange={() => send(withKind(raw, held, k, { gradient: FIRST }))} /> {name}
            </label>
          ))}
        </div>
        {gradient && (
          <>
            {gradient.stops.map((s, i) => (
              <ColorPick key={i} label={`${i + 1}번째 색`} swatches={withNow(FACES, 'background', s)} value={s} free onChange={(v) => v && bend({ stops: gradient.stops.map((x, n) => (n === i ? v : x)) })} />
            ))}
            <div className="home-make__line">
              <Button label="색 더하기" size="sm" disabled={gradient.stops.length >= LOOK_LIMITS.stops} onClick={() => bend({ stops: [...gradient.stops, gradient.stops.at(-1)!] })} />
              <Button label="끝 색 빼기" size="sm" disabled={gradient.stops.length <= 2} onClick={() => bend({ stops: gradient.stops.slice(0, -1) })} />
            </div>
            <div className="home-make__line" role="radiogroup" aria-label="그라디언트의 모양">
              {([[undefined, '한쪽으로'], ['radial', '오른쪽 위에서 번지게']] as const).map(([shape, name]) => (
                <label key={name}>
                  <input type="radio" name={`${uid}-g`} checked={(gradient.shape === 'radial') === (shape === 'radial')} onChange={() => bend({ shape, angle: undefined })} /> {name}
                </label>
              ))}
            </div>
            {gradient.shape !== 'radial' && <Range label="방향" max={360} step={10} value={gradient.angle ?? 160} unit="도" onChange={(angle) => bend({ angle })} />}
          </>
        )}
        {kind === 'svg' && (
          <>
            <label className="look-edit__code">
              SVG 코드
              <textarea rows={4} spellCheck={false} autoComplete="off" value={code} placeholder='<svg xmlns="http://www.w3.org/2000/svg" …>' aria-invalid={!!codeWhy || undefined} aria-describedby={`${uid}-svg`} onChange={(e) => send(withSvg(raw, held, { svg: e.target.value }))} />
            </label>
            <p id={`${uid}-svg`} role="status" className={codeWhy ? 'error' : 'home-hint'}>
              {codeWhy ? `받을 수 없다: ${codeWhy}` : typed && 'svg' in typed && typed.tidied ? '그림에 보이지 않는 것을 덜어 내고 받았다. 미리 보기로 확인한다' : `그림으로만 그린다. 도형과 색만, ${SVG_LIMITS.bytes / 1024}KB까지. 글자 · 스크립트 · 움직임은 받지 않는다`}
            </p>
          </>
        )}
        {kind === 'file' && (
          <>
            <label className="look-edit__file">
              파일
              <select value={fileName} title={fileName || undefined} disabled={list.state !== 'ok'} data-look-file onChange={(e) => onChange(withImage(raw, e.target.value ? { file: e.target.value, ...(fit && { fit }) } : undefined), { ...held, kind: 'file' })}>
                <option value="">{list.state === 'loading' ? '읽는 중…' : '고르지 않음'}</option>
                {fileName && !names.some((n) => n.name === fileName) && <option value={fileName}>{fileName}</option>}
                {names.map((n) => (
                  <option key={n.name} value={n.name}>
                    {n.name} ({n.w} × {n.h})
                  </option>
                ))}
              </select>
            </label>
            <Button label="목록 다시 읽기" size="sm" onClick={again} />
            <p role="status" className={list.state === 'bad' ? 'error' : 'home-hint'}>
              {list.state === 'bad' ? WHY.list : list.state === 'ok' && !names.length ? '폴더에 쓸 수 있는 그림이 없다. ' : list.state === 'ok' && list.more > 0 ? `앞의 것만 보인다. ${list.more}개는 싣지 않았다. ` : ''}
              {list.state !== 'bad' && <>자료 폴더의 card-images에 넣은 그림이 뜬다. JPG · PNG · WebP, 3MB와 4096px까지. 움직이는 그림은 받지 않는다</>}
            </p>
          </>
        )}
        {(picture || (typed && 'svg' in typed)) && (
          <>
            <div className="home-make__line" role="radiogroup" aria-label="그림을 까는 법">
              {([[undefined, '가득 채우기'], ['tile', '이어 깔기']] as const).map(([to, name]) => (
                <label key={name}>
                  <input type="radio" name={`${uid}-f`} checked={(fit === 'tile') === (to === 'tile')} disabled={to === 'tile' && small} onChange={() => (kind === 'svg' ? send(withSvg(raw, held, { fit: to })) : put({ image: { file: fileName, ...(to && { fit: to }) } }))} /> {name}
                </label>
              ))}
            </div>
            {small && <p className="home-hint">이어 깔려면 &lt;svg&gt;에 width와 height를 {SVG_LIMITS.tile}px부터 적는다</p>}
            {picture && <Range label="그림 가라앉히기" max={LOOK_NUMBERS.veil} step={5} value={look.veil ?? veil ?? 0} unit="%" said={look.veil === undefined ? '저절로' : undefined} onChange={(v) => put({ veil: v })} />}
            {picture && look.veil !== undefined && <Button label="저절로 가라앉히기" size="sm" onClick={() => put({ veil: undefined })} />}
          </>
        )}
        {state.note && picture && <p role="status" className={state.note === WHY.drawing ? 'home-hint' : 'error'} data-look-note>{state.note}</p>}
      </fieldset>
      <fieldset>
        <legend>테두리</legend>
        <Range label="굵기" max={LOOK_NUMBERS.borderWidth} step={1} value={look.borderWidth ?? 1} unit="px" onChange={(v) => put({ borderWidth: v })} />
        <Button label="테두리 없음" size="sm" pressed={look.borderWidth === 0} onClick={() => put({ borderWidth: look.borderWidth === 0 ? undefined : 0 })} />
        <ColorPick label="테두리 색" swatches={withNow(LINES, 'borderColor', look.borderColor)} value={look.borderColor ?? ''} auto={TOKENS.line[here]} free onChange={(v) => put({ borderColor: v || undefined })} />
      </fieldset>
      <fieldset>
        <legend>제목의 색</legend>
        <ColorPick label="제목의 색" swatches={withNow(INKS, 'title', look.title)} value={look.title ?? ''} auto={auto({ ...look, title: undefined }, 'title')} free onChange={(v) => put({ title: v || undefined })} />
      </fieldset>
      <fieldset>
        <legend>본문의 색</legend>
        <ColorPick label="본문의 색" swatches={withNow(TEXTS, 'text', look.text)} value={look.text ?? ''} auto={auto({ ...look, title: undefined, text: undefined }, 'text')} free onChange={(v) => put({ text: v || undefined })} />
      </fieldset>
      <fieldset>
        <legend>어두운 화면에서</legend>
        <div className="home-make__line" role="radiogroup" aria-label="어두운 화면에서">
          <label>
            <input type="radio" name={`${uid}-d`} checked={look.dark === undefined} onChange={() => put({ dark: undefined })} data-look-dark="auto" /> 자동 조절
          </label>
          <label>
            <input type="radio" name={`${uid}-d`} checked={look.dark === 'same'} onChange={() => put({ dark: 'same' })} data-look-dark="same" /> 유지
          </label>
          {ownDark && (
            <label>
              <input type="radio" name={`${uid}-d`} checked={typeof look.dark === 'object'} onChange={() => put({ dark: ownDark })} data-look-dark="file" /> 카드 파일에 적은 값
            </label>
          )}
        </div>
      </fieldset>
      {problems && problems.length > 0 && (
        <div data-look-problems>
          <p className="home-hint">꾸밈에서 뺀 값</p>
          <ul>
            {problems.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {css > 0 && (
        <>
          <p id={`${uid}-css`} className="home-hint" data-css-count>손으로 적은 스타일 {css}줄. 여기서는 고치지 않고 그대로 둔다. 「모두 초기화」는 꾸밈과 이 스타일을 함께 비운다</p>
          <Button
            label="모두 초기화"
            describedBy={`${uid}-css`}
            data-look-reset
            onClick={() => {
              onChange(undress(raw), {})
              root.current?.querySelector<HTMLElement>('[data-look-set="none"]')?.focus() // 이 단추는 사라진다
            }}
          />
        </>
      )}
    </div>
  )
}
const KINDS: [ImageKind, string][] = [['none', '없음'], ['gradient', '그라디언트'], ['svg', 'SVG 코드'], ['file', '이미지 파일']]

// 지금의 꾸밈을 한마디로 — 접은 채로도 보인다
export function lookWord(raw: RawCard): string {
  const look = dressIn(raw).look
  const tone = toneOf(look)
  return tone ? `${LOOK_SETS[tone.set].name} ${LOOK_SETS[tone.set].tones[tone.at].name}` : look ? '직접 고른 것' : '꾸미지 않음'
}

const faintest = (v: number) => (v >= 100 ? undefined : Math.max(FAINT, Math.round(v / FAINT) * FAINT))

type RangeProps = { label: string; min?: number; max: number; step: number; value: number; unit: string; said?: string; disabled?: boolean; onChange: (v: number) => void }
function Range({ label, min = 0, max, step, value, unit, said, disabled, onChange }: RangeProps) {
  const text = said ? `${said} ${value}${unit}` : `${value}${unit}`
  return (
    <label className="look-edit__range">
      {label}
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} />
      <span aria-hidden="true">{text}</span>
    </label>
  )
}

// 벌의 단추 속 작은 카드: 진짜 면과 진짜 제목 색으로 (docs/design/design-card-looks.md 6절)
function Thumb({ look, dark }: { look?: CardLook; dark: boolean }) {
  const p = look && paintLook(look, dark)
  const svg = look?.image && 'svg' in look.image ? look.image.svg : null
  const style = p && { backgroundColor: p.back, backgroundImage: svg ? svgUrl(svg) : (p.image ?? 'none'), backgroundSize: svg ? 'auto' : 'cover', color: p.title, ...(p.borderWidth !== undefined && { borderWidth: p.borderWidth }), ...(p.borderColor && { borderColor: p.borderColor }) }
  return (
    <i className="look-sets__thumb" aria-hidden="true" style={style as CSSProperties | undefined}>
      가
    </i>
  )
}
