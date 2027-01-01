import { CARD_SHAPES, shapeOf, spanIn, type HomeCard, type HomeKeyword } from '@schemas/home-cards'
import { CARD_LIMITS, SHORTCUT_COLORS, SHORTCUT_PICS, type HomeFilter, type PageSchema, type ShortcutColor, type ShortcutPic } from '@schemas/page-schema'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { getLabels, LABEL_COLOR_NAMES, normalizeName } from '@/entities/label'
import { pageIdOf, type KeywordRow } from '@madeleine/db/home'
import type { ScreenChoice } from '@madeleine/foundry/part'
import { looksLikeSituation } from '@schemas/situation-schema'
import { Button } from '@madeleine/foundry/ui'
import { addColumn, autoTitle, columnChoices, columnsAt, draftProblems, dropColumn, fieldName, fileOnly, filtersOf, hasLabels, isOwnRead, KEYWORD_KIND, keywordOnly, kindChoices, kindOf, labelOf, lookOf, metaChoices, moveColumn, orderChoices, parseKey, patch, startKeyword, seeCard, seeOf, startSource, whenChoices, whenOf, withFilter, withLook, withSee, withSource, type KeptRow, type Lender, type Look, type RawCard } from '../model/decl'
import type { Spot } from '../model/grid'
import { PAGE_TITLE } from '../model/pages'
import type { Words } from '../model/words'
import type { Worn } from '../model/look'
import type { DrawnPicture, Seen, Styling } from '../model/styling'
import { placeOf, type ScreenName } from './CardFace'
import { LookEdit, lookWord, useLookState, type LookState } from './LookEdit'
import { LookSides } from './LookSides'
import { Modal } from './Modal'
import { useHomePieces } from './pieces'
import { ShortcutIcon } from './ShortcutIcon'

// 카드 더하기 · 고치기 (새 9-6 · 새 9-7의 1): 새 4의 네 단계를 모달에서. 첫 단계만 고르면 놓을 수 있는 카드가 선다.
// 쓰다 만 것(draft)은 부르는 쪽이 지닌다 — 닫아도 사라지지 않고 다시 열면 이어진다. 손잡이가 없는 칸은 보이기만 하고 그대로 둔다
export type Draft = { raw: RawCard; kept?: KeptRow; styling?: Styling } // kept = 세기로 바꾸기 전의 줄 모양 · styling = 꾸밈에서 고르던 것
export type LinkChoice = { id: number; name: string; place: string; received: boolean; why?: string } // why = 열 수 없는 까닭

type Props = {
  open: boolean
  mode: 'add' | 'fix'
  draft: Draft | null
  before?: RawCard // 고치기 전의 글
  onDraft: (d: Draft | null) => void
  hidden: readonly { id: string; title: string }[] // 감춘 카드 — 더할 때만 보인다 (새 9-19)
  onShow: (id: string) => void
  onToBase?: () => void // 기본 카드로 되돌리기 (내 카드가 기본 카드 자리에 섰을 때만)
  words: Words
  persona: string
  pages: readonly PageSchema[]
  lenders?: readonly Lender[] // 상황의 홈에서만: 자료를 내주는 페르소나
  links: readonly LinkChoice[] | null // null = 읽지 못했다
  keywords: readonly KeywordRow[] | null // null = 읽지 못했다
  keywordTo: (id: number) => HomeKeyword
  screens: readonly ScreenChoice[]
  myPages: readonly { id: string; label: string }[] // 이 페르소나의 자유 페이지 — 바로가기로 고른다
  screenName: ScreenName
  cardOf: (raw: RawCard) => HomeCard
  spotOf: (c: HomeCard) => Spot // 지금 놓으면 설 자리
  cols: number // 그 자리의 격자
  face: (c: HomeCard, box: Spot['box'], worn?: Worn | null) => ReactNode // 실제 자료로 그린 카드. worn = 지금 화면의 것 대신 입힐 꾸밈 (미리 보기의 밝은 · 어두운 화면)
  pxOf: (box: Spot['box']) => [w: number, h: number]
  was?: { raw: RawCard; look?: HomeCard['look'] } // 고치기를 켠 때의 글과 홈의 답이 준 꾸밈: 파일 그림의 지문이 거기에 있다
  seen: Seen // 이 창이 그려 보인 배경 그림
  onSeen: (key: string, drawn: DrawnPicture) => void
  onClose: () => void
  onPlace: (raw: RawCard) => void
}

const PREVIEW = 'preview'
const NO_SIZE: [number, number] = [0, 0]
const startShortcut = (to: string, title: string, color: ShortcutColor): RawCard => ({ id: PREVIEW, title, source: { kind: 'shortcut', to }, color })

export function CardDialog({ open, mode, draft, before, onDraft, hidden, onShow, onToBase, words, persona, pages, lenders, links, keywords, keywordTo, screens, myPages, screenName, cardOf, spotOf, cols, face, pxOf, was, seen, onSeen, onClose, onPlace }: Props) {
  const uid = useId()
  const situation = looksLikeSituation(persona) // 상황의 홈: 새 카드는 담긴 것에서 시작하고, 2단계가 "보일 것"이다
  const raw = draft?.raw
  const card = raw && cardOf(raw)
  const problems = card ? draftProblems(card, before) : []
  const [dressing, setDressing] = useState(false) // 꾸밈을 폈다. 처음에는 접혀 있다
  useEffect(() => {
    if (!open) setDressing(false)
  }, [open])
  const shown = open ? raw : undefined // 닫힌 창은 그리지도 읽지도 않는다
  const styling = draft?.styling ?? {}
  const spot = card && spotOf(card)
  const size = spot ? pxOf(spot.box) : NO_SIZE
  const look = useLookState({ raw: shown, before, was, seen, styling, open: dressing && !!shown, size })
  if (look.why) problems.push(look.why)
  const ready = !!card && problems.length === 0
  const set = (next: RawCard, kept = draft?.kept) => onDraft({ raw: next, kept, styling: draft?.styling })
  const kind = raw?.source.kind
  const titleFor = (s: RawCard['source']) => autoTitle(s, { keywordTo, linkName: (to) => shortcutTo(to).title })
  // 화면이 채운 이름인가. 손으로 적은 이름은 무엇을 · 어디를 바꿔도 남긴다. 있는 카드의 "최근 링크" 같은 이름은 사람이 둔 것으로 본다
  const autoName = (r: RawCard) => !r.title.trim() || ((mode === 'add' || r.source.kind !== 'table' || !!keywordOnly(r.source)) && r.title === titleFor(r.source))
  const pick = (next: RawCard) => set(raw ? { ...withSource(raw, next.source), title: autoName(raw) ? next.title : raw.title, ...(next.color ? { color: next.color } : {}) } : next, undefined)

  const firstLink = links?.find((l) => !l.why)
  const shortcutStart = firstLink ? shortcutTo(`link:${firstLink.id}`) : startShortcut(screens[0]?.to ?? '', screens[0]?.label ?? '', 'gray')
  function shortcutTo(to: string): RawCard {
    const link = links?.find((l) => `link:${l.id}` === to)
    // 남이 지은 이름은 저절로 채우지 않는다 (HC31)
    return link ? startShortcut(to, link.received ? '' : link.name, SHORTCUT_COLORS[link.id % SHORTCUT_COLORS.length]) : startShortcut(to, pageIdOf(to) !== null ? PAGE_TITLE : (screens.find((s) => s.to === to)?.label ?? ''), 'gray') // 페이지의 이름은 옮겨 적지 않는다 (FP20)
  }

  // 무엇을 — 여섯까지는 한 줄씩, 넘으면 묶음의 제목을 단다 (새 9-10)
  const groups = kindChoices(persona, pages, lenders, useHomePieces().cards.some((p) => p.shape === 'calendar'))
  const start = (key: string): RawCard => {
    if (key === 'shortcut') return shortcutStart
    const { of, table } = parseKey(key)
    const source = key === 'heading' || key === 'calendar' ? ({ kind: key } as const) : key === KEYWORD_KIND ? startKeyword(keywords?.[0] ? `keyword:${keywords[0].id}` : '') : startSource(table, situation, of)
    return { id: PREVIEW, title: titleFor(source), source }
  }
  const grouped = groups.reduce((n, g) => n + g.items.length, 0) > 6
  const locked = !!raw && kind !== 'table' && kind !== 'shortcut' && kind !== 'heading' && kind !== 'calendar' // 안내 카드: 이름만
  const kept = raw ? fileOnly(raw, pages) : []

  return (
    <Modal
      open={open}
      title={mode === 'add' ? '카드 더하기' : `카드 고치기: ${before?.title ?? ''}`}
      onClose={onClose}
      onSubmit={() => raw && ready && onPlace(raw)}
      actions={
        <>
          <span className="home-dialog__left">
            {draft && (mode === 'add' || raw !== before) && (
              <Button
                label={mode === 'add' ? '처음부터' : '고치기 전으로'}
                onClick={(e) => {
                  onDraft(mode === 'add' || !before ? null : { raw: before })
                  e.currentTarget.closest('form')?.querySelector<HTMLElement>('input')?.focus()
                }}
              />
            )}
            {onToBase && <Button label="기본 카드로 되돌리기" onClick={onToBase} />}
          </span>
          <Button label="닫기" onClick={onClose} />
          <Button label={mode === 'add' ? `${words.to} 놓기` : '이렇게 고치기'} kind="primary" submit disabled={!ready} />
        </>
      }
    >
      {mode === 'add' && hidden.length > 0 && (
        <div className="home-make__hidden" role="group" aria-labelledby={`${uid}-hid`} data-hidden-bar>
          <h4 id={`${uid}-hid`}>감춘 카드</h4>
          {hidden.map((h) => (
            <Button key={h.id} label={`${h.title} 다시 놓기`} size="lg" data-unhide={h.id} onClick={() => onShow(h.id)}>
              <bdi>{h.title}</bdi> 다시 놓기
            </Button>
          ))}
        </div>
      )}
      <div className="home-make">
        <div className="home-make__steps">
          {locked ? (
            <p className="home-hint">{kind === 'document' ? '문서 카드는' : '안내 카드는'} 이름과 꾸밈만 화면에서 고친다</p>
          ) : (
            <fieldset>
              <legend>1. 무엇을</legend>
              {groups.map((g) => (
                <div key={g.name} role={grouped ? 'group' : undefined} aria-label={grouped ? g.name : undefined} className="home-make__group">
                  {grouped && <small>{g.name}</small>}
                  {g.items.map((t) => (
                    <label key={t.key}>
                      <input type="radio" name={`${uid}-t`} value={t.key} checked={!!raw && kindOf(raw.source) === t.key} onChange={() => pick(start(t.key))} /> {t.name} <small>{t.about}</small>
                    </label>
                  ))}
                </div>
              ))}
            </fieldset>
          )}
          {raw && kind === 'table' && (
            <TableSteps
              raw={raw}
              kept={draft.kept}
              uid={uid}
              situation={situation && raw.source.of === undefined}
              drawn={raw.source.of !== undefined}
              pages={pages}
              keywords={keywords}
              keywordWhy={card?.keyword && 'why' in card.keyword ? card.keyword.why : undefined}
              onRaw={set}
              onSee={(source) => set(seeCard(raw, source, before))}
              onKeyword={(filter) => {
                const source = withFilter(raw.source, keywordOnly(raw.source), filter)
                set({ ...raw, source, title: autoName(raw) ? titleFor(source) : raw.title })
              }}
            />
          )}
          {raw && kind === 'calendar' && <CalendarStep raw={raw} uid={uid} onRaw={set} />}
          {raw && kind === 'shortcut' && (
            <Where raw={raw} uid={uid} links={links} screens={screens} myPages={myPages} onPick={(to) => {
              const next = shortcutTo(to)
              const own = !autoName(raw)
              set({ ...raw, source: patch(raw.source, { to }), title: own ? raw.title : next.title, ...(raw.color === undefined ? {} : { color: own || raw.icon ? raw.color : next.color }) })
            }} />
          )}
          {raw && (
            <fieldset>
              <legend>{locked ? '이름' : kind === 'heading' ? '2. 이름' : kind === 'shortcut' || kind === 'calendar' ? '3. 이름' : '4. 이름'}</legend>
              <input type="text" aria-label="카드 이름" value={raw.title} onChange={(e) => set({ ...raw, title: e.target.value })} onFocus={(e) => e.target.select()} />
              {kind === 'shortcut' && pageIdOf(raw.source.to) !== null && raw.title === PAGE_TITLE && <p className="home-hint" data-page-title>그대로 두면 페이지의 지금 이름이 보인다</p>}
            </fieldset>
          )}
          {raw && kind === 'shortcut' && <Picture raw={raw} onRaw={set} />}
          {raw && (
            <details className="home-look" open={dressing} onToggle={(e) => setDressing(e.currentTarget.open)} data-look-edit>
              <summary>
                꾸밈 <small>{lookWord(raw)}</small>
              </summary>
              {dressing && <LookEdit raw={raw} before={before} styling={styling} state={look} problems={card?.lookProblems} onChange={(next, more) => onDraft({ raw: next, kept: draft?.kept, styling: more })} />}
            </details>
          )}
          {kept.length > 0 && <p className="home-hint" data-kept>글에서만 고치는 것 — 그대로 둔다: {kept.join(' · ')}</p>}
          {!raw && <p className="home-hint">하나를 고르면 나머지가 채워진다. 그대로 놓아도 된다</p>}
        </div>
        <section className="home-make__side" aria-labelledby={`${uid}-pre`}>
          <h4 id={`${uid}-pre`}>미리 보기</h4>
          {card && spot ? <Landing card={card} spot={spot} cols={cols} moving={mode === 'add'} place={card.source.kind === 'shortcut' ? placeOf(card.go, screenName) : ''} face={face} look={look} size={size} onSeen={onSeen} /> : <p className="home-hint">아직 없다</p>}
          {problems.length > 0 && (
            <ul className="error home-make__why" role="status">
              {problems.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {raw && (
            <details>
              <summary>같은 카드의 글</summary>
              <pre>{JSON.stringify(mode === 'add' ? patch(raw, { id: undefined }) : raw, null, 2)}</pre>
            </details>
          )}
        </section>
      </div>
    </Modal>
  )
}

// 달력: 안 적은 것은 일요일 · 보임. 처음 값으로 되돌리면 칸을 뺀다
function CalendarStep({ raw, uid, onRaw }: { raw: RawCard; uid: string; onRaw: (r: RawCard) => void }) {
  const put = (over: Record<string, unknown>) => onRaw({ ...raw, source: patch(raw.source, over) })
  return (
    <fieldset data-calendar-step>
      <legend>2. 어떻게</legend>
      <div role="radiogroup" aria-label="한 주의 첫날" className="home-make__group">
        <small>한 주의 첫날</small>
        {([['sunday', '일요일'], ['monday', '월요일']] as const).map(([week, name]) => (
          <label key={week}>
            <input type="radio" name={`${uid}-week`} value={week} checked={(raw.source.week ?? 'sunday') === week} onChange={() => put({ week: week === 'sunday' ? undefined : week })} /> {name}
          </label>
        ))}
      </div>
      <label>
        <input type="checkbox" checked={raw.source.holidays !== false} onChange={(e) => put({ holidays: e.target.checked ? undefined : false })} /> 공휴일 보이기
      </label>
    </fieldset>
  )
}

// 놓이면 설 크기 그대로. 꾸밈을 펴면 같은 카드를 밝은 화면과 어두운 화면으로 나란히
function Landing({ card, spot, cols, moving, place, face, look, size, onSeen }: { card: HomeCard; spot: Spot; cols: number; moving: boolean; place: string; face: Props['face']; look: LookState; size: [number, number]; onSeen: Props['onSeen'] }) {
  const [x, y, w, h] = spot.box
  const word = spotWord(card, spot, cols)
  return (
    <>
      <p className="home-hint" data-landing>
        {y + 1}째 줄 {x + 1}째 칸 · 폭 {w} 높이 {h}
        {moving && word && ` — ${word}`}
        {!moving && ' — 자리는 그대로'}
      </p>
      {place && <p className="home-hint">갈 곳: {place}</p>}
      {look.sides ? <LookSides dress={look.dress} names={look.names} pictures={look.pictures} size={size} face={(worn) => face(card, spot.box, worn)} onSeen={onSeen} /> : face(card, spot.box)}
    </>
  )
}
export const spotWord = (c: HomeCard, s: Spot, cols: number) => {
  const start = spanIn(CARD_SHAPES[shapeOf(c)].start, cols)
  const small = { first: '', smaller: `빈 자리에 맞춰 처음 크기 ${start.w} × ${start.h}보다 작게`, push: '빈 자리가 모자라 최소 크기로' }[s.how]
  return [small, s.moved ? `비켜서는 카드 ${s.moved}` : ''].filter(Boolean).join(' · ')
}

type Steps = { raw: RawCard; kept: Draft['kept']; uid: string; situation: boolean; drawn: boolean /* 페르소나의 자료 */; pages: readonly PageSchema[]; keywords: Props['keywords']; keywordWhy?: string; onRaw: (r: RawCard, kept?: Draft['kept']) => void; onKeyword: (f: HomeFilter) => void; onSee: (next: RawCard['source']) => void }
function TableSteps({ raw, kept, uid, situation, drawn, pages, keywords, keywordWhy, onRaw, onKeyword, onSee }: Steps) {
  const s = raw.source
  const table = s.table ?? ''
  const own = isOwnRead(table)
  const [label, when, only] = [labelOf(s), whenOf(s, pages), keywordOnly(s)]
  const full = filtersOf(s).length >= CARD_LIMITS.filter
  const whens = whenChoices(table, pages)
  const look = lookOf(s)
  const turn = (to: Look) => {
    const next = withLook(s, to, kept)
    source(next.source, next.kept)
  }
  const meta = s.row?.meta ?? []
  const source = (next: RawCard['source'], k = kept) => onRaw({ ...raw, source: next }, k)
  return (
    <>
      <fieldset>
        <legend>{situation ? '2. 보일 것' : '2. 어떤 것만'}</legend>
        {drawn && <p className="home-hint">상황에 담는 자료가 아니라 전부 보인다</p>}
        {own ? (
          <p className="home-hint">차례와 조건이 정해져 있다</p>
        ) : (
          <>
            {only && (
              <PickList
                name={`${uid}-k`}
                label="키워드 찾기"
                now={only.value}
                items={(keywords ?? []).map((k) => ({ key: `keyword:${k.id}`, name: k.term }))}
                onPick={(value) => onKeyword({ field: 'id', is: 'keyword', value })}
                unit="키워드"
              />
            )}
            {only && (keywordWhy || keywords === null || !keywords.length) && <p className="home-hint">{keywordWhy ?? (keywords === null ? '키워드를 읽지 못했다' : '고를 키워드가 없다 — 키워드 화면에서 먼저 더한다')}</p>}
            {situation ? <SeePick s={s} uid={uid} off={seeOf(s) === 'all' && full} onPick={onSee} /> : hasLabels(table) && <LabelPick now={label} off={!label && full} onPick={(f) => source(withFilter(s, label, f))} />}
            <label>
              때{' '}
              <select disabled={!when && full} value={when ? `${when.field}:${when.is}` : ''} onChange={(e) => source(withFilter(s, when, whens.find((w) => w.key === e.target.value)?.filter))}>
                <option value="">가리지 않음</option>
                {whens.map((w) => (
                  <option key={w.key} value={w.key}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            {full && !((situation ? seeOf(s) !== 'all' : label) && when) && <p className="home-hint">조건은 {CARD_LIMITS.filter}개까지</p>}
          </>
        )}
      </fieldset>
      <fieldset>
        <legend>3. 어떻게 보일지</legend>
        <div className="home-make__line">
          {LOOKS.map(([key, name]) => (
            <label key={key}>
              <input type="radio" name={`${uid}-s`} value={key} checked={look === key} onChange={() => turn(key)} /> {name}
            </label>
          ))}
        </div>
        {look !== 'count' && s.row && (
          <>
            {!own && (
              <label>
                차례{' '}
                <select value={s.order?.[0] ?? ''} onChange={(e) => source(patch(s, { order: [e.target.value, ...(s.order ?? []).slice(1).filter((o) => o.replace(/^-/, '') !== e.target.value.replace(/^-/, ''))] }))}>
                  {!s.order?.length && <option value="">정하지 않음</option>}
                  {orderChoices(table, s.order?.[0]).map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {look === 'table' ? <Columns table={table} row={s.row} onRow={(row) => source({ ...s, row })} /> : <div className="home-make__line" role="group" aria-label="곁에 보일 것">
              <span>곁에</span>
              {metaChoices(table, s.row.text).map((f) => {
                const on = meta.includes(f.key)
                return (
                  <label key={f.key}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && meta.length >= CARD_LIMITS.meta}
                      onChange={() => {
                        const next = on ? meta.filter((m) => m !== f.key) : [...meta, f.key]
                        source({ ...s, row: patch(s.row!, { meta: next.length ? next : undefined }) })
                      }}
                    />{' '}
                    {f.name}
                  </label>
                )
              })}
            </div>}
          </>
        )}
      </fieldset>
    </>
  )
}

const LOOKS: [Look, string][] = [['list', '목록'], ['table', '표'], ['count', '세기']]

// 표의 열: 옮기기 · 빼기 · 더하기가 모두 버튼이다. 첫 열과 갈 곳은 정해져 있다 (docs/plan/plan-table-card.md 5-2절)
type Row = NonNullable<RawCard['source']['row']>
function Columns({ table, row, onRow }: { table: string; row: Row; onRow: (r: Row) => void }) {
  const [said, setSaid] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const list = columnsAt(table, row)
  const over = list.length - CARD_LIMITS.columns
  const more = columnChoices(table, row)
  const fixed = [fieldName(table, row.text), ...(table === 'portal.links' ? ['갈 곳'] : [])]
  // 누른 버튼이 없어지므로 초점을 이 묶음에 둔다
  const change = (next: Row, words: string) => {
    onRow(next)
    setSaid(words)
    box.current?.focus()
  }
  return (
    <div ref={box} className="home-make__columns" role="group" aria-label="열" tabIndex={-1}>
      <span>열 {fixed.length + list.length}개</span>
      <ol>
        {fixed.map((name) => (
          <li key={`fixed_${name}`}>
            <span>{name}</span>
            <small>늘 보인다</small>
          </li>
        ))}
        {list.map((col, i) => {
          const [before, after] = [moveColumn(row, i, -1), moveColumn(row, i, 1)]
          return (
            <li key={col.key} data-column={col.key}>
              <span>
                <bdi>{col.name}</bdi>
              </span>
              <Button label={`${col.name} 앞으로`} icon="chevron-up" iconOnly size="sm" disabled={!before} onClick={() => before && onRow(before)} />
              <Button label={`${col.name} 뒤로`} icon="chevron-down" iconOnly size="sm" disabled={!after} onClick={() => after && onRow(after)} />
              <Button label={`${col.name} 열 빼기`} size="sm" onClick={() => change(dropColumn(row, i), `${col.name} 열을 뺐다`)}>
                빼기
              </Button>
            </li>
          )
        })}
      </ol>
      {over > 0 ? (
        <p className="error">
          열이 {over}개 넘친다. 뺄 열을 고른다
        </p>
      ) : (
        <p className="home-hint">좁으면 아래 열부터 숨는다</p>
      )}
      {over < 0 && more.length > 0 && (
        <div className="home-make__line" role="group" aria-label="열 더하기">
          {more.map((f) => (
            <Button key={f.key} label={`${f.name} 열 더하기`} size="sm" data-add-column={f.key} onClick={() => change(addColumn(row, f.key), `${f.name} 열을 더했다`)}>
              + {f.name}
            </Button>
          ))}
        </div>
      )}
      {over === 0 && <p className="home-hint">열은 여기까지다. 하나를 빼면 다른 열을 더할 수 있다</p>}
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  )
}

// 레이블의 이름들. null = 읽지 못했다
function useLabelNames() {
  const [names, setNames] = useState<string[] | null>([])
  useEffect(() => {
    let alive = true
    getLabels('words').then((list) => alive && setNames(list.map((l) => l.name)), () => alive && setNames(null))
    return () => {
      alive = false
    }
  }, [])
  return names
}

// 상황의 홈의 "보일 것": 담긴 것 · 레이블로 거른 것 · 전부 가운데 하나 (docs/spec/spec-situations.md 5-4절).
// 파일에서 담긴 것과 레이블을 함께 적은 카드는 네 번째 줄로 보인다 — 다른 것을 고르기 전까지 그대로 둔다
function SeePick({ s, uid, off, onPick }: { s: RawCard['source']; uid: string; off: boolean; onPick: (next: RawCard['source']) => void }) {
  const names = useLabelNames()
  const see = seeOf(s)
  const value = labelOf(s)?.value ?? ''
  const last = useRef(value) // 다른 것을 골랐다가 돌아와도 고르던 레이블에서 잇는다
  if (value) last.current = value
  const known = names?.find((n) => normalizeName(n) === normalizeName(value))
  const first = last.current || names?.[0]
  const option = (key: typeof see, text: string, about: string, pick?: () => void) => (
    <label>
      <input type="radio" name={`${uid}-see`} value={key} checked={see === key} disabled={see !== key && (!pick || (off && key !== 'all'))} onChange={() => pick?.()} /> {text} <small>{about}</small>
    </label>
  )
  return (
    <>
      {option('held', '이 상황에 담긴 것', '사람이 담은 것만', () => onPick(withSee(s, 'held')))}
      {see === 'both' && option('both', `담긴 것 가운데 레이블 「${value}」`, '파일에서 둘 다 적었다')}
      {option('label', '레이블로 거른 것', names === null ? '레이블을 읽지 못했다' : first ? '담지 않아도 보인다' : '아직 레이블이 없다', first ? () => onPick(withSee(s, { label: first })) : undefined)}
      {see === 'label' && (
        <label>
          레이블{' '}
          <select value={known ?? value} onChange={(e) => onPick(withSee(s, { label: e.target.value }))}>
            {!known && <option value={value}>{value}</option>}
            {names?.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
      {option('all', '전부', '좁히지 않는다', () => onPick(withSee(s, 'all')))}
    </>
  )
}

function LabelPick({ now, off, onPick }: { now?: HomeFilter; off: boolean; onPick: (f?: HomeFilter) => void }) {
  const names = useLabelNames()
  const value = now?.value ?? ''
  const known = names?.find((n) => normalizeName(n) === normalizeName(value))
  return (
    <label>
      레이블{' '}
      <select disabled={off} value={known ?? value} onChange={(e) => onPick(e.target.value ? { field: 'labelIds', is: 'label', value: e.target.value } : undefined)}>
        <option value="">가리지 않음</option>
        {value && !known && <option value={value}>{value}</option>}
        {names?.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      {names === null && <small> 레이블을 읽지 못했다</small>}
    </label>
  )
}

// 찾아서 하나 고르기 — 링크 · 키워드처럼 수가 많은 것. 지금 고른 것은 찾는 말과 상관없이 보인다
type Item = { key: string; name: string; small?: string; words?: string; off?: boolean }
const ITEMS_SHOWN = 60
function PickList({ name, label, now, items, after = [], unit, onPick }: { name: string; label: string; now?: string; items: readonly Item[]; after?: readonly Item[]; unit: string; onPick: (key: string) => void }) {
  const [find, setFind] = useState('')
  const word = find.trim().toLowerCase()
  const hits = (list: readonly Item[]) => list.filter((i) => i.key === now || `${i.name} ${i.words ?? i.small ?? ''}`.toLowerCase().includes(word))
  const found = hits(items)
  const shown = found.slice(0, ITEMS_SHOWN)
  const here = found.find((i) => i.key === now)
  if (here && !shown.includes(here)) shown.unshift(here)
  return (
    <>
      <input type="search" aria-label={label} placeholder={label} value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
      <div className="home-make__links">
        {[...shown, ...hits(after)].map((i) => (
          <label key={i.key} data-off={i.off || undefined}>
            <input type="radio" name={name} value={i.key} checked={now === i.key} disabled={i.off} onChange={() => onPick(i.key)} /> {i.name} {i.small && <small>{i.small}</small>}
          </label>
        ))}
      </div>
      {found.length > ITEMS_SHOWN && <p className="home-hint">{unit} {found.length}개 가운데 {ITEMS_SHOWN}개 — 찾기로 좁힌다</p>}
    </>
  )
}

function Where({ raw, uid, links, screens, myPages, onPick }: { raw: RawCard; uid: string; links: Props['links']; screens: readonly ScreenChoice[]; myPages: Props['myPages']; onPick: (to: string) => void }) {
  return (
    <fieldset>
      <legend>2. 어디를 여나</legend>
      <PickList
        name={`${uid}-l`}
        label={myPages.length ? '저장된 링크 · 화면 · 내 페이지에서 찾기' : '저장된 링크와 화면에서 찾기'}
        now={raw.source.to}
        items={(links ?? []).map((l) => ({ key: `link:${l.id}`, name: l.name, small: `${l.received ? '받은 링크 · ' : ''}${l.why ?? l.place}`, words: l.place, off: !!l.why }))}
        after={[...screens.map((s) => ({ key: s.to, name: s.label, small: '이 앱의 화면', words: '이 앱' })), ...myPages.map((p) => ({ key: `b/${p.id}`, name: p.label, small: '내 페이지', words: '내 페이지' }))]}
        unit="링크"
        onPick={onPick}
      />
      <p className="home-hint">{links === null ? '저장된 링크를 읽지 못했다' : '여기에 없는 주소는 링크 화면에서 먼저 저장한다'}</p>
    </fieldset>
  )
}

function Picture({ raw, onRaw }: { raw: RawCard; onRaw: (r: RawCard) => void }) {
  const icon = raw.icon as HomeCard['icon']
  const color = (raw.color as ShortcutColor | undefined) ?? 'gray'
  return (
    <fieldset>
      <legend>
        4. 그림 <small>안 골라도 된다 — 이름의 첫 글자</small>
      </legend>
      <div className="home-make__pics" role="group" aria-label="앱 안의 그림">
        {(Object.entries(SHORTCUT_PICS) as [ShortcutPic, string][]).map(([pic, name]) => {
          const on = !!icon && 'pic' in icon && icon.pic === pic
          return (
            <Button key={pic} label={name} iconOnly pressed={on} data-pic={pic} onClick={() => onRaw(patch(raw, { icon: on ? undefined : { pic } }))}>
              <ShortcutIcon c={{ title: name, icon: { pic }, color }} />
            </Button>
          )
        })}
      </div>
      <label>
        글자나 이모지{' '}
        {/* 꼴 고름 글자(U+FE0F)는 저장할 때 받지 않는 글자라 뺀다 — 하트 같은 이모지도 그대로 고를 수 있게 */}
        <input type="text" className="home-make__letter" value={icon && 'text' in icon ? icon.text : ''} onChange={(e) => onRaw(patch(raw, { icon: e.target.value ? { text: e.target.value.replace(/\ufe0f/g, '') } : undefined }))} />
      </label>
      <label>
        색{' '}
        <select value={color} onChange={(e) => onRaw(patch(raw, { color: e.target.value }))}>
          {SHORTCUT_COLORS.map((c) => (
            <option key={c} value={c}>
              {LABEL_COLOR_NAMES[c]}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  )
}
