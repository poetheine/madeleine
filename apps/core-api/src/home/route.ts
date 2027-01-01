// 홈 카드를 저장하는 길 — POST /api/home/<페르소나 · 만든 페르소나 · 상황의 id>/<동작> (docs/security/security-home-cards.md HC1 ~ HC25, 이슈 #57 조각 3).
// 쓰는 것은 이 PC의 파일 둘뿐: 내 카드 파일과 확인 사본. 상황의 홈에 페르소나의 카드를 놓을 때만 그 상황 파일의 draws도 (docs/security/security-situations.md SI19). DB에는 쓰지 않는다 (바로가기의 링크를 읽기만).
// 파일 통째 JSON은 받지 않는다 — 동작만 받고, 서버가 날것 파일에서 그 자리만 바꾼 뒤 결과 전체를 읽는 쪽과 같은 함수로 검사한다.
// 답은 no-store. 오류는 여기서 모두 잡아 까닭 낱말로 (server.ts의 onError에 닿지 않게). 터미널에는 동작과 결과 낱말만 — 카드 이름 · 선언 · 경로를 남기지 않는다 (HC14)
import {
  applyOps,
  bytesPrint,
  checkEdited,
  confirmCard,
  CONFIRMED_MAX,
  confirmOps,
  confirmShown,
  drawnIn,
  editProblem,
  emptyConfirmed,
  filePrints,
  fileText,
  goesOf,
  goPrintOf,
  gridOf,
  HOME_FILE_MAX,
  HomeEditError,
  isPersona,
  layer,
  linkIdOf,
  loadPages,
  minOf,
  NO_DRAWS,
  NO_FILE,
  parseDrawn,
  parseOps,
  pictureFiles,
  printAt,
  readConfirmed,
  readHomeFile,
  revertOps,
  shapeOf,
  spanIn,
  unseenPart,
  usedIds,
  withPlaces,
  type CardRaw,
  type Confirmed,
  type ConfirmedFile,
  type HomeBox,
  type HomeFile,
  type HomeOp,
  type HomePageSchema,
  type HomeSection,
  type PageSchema,
  type ReadLinks,
  type SituationDraws,
} from '@madeleine/db'
import type { Context } from 'hono'
import { myPersonaHome } from '../../../../schemas/my-persona-home.ts'
import { situationHome } from '../../../../schemas/situation-home.ts'
import { cleanDress, filesIn, pictureOf, layersOf, type Dress, type PrintImage } from '../../../../schemas/card-look.ts'
import type { Road } from '@madeleine/gate'
import { readCapped } from '../gate/read-capped.ts'
import { NO_IMAGES, type CardImages } from './card-images.ts'
import { HOME_ACTIONS, homeDenyReason, type HomeAction, type HomePlace } from './gate.ts'
import { confirmedPath, dirProblem, REAL_IO, WRITE_REASONS, writeConfirmed, writeConfirmedBytes, writeHome, type Io } from './store.ts'

// 본문의 한도 = 파일의 한도 (처음의 16KB에서 올림): 파일에 들어가는 글이면 한 번에 저장되어야 한다. 카드 여럿의 긴 메모를 함께 고치면 16KB를 넘고,
// 끝내기는 모두 되거나 모두 안 되므로 나눠 보낼 수 없다. 한도가 지키는 것(끝없는 본문)은 그대로이고, 엄한 판정을 지난 요청만 여기까지 온다
export const HOME_BODY_MAX = HOME_FILE_MAX

type DeskDeps = {
  readLinks: ReadLinks
  draws?: SituationDraws // 상황의 홈 카드가 읽어도 되는 페르소나
  images?: Pick<CardImages, 'look'> // 카드 배경의 그림 파일
  io?: Io
  log?: (line: string) => void
}
type Deps = DeskDeps & {
  placeOf: () => HomePlace | null // 요청마다 다시 (HC3)
  origins: Set<string>
  personas?: () => readonly string[] // 지금 있는 만든 페르소나 (지운 것 · 틀린 파일은 없다)
  situations?: () => ReadonlyMap<string, unknown> // 지금 있는 상황 (지운 것 · 틀린 파일은 없다)
}
// 카드를 저장할 판 하나. 파일은 place.dir의 <base.persona>.json이다 — 자리는 부르는 쪽이 읽은 목록에서 고른다 (HC10, docs/security/security-free-pages.md FP12)
// still = 쓰기 바로 앞에 한 번 더 부른다: 그사이 판이 없어졌으면 던진다
export type Board = { place: HomePlace; base: HomePageSchema; pages: PageSchema[]; still?: () => void }
export class NoBoard extends Error {} // 404. 글은 화면에 그대로 간다

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

// 동작마다 받는 칸 (HC5). seen = 화면이 본 파일의 지문 (파일이 없으면 'none') — 모든 쓰기에 꼭 (HC13)
const BODY_KEYS: Record<HomeAction, readonly string[]> = { read: [], save: ['seen', 'ops'], accept: ['seen', 'id', 'pictures'], revert: ['seen', 'id'], seen: ['seen', 'id'], undo: ['seen'] }

const printOfFile = (f: HomeFile) => (f.state === 'ok' ? f.print : f.state === 'none' ? NO_FILE : (f.over?.print ?? 'bad'))
const rawOf = (f: HomeFile): Obj => (f.state === 'ok' ? f.raw : f.state === 'bad' ? (f.over?.raw ?? {}) : {})
const cardsIn = (raw: Obj): unknown[] => (Array.isArray(raw.cards) ? raw.cards : [])
const idsIn = (raw: Obj) => new Set(cardsIn(raw).flatMap((c) => (isObj(c) && typeof c.id === 'string' ? [c.id] : [])))
// 날것 카드가 가리키는 저장된 링크의 번호 (바로가기가 아니면 null)
const linkOf = (card: unknown): number | null => (isObj(card) && isObj(card.source) && card.source.kind === 'shortcut' && typeof card.source.to === 'string' ? linkIdOf(card.source.to) : null)

function parseBody(text: string, action: HomeAction): Obj {
  let body: unknown
  try {
    body = text.trim() === '' && action === 'read' ? {} : JSON.parse(text)
  } catch {
    throw new HomeEditError(400, '본문이 JSON이 아니다')
  }
  if (!isObj(body)) throw new HomeEditError(400, '본문은 { } 하나')
  if (Object.keys(body).some((k) => !BODY_KEYS[action].includes(k))) throw new HomeEditError(400, `모르는 칸이 있다 — 쓸 수 있는 칸: ${BODY_KEYS[action].join(' · ') || '없음'}`)
  if (action !== 'read' && typeof body.seen !== 'string') throw new HomeEditError(400, 'seen: 읽을 때 받은 지문이 필요하다')
  return body
}

const printsIn = ({ look }: Dress): PrintImage[] => (look ? layersOf(look).flatMap((l) => pictureOf(l) ?? []).filter((p): p is PrintImage => 'print' in p) : [])

// 되돌리기 하나 (찾은 것 꼭 3 · 꼭 4): 직전 저장의 앞 상태를 프로세스 메모리에 통째로 — 페르소나마다 하나, 파일과 사본이 저장 직후 그대로일 때만 쓴다.
// 화면이 준 날것으로 다시 만들지 않으므로 틀린 카드 · 링크가 휴지통인 카드도 그대로 돌아오고, 사본도 함께 앞으로 돌아가 새로 확인되는 것이 없다. API를 다시 켜면 사라진다
type Undo = { file: Uint8Array | null; copy: ConfirmedFile; copyChanged: boolean; filePrint: string; copyPrint: string }

// 판의 읽기 · 저장 · 확인 · 되돌리기. 홈(mountHome)과 자유 페이지(../free-pages.ts)가 함께 쓴다. 되돌리기 하나는 판마다 갈린다 (slot)
export function cardDesk({ readLinks, draws = NO_DRAWS, images = NO_IMAGES, io = REAL_IO, log = console.log }: DeskDeps) {
  const undos = new Map<string, Undo>()

  const run = async (c: Context, action: HomeAction, { place, base, pages, still }: Board): Promise<Response> => {
    const { persona } = base
    const drawnEarly = draws.read(persona) // 페르소나의 홈이면 null
    if (!/^application\/json\s*(;|$)/i.test(c.req.header('content-type') ?? '')) return c.json({ detail: 'application/json만 받는다' }, 415)
    const text = await readCapped(c.req.raw, HOME_BODY_MAX)
    if (text === null) return c.json({ detail: `한 번에 저장할 수 있는 것은 ${HOME_BODY_MAX / 1024}KB까지다 — 한 걸음 되돌리기로 덜어 내고 끝낸 뒤 나머지를 다시 고친다` }, 413)
    const body = parseBody(text, action)

    if (action === 'read') {
      const file = readHomeFile(place.dir, persona)
      const folder = dirProblem(place.dir)
      const why = folder ? WRITE_REASONS[folder] : editProblem(file, base)
      const over = file.state === 'bad' && !folder ? file.over : undefined
      const raw = over?.raw ?? (file.state === 'ok' && why === null ? file.raw : {})
      // 날것의 카드 — 고치기는 여기서 시작한다 (HC6). GET /api/pages의 카드에는 서버가 채운 칸이 섞여 있다
      return c.json({
        seen: printOfFile(file),
        writable: why === null,
        ...(why === null ? {} : { why }),
        ...(over ? { removeOnly: true } : {}), // 카드가 한도를 넘침 — 지우기만 된다
        undo: canUndo(place.dir, persona),
        ids: usedIds(base, file, readConfirmed(place.dir, persona)), // 새 카드의 id가 피할 것 (schemas/home-cards.ts newCardId)
        cards: raw.cards ?? [],
        hidden: raw.hidden ?? [],
        layout: raw.layout ?? {},
        base: base.sections, // 저장소의 기본 카드 — 감춘 것을 다시 놓고, 내 것과 견주고, 기본으로 되돌리려고
      })
    }

    const ops = action === 'save' ? parseOps(body.ops) : []
    const one = action === 'accept' || action === 'revert' || action === 'seen'
    if (one && typeof body.id !== 'string') throw new HomeEditError(400, 'id: 카드 하나')
    const id = String(body.id ?? '')
    const pictures = filePrints(parseDrawn(body.pictures, 'pictures')) // 확인 창이 그려 보인 그림 파일 (받아들이기에만)

    // 바로가기가 가리키는 링크를 먼저 읽는다 — 이 뒤로는 기다림(await)이 없어 다른 저장이 끼어들지 못한다 (store.ts 머리).
    // 그사이 파일이 바뀌었으면 아래에서 지문이 달라 멈춘다
    const early = readHomeFile(place.dir, persona)
    const earlyCopy = readConfirmed(place.dir, persona)
    const opCards = ops.flatMap((o) => ('card' in o ? [o.card] : []))
    const known = [...opCards, ...cardsIn(early.state === 'ok' ? early.raw : {}), ...(earlyCopy.state === 'ok' ? Object.values(earlyCopy.copy.cards).map((e) => e.card) : [])]
    const go = await goesOf(known.flatMap((x) => linkOf(x) ?? []), readLinks)
    // 꾸밈 창이 그려 보였다는 그림 파일은 이름을 믿지 않고 지금 내용의 지문을 읽는다
    const named = ops.flatMap((o) => ('card' in o && filePrints(o.shown).length ? filesIn(cleanDress(o.card).dress).map((i) => i.file) : []))
    const files = await images.look([...new Set([...pictureFiles(early, earlyCopy), ...named])])
    for (const card of opCards) {
      const link = linkOf(card)
      const to = link === null ? null : go(link)
      if (to?.kind === 'none') throw new HomeEditError(400, `source.to: ${to.why}`)
    }
    const goPrint = (card: unknown) => {
      const link = linkOf(card)
      return link === null ? undefined : goPrintOf(go(link))
    }
    const received = (card: unknown) => {
      const link = linkOf(card)
      return link !== null && 'received' in go(link)
    }

    // ── 여기부터 동기 ──
    still?.()
    if (action === 'undo') return undo(c, place, persona, String(body.seen))
    const file = readHomeFile(place.dir, persona)
    if (file.state === 'bad' && !file.over) throw new HomeEditError(409, `내 카드 파일을 읽지 못해 저장하지 않는다 — ${file.why}`)
    if (printOfFile(file) !== body.seen) throw new HomeEditError(409, WRITE_REASONS.changed)
    const confirmed = readConfirmed(place.dir, persona)
    const copy: Confirmed = confirmed.state === 'ok' ? confirmed.copy : emptyConfirmed(persona)
    const drawn = draws.read(persona)
    const mayDraw = drawn?.draws ?? []
    const now = layer(base, pages, file, confirmed, mayDraw, files)
    const unhidden = (now.home.hiddenCards ?? []).filter((h) => h.waiting).map((h) => h.id)
    const raw = file.state === 'ok' ? file.raw : {}
    const copyFile = confirmedPath(place.dir, persona)
    const copyWas = printAt(copyFile, CONFIRMED_MAX)
    // filePrint = 방금 우리가 쓴(또는 본) 글의 지문. 파일을 다시 읽어 적으면 사본을 쓰는 사이 바깥이 고친 것을 우리 것으로 알고 되돌리기가 덮는다
    const remember = (filePrint: string) => {
      const copyPrint = printAt(copyFile, CONFIRMED_MAX)
      const bytes = file.state === 'ok' ? file.bytes : file.state === 'bad' ? file.over?.bytes : undefined
      undos.set(slot(place.dir, persona), { file: bytes ?? null, copy: confirmed, copyChanged: copyPrint !== copyWas, filePrint, copyPrint })
    }

    // 동작의 목록을 파일에, 그다음 사본에 (HC19). 사본을 못 써도 내 파일은 저장됐다 — 그 카드가 "기다림"이나 "확인 안 함"으로 다시 보일 뿐이다
    // drawing = 사람이 화면에서 놓은 카드인가 (save). 창이 그려 보인 그림의 지문은 이때만 사본에 오른다. 그 카드가 가리키는 페르소나만 상황의 draws에 더한다 — 파일에 숨어 있던 것 · 되돌린 것은 더하지 않는다 (SI19)
    const store = (list: readonly HomeOp[], prints?: typeof goPrint, drawing = false) => {
      const edited = applyOps(file, base, list, unhidden)
      const next = withPlaces(confirmOps(copy, edited, base, list, prints, drawing ? files : undefined), edited.raw)
      const out = fileText(edited.raw)
      const writes = confirmed.state !== 'bad' || confirmed.replace
      const more = drawing && drawn ? cardsIn(edited.raw).flatMap((x) => (isObj(x) && edited.saved.includes(x.id as string) && isObj(x.source) && isPersona(x.source.of) && !mayDraw.includes(x.source.of) ? [x.source.of] : [])) : []
      checkEdited(base, pages, { before: file, confirmed, edited, text: out, next: writes ? { state: 'ok', copy: next } : confirmed, draws: { before: mayDraw, after: [...mayDraw, ...more] } })
      // 받은 링크의 바로가기는 한 칸에 세우지 못한다 (schemas/home-cards.ts RECEIVED_MIN_W)
      const touched = new Set(list.flatMap((o) => (o.op === 'layout' ? Object.keys(o.boxes) : 'card' in o ? [o.card.id] : [])))
      const boxes = isObj(edited.raw.layout) ? edited.raw.layout : {}
      const min = spanIn(minOf('shortcut', true), gridOf(edited.raw.grid).drawn)
      for (const card of cardsIn(edited.raw)) {
        if (!isObj(card) || typeof card.id !== 'string' || !touched.has(card.id) || !received(card) || !Object.hasOwn(boxes, card.id)) continue
        const [, , w, h] = boxes[card.id] as HomeBox
        if (w < min.w || h < min.h) throw new HomeEditError(400, `layout.${card.id}: 받은 링크의 바로가기는 폭 ${min.w} · 높이 ${min.h}부터 — 갈 곳과 "받은 링크"가 보일 자리가 필요하다`)
      }

      const same = file.state === 'none' ? Object.keys(edited.raw).length === 1 : JSON.stringify(edited.raw) === JSON.stringify(rawOf(file))
      let print = printOfFile(file)
      if (more.length) {
        // 상황 파일이 먼저다: 여기서 끊기면 목록에 페르소나가 하나 더 있을 뿐, 보이는 것은 늘지 않는다. 카드 파일을 쓸 수 있는지를 먼저 본다
        const folder = dirProblem(place.dir)
        if (folder) throw new HomeEditError(409, WRITE_REASONS[folder])
        const why = draws.add(persona, drawnEarly?.seen ?? '', more, io)
        if (why) throw new HomeEditError(409, why)
      }
      if (!same) {
        const why = writeHome(place, persona, out, print, io)
        if (why) throw new HomeEditError(409, WRITE_REASONS[why])
        print = bytesPrint(out)
      }
      // 배치만 저장하면 확인한 선언은 그대로이고 차례 · 자리(place)만 따라간다. 사본이 없으면 만들지 않는다
      const touches = list.some((o) => o.op !== 'layout')
      const changed = JSON.stringify(next) !== JSON.stringify(copy)
      const why = (touches && (changed || confirmed.state !== 'ok')) || (changed && confirmed.state === 'ok') ? writeConfirmed(place.dir, persona, next, idsIn(edited.raw), io) : null
      // 바뀐 것이 없으면 되돌릴 것도 없다 — 그 앞의 저장을 되돌리게 두지 않는다
      if (!same || changed) remember(print)
      else undos.delete(slot(place.dir, persona))
      return { print, confirmed: why === null }
    }

    if (action === 'save') {
      // 기다리는 카드를 고쳐 저장하면 보지 못한 넓힘까지 확인한 것이 된다 (G3)
      const waiting = opCards.find((x) => now.checks.get(x.id)?.state === 'waiting')
      if (waiting) throw new HomeEditError(409, `"${waiting.id}"은 확인을 기다리는 카드다 — 먼저 받아들이거나 되돌린다`)
      // 저장하면 확인한 것이 된다 → 확인된 적 없는 그림은 그 카드의 창이 그려 보인 것만 (CS10). 파일이 없는 것과 바뀐 것을 가려 말하지 않는다
      for (const o of ops) {
        if (!('card' in o)) continue
        const unseen = unseenPart(copy, base, o.card, drawnIn(o.shown, files))
        if (unseen === 'css') throw new HomeEditError(409, `"${o.card.id}"의 손으로 적은 스타일(css)은 화면에서 새로 적지 않는다 — 카드 파일에 적은 뒤 화면에서 확인한다`)
        if (unseen) throw new HomeEditError(409, `"${o.card.id}"의 배경 그림이 창에서 본 그림이 아니다. 그사이 그림 파일이 바뀌었거나 없어졌을 수 있다 — 카드 고치기에서 꾸밈을 펴 다시 보고 저장한다`)
      }
      const done = store(ops, goPrint, true)
      log(`홈 저장: save ${done.confirmed ? '됨' : '됨 · 확인 기록은 못 씀'}`)
      return c.json({ seen: done.print, confirmed: done.confirmed, undo: canUndo(place.dir, persona) })
    }

    // ── 카드 하나의 확인 ── 무엇을 기다리는지는 지금 파일에서 다시 본다 (HC23)
    const hiddenWaits = unhidden.includes(id)
    const gone = (now.home.gone ?? []).some((g) => g.id === id)
    const check = now.checks.get(id)
    const waits = check?.state === 'waiting'
    const cardNow = cardsIn(raw).find((x) => isObj(x) && x.id === id)
    const moved = now.goPrints.has(id) && goPrint(cardNow) !== undefined && goPrint(cardNow) !== now.goPrints.get(id) // 링크 화면에서 갈 곳이 바뀜

    if (action === 'revert') {
      if (!waits && !hiddenWaits && !gone) throw new HomeEditError(409, '되돌릴 앞 모습이 없다')
      const minFor = (card: CardRaw) => (isObj(card.source) ? minOf(shapeOf(card as unknown as HomeSection), received(card)) : null)
      const done = store(revertOps(copy, file, base, id, { card: waits, gone, hidden: hiddenWaits, look: check?.lookOnly }, minFor, files))
      log('홈 저장: revert 됨')
      return c.json({ seen: done.print, confirmed: done.confirmed, undo: canUndo(place.dir, persona) })
    }

    if (action === 'accept' && !waits && !hiddenWaits) throw new HomeEditError(409, '기다리는 카드가 아니다 — 다시 읽는다')
    // 자료도 함께 기다리면 자료만 확인하고 꾸밈은 계속 기다린다 (home-edit.ts confirmCard)
    if (action === 'accept' && check?.lookOnly && check.lookOff && !hiddenWaits) throw new HomeEditError(409, '이 판은 아직 이 꾸밈을 그리지 못해 받아들이지 않는다 — 꾸밈을 되돌리거나 그대로 둔다')
    if (action === 'accept' && check?.lookOnly && check.lookGone && !hiddenWaits) throw new HomeEditError(409, '그림 파일이 없거나 받지 못할 파일이라 받아들이지 않는다 — 파일을 폴더에 넣고 다시 읽거나, 꾸밈을 되돌린다')
    // 창이 그려 보인 그 그림일 때만. 그사이 갈아 끼운 것은 보지 못한 그림이다 (CS12)
    const pending = now.home.sections.find((s) => s.id === id)?.pendingDress ?? now.home.hiddenCards?.find((h) => h.id === id)?.pendingDress
    if (action === 'accept' && pending && !check?.lookOff && printsIn(pending).some((p) => !pictures.some((x) => x.print === p.print && x.fit === p.fit))) throw new HomeEditError(409, '창에서 본 그림이 아니다. 그사이 그림 파일이 바뀌었을 수 있다 — 다시 보고 답한다')
    if (action === 'seen' && (waits || hiddenWaits)) throw new HomeEditError(409, check?.lookOnly ? '꾸밈이 확인을 기다리는 카드는 받아들이거나 되돌린다' : '읽는 자료가 넓어진 카드는 받아들이거나 되돌린다')
    if (action === 'seen' && !gone && !check && !moved) throw new HomeEditError(409, '확인할 것이 없는 카드다 — 다시 읽는다')
    if (action === 'accept' && waits) {
      const link = linkOf(cardNow)
      const to = link === null ? null : go(link)
      if (to?.kind === 'none') throw new HomeEditError(409, `새로 갈 곳을 열 수 없어 받아들이지 않는다 — ${to.why}`)
    }
    let next = copy
    if (waits || action === 'seen') next = confirmCard(next, raw, base, id, goPrint(cardNow), action === 'accept' ? { pictures, files } : undefined)
    if (hiddenWaits) next = confirmShown(next, id)
    // 사본을 쓰기 바로 앞에서 내 파일의 지문을 한 번 더 — 본 것과 다른 선언을 확인하지 않게
    io.beforeConfirm?.()
    if (printOfFile(readHomeFile(place.dir, persona)) !== body.seen) throw new HomeEditError(409, WRITE_REASONS.changed)
    if (writeConfirmed(place.dir, persona, withPlaces(next, raw), idsIn(raw), io)) throw new HomeEditError(409, '확인 기록을 쓰지 못했다')
    remember(String(body.seen))
    log(`홈 저장: ${action} 됨`)
    return c.json({ seen: printOfFile(file), confirmed: true, undo: true })
  }

  const slot = (dir: string, persona: string) => `${dir}\0${persona}`
  const canUndo = (dir: string, persona: string) => {
    const u = undos.get(slot(dir, persona))
    return !!u && u.filePrint === printOfFile(readHomeFile(dir, persona)) && u.copyPrint === printAt(confirmedPath(dir, persona), CONFIRMED_MAX)
  }
  const undo = (c: Context, place: HomePlace, persona: string, seen: string) => {
    const u = undos.get(slot(place.dir, persona))
    if (!u || !canUndo(place.dir, persona) || seen !== u.filePrint) throw new HomeEditError(409, '되돌릴 것이 없다 — 그 뒤에 파일이 바뀌었거나 API가 다시 켜졌다')
    // 없던 파일로 되돌릴 때는 지우지 않고 빈 홈 파일을 둔다
    const bytes = u.file ?? Buffer.from(fileText({ persona }))
    const before = bytesPrint(bytes)
    if (before !== u.filePrint && !(u.file === null && u.filePrint === NO_FILE)) {
      const why = writeHome(place, persona, bytes, u.filePrint, io)
      if (why) throw new HomeEditError(409, WRITE_REASONS[why])
    }
    // 사본은 내 파일 다음에. 못 써도 새로 확인되는 것은 없다
    let confirmed = true
    const was = u.copy.state === 'ok' ? u.copy.bytes! : Buffer.from(fileText(emptyConfirmed(persona), CONFIRMED_MAX, 0))
    if (u.copyChanged && bytesPrint(was) !== u.copyPrint) confirmed = writeConfirmedBytes(place.dir, persona, was, io) === null
    undos.delete(slot(place.dir, persona))
    log('홈 저장: undo 됨')
    return c.json({ seen: printOfFile(readHomeFile(place.dir, persona)), confirmed, undo: false })
  }

  // find = 판을 고른다. 거절하면 그 답 (403 · 404)
  return async (c: Context, find: () => Board | Response): Promise<Response> => {
    c.header('Cache-Control', 'no-store')
    const action = HOME_ACTIONS.find((a) => a === c.req.param('action'))
    try {
      const board = find()
      if (board instanceof Response) return board
      if (!action) throw new NoBoard('없는 길')
      return await run(c, action, board)
    } catch (e) {
      if (e instanceof NoBoard) return c.json({ detail: e.message }, 404)
      if (e instanceof HomeEditError) {
        log(`홈 저장: ${action} 안 됨 ${e.status}`)
        return c.json({ detail: e.reasons[0], reasons: e.reasons }, e.status)
      }
      log(`홈 저장: ${action ?? '?'} 오류`)
      return c.json({ detail: '저장하지 못했다' }, 500)
    }
  }
}

export function mountHome(app: Road, { placeOf, origins, personas = () => [], situations = () => new Map(), ...deps }: Deps) {
  const answer = cardDesk(deps)
  app.post('/home/:persona/:action', (c) =>
    answer(c, () => {
      const place = placeOf()
      const denied = homeDenyReason(place, c.req.header('sec-fetch-site'), c.req.header('origin'), origins)
      if (denied || !place) return c.json({ detail: denied }, 403)
      const { pages, homes } = loadPages()
      // 요청의 글은 견주기만 하고, 파일 이름은 세 목록에서 (HC10 · SI15 · security-persona-create.md PC16). 앱에 든 홈 → 만든 페르소나 → 상황
      const name = c.req.param('persona')
      const persona = homes.find((h) => h.persona === name)
      const made = persona ? undefined : personas().find((id) => id === name)
      const situation = persona || made !== undefined ? undefined : [...situations().keys()].find((id) => id === name)
      const base = persona ?? (made !== undefined ? myPersonaHome(made) : situation === undefined ? undefined : situationHome(situation))
      if (!base) throw new NoBoard('없는 길')
      return { place, base, pages }
    }),
  )
}
