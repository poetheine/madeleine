// 화면에서 홈을 고치는 동작 — 순수 함수 (docs/security/security-home-cards.md HC5 ~ HC9 · HC18). 파일은 쓰지 않는다 (apps/core-api/src/home/store.ts가 쓴다).
// 날것 파일에서 동작이 맡은 자리만 바꾼다: 다른 카드(틀린 카드도) · note · $schema · 모르는 칸은 값 그대로 (HC7)
import { cleanDress, filesIn, layersOf, LOOK_FITS, pictureOf, undrawnParts, withDress, withoutPictures, type Dress, type Picture } from '../../../schemas/card-look.ts'
import { readDots } from '../../../schemas/card-look-paint.ts'
import { CARD_ID_RE, checkBox, GRID_COLS, gridOf, growBox, HOME_LIMITS, MEMO_ID, regridBox, type HomeBox, type Span } from '../../../schemas/home-cards.ts'
import type { HomePageSchema, PageSchema } from '../../../schemas/page-schema.ts'
import { quote, unknownKeys } from '../../../schemas/unknown-keys.ts'
import { canonical, keptFor, PRINT, printOf, type Confirmed, type ConfirmedCard, type FilePrint, type KeptPicture } from './home-confirm.ts'
import { bytesPrint, HOME_FILE_MAX, layer, parseHome, type ConfirmedFile, type HomeFile } from './home-file.ts'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

// 400 = 보낸 것이 틀림 · 409 = 지금 파일과 맞지 않음
export class HomeEditError extends Error {
  status: 400 | 409
  reasons: string[]
  constructor(status: 400 | 409, reasons: string | string[]) {
    super('home edit')
    this.status = status
    this.reasons = Array.isArray(reasons) ? reasons : [reasons]
  }
}

// ── 동작 (한 요청에 여럿 — 모두 되거나 모두 안 됨) ──
//   card-add = 새 카드 (id가 이미 있으면 409) · card-save = 있는 카드를 통째로 (내 카드, 또는 기본 카드를 처음 고칠 때)
//   card-remove = 내 카드 지우기 (기본과 같은 id면 기본으로 돌아감) · hide · show(다시 놓기) · layout = 적은 카드의 자리만 바꿈, null이면 자리를 지움
//   shown = 그 카드의 꾸밈 창이 그려 보인 그림 (card-add · card-save에만). 카드 파일에는 적히지 않는다
export const OPS_MAX = 100
const OP_KEYS: Record<string, readonly string[]> = {
  'card-add': ['op', 'card', 'shown'],
  'card-save': ['op', 'card', 'shown'],
  'card-remove': ['op', 'id'],
  hide: ['op', 'id'],
  show: ['op', 'id'],
  layout: ['op', 'boxes'],
}
export type CardRaw = Obj & { id: string }
export type HomeOp =
  | { op: 'card-add'; card: CardRaw; shown?: Drawn[]; at?: number } // at = 목록에서의 차례. 안에서만 쓴다 (없어진 카드를 되돌릴 때) — 요청으로는 받지 않는다
  | { op: 'card-save'; card: CardRaw; shown?: Drawn[]; at?: number }
  | { op: 'card-remove'; id: string }
  | { op: 'hide'; id: string }
  | { op: 'show'; id: string }
  | { op: 'layout'; boxes: Obj }

// 창이 그려 보인 그림 하나: SVG는 다듬은 글의 지문(svg), 파일은 내용의 지문(print)과 센 색. 글도 이름도 아니다 — 서버가 제 눈으로 읽은 것의 지문과 견준다 (docs/security/security-card-style.md CS10 · CS12)
export type Drawn = { svg: string; fit?: KeptPicture['fit'] } | Omit<KeptPicture, 'file'>
const DRAWN_MAX = 2 // 밝은 화면과 어두운 화면
// 색은 브라우저가 센 값이다 → 꼴과 개수가 맞지 않으면 버리고 지문만 적는다. 기다릴지를 정하는 데에는 쓰지 않는다
export function parseDrawn(raw: unknown, at: string, svgToo = false): Drawn[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw) || raw.length > DRAWN_MAX) throw new HomeEditError(400, `${at}: 창에서 본 그림의 목록 (둘까지)`)
  return raw.map((p) => {
    const bad = new HomeEditError(400, `${at}: 그림의 지문과 까는 법`)
    if (!isObj(p) || (p.fit !== undefined && !LOOK_FITS.some((f) => f === p.fit))) throw bad
    const fit = p.fit !== undefined && { fit: p.fit as KeptPicture['fit'] }
    if (svgToo && typeof p.svg === 'string' && PRINT.test(p.svg) && p.print === undefined) return { svg: p.svg, ...fit }
    if (typeof p.print !== 'string' || !PRINT.test(p.print) || p.svg !== undefined) throw bad
    return { print: p.print, ...fit, ...(readDots(p.dots) && { dots: p.dots as string }) }
  })
}
export const filePrints = (shown: readonly Drawn[] = []): Omit<KeptPicture, 'file'>[] => shown.flatMap((s) => ('print' in s ? [s] : []))
// 카드에 적힌 그림이 창이 그려 보인 그 그림인가. 견주는 지문은 서버가 카드의 글과 폴더의 파일에서 스스로 센 것이다
export const drawnIn = (shown: readonly Drawn[] = [], files: FilePrint) => (p: Picture): boolean => {
  if ('svg' in p) return shown.some((s) => 'svg' in s && s.fit === p.fit && s.svg === bytesPrint(p.svg))
  const now = 'file' in p ? files(p.file) : null
  return now !== null && filePrints(shown).some((s) => s.fit === p.fit && s.print === now)
}

function parseOp(o: unknown, at: string): HomeOp {
  if (!isObj(o) || typeof o.op !== 'string' || !Object.hasOwn(OP_KEYS, o.op)) throw new HomeEditError(400, `${at}.op: 아는 동작이 아니다 — ${Object.keys(OP_KEYS).join(' · ')}`)
  const extra = unknownKeys(at, o, OP_KEYS[o.op])
  if (extra.length) throw new HomeEditError(400, extra)
  if (o.op === 'layout') {
    if (!isObj(o.boxes)) throw new HomeEditError(400, `${at}.boxes: { "카드 id": [x, y, 폭, 높이] 또는 null }`)
  } else if (o.op === 'card-add' || o.op === 'card-save') {
    if (!isObj(o.card) || typeof o.card.id !== 'string' || !CARD_ID_RE.test(o.card.id)) throw new HomeEditError(400, `${at}.card: id가 있는 카드 하나`)
    return { ...o, ...(o.shown !== undefined && { shown: parseDrawn(o.shown, `${at}.shown`, true) }) } as HomeOp
  } else if (typeof o.id !== 'string' || !CARD_ID_RE.test(o.id)) throw new HomeEditError(400, `${at}.id: 카드 id`)
  return o as HomeOp
}

export function parseOps(raw: unknown): HomeOp[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > OPS_MAX) throw new HomeEditError(400, `ops: 동작의 목록 (1 ~ ${OPS_MAX}개)`)
  return raw.map((o, i) => parseOp(o, `ops[${i}]`))
}

export type Edited = { raw: Obj; saved: string[] }

const idOf = (c: unknown) => (isObj(c) ? c.id : undefined)
const without = (o: Obj, id: string): Obj => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id))
function listOf(raw: Obj, k: 'cards' | 'hidden'): unknown[] {
  const v = raw[k]
  if (v === undefined) return []
  if (!Array.isArray(v)) throw new HomeEditError(409, `${k}가 목록이 아니라 화면에서 고칠 수 없다 — 파일에서 먼저 고친다`)
  return [...v]
}

// waitingHidden = 화면 밖에서 풀려 감춘 채로 기다리는 카드 (파일의 hidden에는 이미 없다)
export function applyOps(file: HomeFile, base: HomePageSchema, ops: readonly HomeOp[], waitingHidden: readonly string[] = []): Edited {
  if (file.state === 'bad' && !file.over) throw new HomeEditError(409, `내 카드 파일을 읽지 못해 저장하지 않는다 — ${file.why}`)
  // 카드가 한도를 넘친 파일: 지우기만 — 기본 홈이 그려지고 있어 다른 동작은 무엇을 고치는지 보이지 않는다
  if (file.state === 'bad' && ops.some((o) => o.op !== 'card-remove')) throw new HomeEditError(409, `${file.why}. 먼저 카드를 지운다`)
  const raw: Obj = file.state === 'none' ? { persona: base.persona } : { ...(file.state === 'bad' ? file.over! : file).raw }
  // 이 판이 모르는 격자의 파일에는 쓰지 않는다 — 어느 격자의 수로 적을지 몰라 배치가 섞인다
  if (!gridOf(raw.grid).known) throw new HomeEditError(409, 'grid.cols가 이 판이 모르는 격자라 화면에서 고칠 수 없다 — 파일은 그대로 둔다. 파일에서 고친다')
  const cards = listOf(raw, 'cards')
  let hidden = listOf(raw, 'hidden')
  if (raw.layout !== undefined && !isObj(raw.layout)) throw new HomeEditError(409, 'layout이 { } 꼴이 아니라 화면에서 고칠 수 없다 — 파일에서 먼저 고친다')
  let layout: Obj = { ...raw.layout }
  const inBase = new Set(base.sections.map((s) => s.id))
  const exists = (id: string) => inBase.has(id) || cards.some((c) => idOf(c) === id)
  const saved = new Set<string>()

  for (const o of ops) {
    if (o.op === 'layout') {
      for (const [id, box] of Object.entries(o.boxes)) {
        if (box === null) layout = without(layout, id)
        else if (id === MEMO_ID || exists(id)) layout = { ...layout, [id]: box }
        else throw new HomeEditError(409, `${quote(id)}은 없는 카드라 자리를 저장하지 않는다`)
      }
    } else if (o.op === 'card-add' || o.op === 'card-save') {
      const { id } = o.card
      if (o.op === 'card-add' && exists(id)) throw new HomeEditError(409, `"${id}"은 이미 있는 카드다 — 덮지 않는다`)
      if (o.op === 'card-save' && !exists(id)) throw new HomeEditError(409, `"${id}"은 없는 카드다 — 그사이 지워졌을 수 있다`)
      const i = cards.findIndex((c) => idOf(c) === id)
      if (i >= 0) cards[i] = o.card
      else cards.splice(Math.min(o.at ?? cards.length, cards.length), 0, o.card)
      saved.add(id)
    } else if (o.op === 'card-remove') {
      const { id } = o
      const i = cards.findIndex((c) => idOf(c) === id)
      if (i < 0) throw new HomeEditError(409, inBase.has(id) ? `"${id}"은 기본 카드다 — 지우지 않고 감춘다` : `"${id}"은 없는 카드다`)
      cards.splice(i, 1)
      saved.delete(id)
      if (!exists(id)) {
        // 기본에도 없는 카드: 배치와 감춤의 줄도 함께 (사용자가 지운 것이라 돌아오지 않는다)
        layout = without(layout, id)
        hidden = hidden.filter((h) => h !== id)
      }
    } else {
      const { id } = o
      if (!exists(id)) throw new HomeEditError(409, `"${id}"은 없는 카드다`)
      const there = hidden.includes(id)
      if (o.op === 'show' && !there && !waitingHidden.includes(id)) throw new HomeEditError(409, `"${id}"은 감춘 카드가 아니다`)
      if (o.op === 'show') hidden = hidden.filter((h) => h !== id)
      else if (!there) hidden.push(id)
    }
  }

  // 이 판에 없는 카드의 줄은 남긴다 — 다음 판에 돌아올 수 있다. 한도를 넘을 때만 오래된 것부터 뺀다 (그대로 두면 저장이 거절된다)
  const spare = Object.keys(layout).filter((id) => id !== MEMO_ID && !exists(id))
  for (const id of spare.slice(0, Math.max(0, Object.keys(layout).length - HOME_LIMITS.layout))) layout = without(layout, id)
  let extra = hidden.length - HOME_LIMITS.hidden
  hidden = hidden.filter((id) => typeof id !== 'string' || exists(id) || extra-- <= 0)

  // 없던 칸을 빈 채로 만들지 않는다
  if (cards.length || raw.cards !== undefined) raw.cards = cards
  if (hidden.length || raw.hidden !== undefined) raw.hidden = hidden
  if (Object.keys(layout).length || raw.layout !== undefined) raw.layout = layout
  return { raw, saved: [...saved] }
}

// ── 글로 적기 (HC14) ── 깊이 겹친 칸은 읽히지만 다시 적지 못한다. 끝이 없는 수(1e999)는 null로 바뀌어 값이 달라지므로 적지 않는다.
// 들여쓰기한 글이 한도를 넘으면 빈칸 없이 적는다 (한 줄로 빽빽한 큰 파일에서도 지우기가 되게)
export function fileText(raw: unknown, max = HOME_FILE_MAX, indent = 2): string {
  const finite = (_k: string, v: unknown) => {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new RangeError('number')
    return v
  }
  const write = (space: number) => `${JSON.stringify(raw, finite, space)}\n`
  let text: string
  try {
    text = write(0)
    if (indent && Buffer.byteLength(text) <= max) {
      const wide = write(indent)
      if (Buffer.byteLength(wide) <= max) text = wide
    }
  } catch {
    throw new HomeEditError(409, '이 파일은 화면에서 다시 적을 수 없다 — 깊이 겹친 칸이나 너무 큰 수가 있다')
  }
  if (Buffer.byteLength(text) > max) throw new HomeEditError(409, `저장하면 파일이 ${max / 1024}KB를 넘는다`)
  return text
}

// 화면에서 고칠 수 있는 파일인가 — 저장과 같은 판정 (read가 화면에 알린다). null = 됨
export function editProblem(file: HomeFile, base: HomePageSchema): string | null {
  if (file.state === 'bad') return file.why
  try {
    const { raw } = applyOps(file, base, [])
    fileText(raw)
    return null
  } catch (e) {
    if (e instanceof HomeEditError) return e.reasons[0]
    throw e
  }
}

// ── 저장하기 전의 검사 (HC8 · G1): 쓸 글을 읽는 쪽의 판정에 그대로 넣는다 — 다음에 생길 한도도 빠지지 않게 ──
// 저장하는 카드의 까닭 0 · 다른 자리의 까닭이 전보다 늘지 않음 · 감춤과 배치가 한도를 넘어 더 늘지 않음. 사본(next)까지 함께 겹쳐 본다:
// 기다리느라 앞 모습으로 그려지는 카드가 "먼저 볼 것"을 차지하고 있을 수 있다
// 까닭을 견줄 때는 번호와 "쓸 수 있는 것" 목록을 뺀다 (카드가 하나 늘면 그 글만 달라진다)
const REASONS_MAX = 20
const kindOf = (m: string) => m.split(' — ')[0].replace(/\d+/g, '#')
const sizeOf = (v: unknown) => (isObj(v) ? Object.keys(v).length : Array.isArray(v) ? v.length : 0)
const rawOf = (f: HomeFile): Obj => (f.state === 'ok' ? f.raw : f.state === 'bad' ? (f.over?.raw ?? {}) : {})

export function checkEdited(base: HomePageSchema, pages: PageSchema[], o: { before: HomeFile; confirmed: ConfirmedFile; edited: Edited; text: string; next: ConfirmedFile; draws?: { before: readonly string[]; after: readonly string[] } }): void {
  const after = parseHome(Buffer.from(o.text), base.persona)
  if (after.state !== 'ok') {
    // 넘친 파일에서 지우는 중이면, 아직 넘치더라도 줄었으면 된다
    const shrunk = after.state === 'bad' && after.over && o.before.state === 'bad' && o.before.over && sizeOf(after.over.raw.cards) < sizeOf(o.before.over.raw.cards)
    if (shrunk) return
    throw new HomeEditError(400, after.state === 'bad' ? after.why : '빈 파일')
  }
  for (const k of ['hidden', 'layout'] as const) {
    const n = sizeOf(after.raw[k])
    if (n > HOME_LIMITS[k] && n > sizeOf(rawOf(o.before)[k])) throw new HomeEditError(400, `${k}: ${n}개는 너무 많다 — ${HOME_LIMITS[k]}개까지`)
  }
  const seen = layer(base, pages, after, o.next, o.draws?.after)
  const mine = o.edited.saved.flatMap((id) => (seen.cardProblems.get(id) ?? []).map((m) => `카드 "${id}" › ${m}`)) // 여럿을 한 번에 저장하므로 어느 카드인지 함께
  if (mine.length) throw new HomeEditError(400, mine.slice(0, REASONS_MAX))
  const was: HomeFile = o.before.state === 'bad' && o.before.over ? o.before.over : o.before
  const left = layer(base, pages, was, o.confirmed, o.draws?.before).problems.map(kindOf)
  const fresh = seen.problems.filter((m) => {
    const i = left.indexOf(kindOf(m))
    if (i >= 0) left.splice(i, 1)
    return i < 0
  })
  if (fresh.length) throw new HomeEditError(400, fresh.slice(0, REASONS_MAX))
}

// ── 사본 고치기 (HC18): 화면에서 누른 그 카드만 ──
function basePrint(base: HomePageSchema, id: string): string | null {
  const s = base.sections.find((x) => x.id === id)
  return s ? printOf(s) : null
}
export const cardIn = (raw: Obj, id: string): unknown => (Array.isArray(raw.cards) ? raw.cards.find((c) => idOf(c) === id) : undefined)
const unhide = (copy: Confirmed, id: string): Confirmed => ({ ...copy, hidden: copy.hidden.filter((h) => h !== id) })

// 파일에서의 차례와 배치를 사본의 줄에 적어 둔다 — 화면 밖에서 없어지면 제자리로 되돌리려고. 12칸이 아니면 어느 격자의 수인지도 (그사이 파일의 격자가 바뀔 수 있다). 확인한 선언(card)은 건드리지 않는다
export function withPlaces(copy: Confirmed, raw: Obj): Confirmed {
  const list = Array.isArray(raw.cards) ? raw.cards : []
  const boxes = isObj(raw.layout) ? raw.layout : {}
  const { cols } = gridOf(raw.grid)
  const cards = Object.entries(copy.cards).map(([id, e]) => {
    const at = list.findIndex((c) => idOf(c) === id)
    return [id, at < 0 ? e : { ...e, place: { at, ...(Object.hasOwn(boxes, id) && { box: boxes[id], ...(cols !== GRID_COLS && { cols }) }) } }]
  })
  return { ...copy, cards: Object.fromEntries(cards) }
}

// 확인된 꾸밈: 사본의 카드, 없으면 같은 id의 기본 카드의 것
const knownDress = (copy: Confirmed, base: HomePageSchema, id: string) => cleanDress(Object.hasOwn(copy.cards, id) ? copy.cards[id].card : base.sections.find((s) => s.id === id)).dress
// 사본에 적을 꾸밈과 그 그림 파일의 지문. 이 판이 그리지 못하는 갈래나, 확인된 지문이 없는 그림이 들었으면 앞의 확인된 것으로 둔다 → 계속 기다린다 (CS12 · CS19)
function confirmedDress(copy: Confirmed, base: HomePageSchema, id: string, dress: Dress, shown?: Shown): { dress: Dress; files?: KeptPicture[] } {
  const was = Object.hasOwn(copy.cards, id) ? copy.cards[id].files : undefined
  const files = filesIn(dress).map((i): KeptPicture | undefined => {
    const print = shown?.files(i.file)
    const seen = shown?.pictures.find((p) => p.print === print && p.fit === i.fit)
    return seen ? { file: i.file, ...(i.fit && { fit: i.fit }), print: seen.print, ...(seen.dots && { dots: seen.dots }) } : keptFor(was, i)
  })
  if (undrawnParts(dress).length || files.includes(undefined)) return { dress: knownDress(copy, base, id), ...(was && { files: was }) }
  const once = files.filter((f, i): f is KeptPicture => files.findIndex((x) => x!.file === f!.file && x!.fit === f!.fit) === i)
  return { dress, ...(once.length && { files: once }) }
}
// 사람이 확인 창에서 본 그림: 지문과 까는 법, 그 브라우저가 센 색(없으면 저장하지 않는다)
export type Shown = { pictures: readonly Omit<KeptPicture, 'file'>[]; files: FilePrint }

// 파일의 지금 카드를 확인한 것으로. 파일에 없으면 사본의 줄을 뺀다
export function confirmCard(copy: Confirmed, raw: Obj, base: HomePageSchema, id: string, go?: string, shown?: Shown): Confirmed {
  const card = cardIn(raw, id)
  const was = Object.hasOwn(copy.cards, id) ? copy.cards[id] : undefined
  // 갈 곳을 지금 모르면(링크를 못 읽음 · 앞 모습으로 되돌림) 같은 선언일 때 앞의 지문을 지닌다
  const goPrint = go ?? (was && isObj(was.card) && isObj(card) && printOf(was.card.source) === printOf(card.source) ? was.go : undefined)
  const rest = without(copy.cards, id) as Confirmed['cards']
  // 사본에 오르는 모든 길(받아들이기 · 저장 · 봤다)이 여기를 지난다. 그림 파일의 새 지문은 창이 그려 보인 것(shown)으로만 오른다: 그것이 없는 저장과 "봤다"는 앞의 줄을 지닐 뿐이다
  // 사본에는 검사를 지난 꾸밈만 — 날것을 적으면 지금 거절된 줄이, 받는 목록이 넓어진 판에서 확인 없이 켜진다 (docs/security/security-card-style.md CS12)
  const { dress, files } = confirmedDress(copy, base, id, cleanDress(card).dress, shown)
  return { ...copy, cards: card === undefined ? rest : { ...rest, [id]: { card: isObj(card) ? withDress(card, dress) : card, base: basePrint(base, id), ...(goPrint && { go: goPrint }), ...(files && { files }) } } }
}

export function confirmOps(copy: Confirmed, edited: Edited, base: HomePageSchema, ops: readonly HomeOp[], goPrint: (card: unknown) => string | undefined = () => undefined, files?: FilePrint): Confirmed {
  return ops.reduce<Confirmed>((now, o) => {
    if (o.op === 'layout') return now
    if (o.op === 'hide') return { ...now, hidden: [...unhide(now, o.id).hidden, o.id] }
    if (o.op === 'show') return unhide(now, o.id)
    if (o.op === 'card-add' || o.op === 'card-save') return confirmCard(now, edited.raw, base, o.card.id, goPrint(o.card), files && { pictures: filePrints(o.shown), files })
    // 줄을 뺀다. 같은 id가 파일에 또 있어도 그것을 확인한 것으로 치지 않는다
    const next = { ...now, cards: without(now.cards, o.id) as Confirmed['cards'] }
    return basePrint(base, o.id) === null ? unhide(next, o.id) : next
  }, copy)
}

// 화면이 저장하는 카드에 확인된 적 없는 css나 그림(SVG · 파일, dark 묶음의 것도)이 있나 — 저장하면 확인한 것이 되므로, 사람이 보지 못한 것은 있던 것만 남길 수 있다 (CS10).
// drawn = 꾸밈 창이 그려 보인 그림인가 (drawnIn). css는 그려 보이는 창이 없어 늘 막는다
export function unseenPart(copy: Confirmed, base: HomePageSchema, card: CardRaw, drawn: (p: Picture) => boolean = () => false): 'css' | 'picture' | null {
  const [now, was] = [cleanDress(card).dress, knownDress(copy, base, card.id)]
  if (now.css !== undefined && canonical(now.css) !== canonical(was.css)) return 'css'
  const pictures = (d: Dress) => (d.look ? layersOf(d.look) : []).flatMap((l) => pictureOf(l) ?? [])
  const known = pictures(was).map(canonical)
  return pictures(now).some((p) => !known.includes(canonical(p)) && !drawn(p)) ? 'picture' : null
}

// 앞 모습으로 둘 꾸밈. 확인해 둔 그림의 파일이 바뀌었거나 없으면 앞 그림을 되살릴 수 없다 → 화면에 보이던 대로 그림을 빼고 색만
function standing(dress: Dress, entry: ConfirmedCard | undefined, files: FilePrint | undefined): Dress {
  if (!dress.look || !files || filesIn(dress).every((i) => files(i.file) === keptFor(entry?.files, i)?.print)) return dress
  const { look: _look, ...rest } = dress
  const look = withoutPictures(dress.look)
  return { ...rest, ...(Object.keys(look).length && { look }) }
}

// 풀린 감춤을 받아들임
export const confirmShown = unhide

// 앞 모습으로 (revert): 기다리는 카드는 사본의 카드로, 사본에 없으면 파일에서 빼서 기본으로 · 없어진 카드는 제자리에 다시 넣고 · 풀린 감춤은 다시 감춘다.
// 화면 밖에서 더 작은 꼴에 맞춰 둔 자리는 앞 모습의 최소로 키운다. minFor = 그 카드의 최소 (기준 칸)
export function revertOps(copy: Confirmed, file: HomeFile, base: HomePageSchema, id: string, why: { card: boolean; gone: boolean; hidden: boolean; look?: boolean }, minFor: (card: CardRaw) => Span | null, files?: FilePrint): HomeOp[] {
  const entry = Object.hasOwn(copy.cards, id) ? copy.cards[id] : undefined
  const was = entry?.card as CardRaw | undefined
  const old = was && withDress(was, standing(cleanDress(was).dress, entry, files))
  const raw = rawOf(file)
  const there = cardIn(raw, id) !== undefined
  const ops: HomeOp[] = []
  // 꾸밈만 기다린다: 꾸밈만 확인된 것으로. 카드의 나머지는 지금 파일의 것이 이미 보이고 있다
  if (why.look) return [{ op: 'card-save', card: withDress(cardIn(raw, id) as CardRaw, standing(knownDress(copy, base, id), entry, files)) }, ...(why.hidden ? [{ op: 'hide' as const, id }] : [])]
  if (why.card || why.gone) {
    if (old) ops.push({ op: there || base.sections.some((s) => s.id === id) ? 'card-save' : 'card-add', card: old, ...(!there && entry?.place && { at: entry.place.at }) })
    else if (there) ops.push({ op: 'card-remove', id })
  }
  if (old && ops.length) {
    const now = isObj(raw.layout) && Object.hasOwn(raw.layout, id) ? raw.layout[id] : undefined
    const place = now === undefined && !there ? entry?.place : undefined
    const [box, from, to] = [now ?? place?.box, gridOf(place ? { cols: place.cols } : raw.grid).cols, gridOf(raw.grid).cols] // 사본의 자리는 그때의 격자의 수다
    const min = minFor(old)
    if (box !== undefined && min && from && to && !checkBox(box, undefined, from).length) ops.push({ op: 'layout', boxes: { [id]: growBox(regridBox(box as HomeBox, from, to), min, to) } })
  }
  if (why.hidden) ops.push({ op: 'hide', id })
  return ops
}

// 어디에든 쓰인 id: 기본 카드 · 내 카드 · 감춤 · 배치 · 확인 사본 (새 9-11). 지운 카드의 옛 배치나 확인 기록을 새 카드가 물려받지 않게
export function usedIds(base: HomePageSchema, file: HomeFile, confirmed: ConfirmedFile): string[] {
  const raw = rawOf(file)
  const copy = confirmed.state === 'ok' ? confirmed.copy : undefined
  const all = [
    ...base.sections.map((s) => s.id),
    ...(Array.isArray(raw.cards) ? raw.cards.map(idOf) : []),
    ...(Array.isArray(raw.hidden) ? raw.hidden : []),
    ...(isObj(raw.layout) ? Object.keys(raw.layout) : []),
    ...Object.keys(copy?.cards ?? {}),
    ...(copy?.hidden ?? []),
  ]
  return [...new Set(all.filter((id): id is string => typeof id === 'string' && CARD_ID_RE.test(id)))]
}
