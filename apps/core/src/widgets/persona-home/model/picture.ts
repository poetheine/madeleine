import { layersOf, pictureOf, type Dress, type Picture, type PrintImage } from '@schemas/card-look'
import { ANY_DOTS, packDots, readDots, svgUrl, type Dots } from '@schemas/card-look-paint'
import { useEffect, useReducer, useRef, useSyncExternalStore } from 'react'
import { photos } from './photos'

// 카드 배경의 그림(SVG · 파일)을 화면에서 풀어 보기 (이슈 #264, docs/security/security-card-style.md CS4 · CS6 · CS11 · CS17). 늘 <img>로만 연다 — 문서에 붙이지 않는다
const open = async (p: Picture): Promise<HTMLImageElement> => {
  if ('file' in p) throw new Error('name')
  const held = 'print' in p ? photos.take(p.print) : null
  try {
    const img = new Image()
    img.src = held ? await held.ready : svgUrl((p as { svg: string }).svg).slice(5, -2) // url("…")의 속
    await img.decode()
    return img
  } finally {
    held?.leave() // 곧바로 놓이지 않는다 (photos.ts LINGER)
  }
}
function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))]
  const to = canvas.getContext('2d', { willReadFrequently: true })
  if (!to) throw new Error('canvas')
  return { to, w: canvas.width, h: canvas.height }
}

// ── 그림에 나오는 색 ── 글자색 · 막은 가장 안 읽히는 점에 맞춘다. 비슷한 색은 묶되 묶음마다 끝의 것(가장 어두움 · 밝음 · 비침 · 짙음)을 남긴다
const [MANY, MANY_SAVED] = [150, 64] // 파일 그림의 색은 확인 사본에 남는다 → 묶음을 줄여 점이 DOTS_MAX(묶음마다 넷)를 넘지 않게
export function dotsIn(data: ArrayLike<number>, saved = false): Dots {
  for (const step of saved ? [16, 32, 64, 128] : [16, 32, 64]) {
    const kinds = new Map<number, [dark: number, light: number, thin: number, thick: number]>()
    const sum = (i: number) => data[i] * 2 + data[i + 1] * 7 + data[i + 2]
    for (let i = 0; i < data.length; i += 4) {
      const key = [0, 1, 2, 3].reduce((k, n) => k * 16 + Math.floor(data[i + n] / step), 0)
      const was = kinds.get(key)
      if (!was) {
        kinds.set(key, [i, i, i, i])
        continue
      }
      if (sum(i) < sum(was[0])) was[0] = i
      if (sum(i) > sum(was[1])) was[1] = i
      if (data[i + 3] < data[was[2] + 3]) was[2] = i
      if (data[i + 3] > data[was[3] + 3]) was[3] = i
    }
    if (kinds.size <= (saved ? MANY_SAVED : MANY) || step === (saved ? 128 : 64)) return [...new Set([...kinds.values()].flat())].map((i) => [data[i], data[i + 1], data[i + 2], data[i + 3] / 255])
  }
  return []
}
function countDots(img: HTMLImageElement, p: Picture): Dots {
  const [w, h] = [img.width || 300, img.height || 150]
  // 이어 까는 것은 한 장이 작다 → 가는 점이 옅게 뭉개지지 않게 키워서 센다
  const { to, ...size } = canvasOf(...((p.fit === 'tile' ? [Math.min(192, w * 3), Math.min(192, h * 3)] : [192, 128]) as [number, number]))
  to.drawImage(img, 0, 0, size.w, size.h)
  return dotsIn(to.getImageData(0, 0, size.w, size.h).data, 'print' in p)
}

type Size = readonly [w: number, h: number]
const USUAL: Size = [431, 260] // 크기를 모를 때
// 카드를 채워 그리는 데 걸린 시간(ms). 그림을 푸는 기다림은 빼고, 브라우저가 붙들려 그리는 동안만
function drawFull(img: HTMLImageElement, p: Picture, [w, h]: Size): number {
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const { to } = canvasOf(w * ratio, h * ratio)
  const start = performance.now()
  to.scale(ratio, ratio)
  if (p.fit === 'tile') {
    to.fillStyle = to.createPattern(img, 'repeat')!
    to.fillRect(0, 0, w, h)
  } else {
    const [iw, ih] = [img.width || w, img.height || h]
    const k = Math.max(w / iw, h / ih)
    to.drawImage(img, 0, 0, iw * k, ih * k)
  }
  to.getImageData(0, 0, 1, 1) // 여기서 정말 그린다
  return performance.now() - start
}

export const DRAW_LIMIT = 1000 // ms. 그림 하나를 받아들일 때와, 홈 하나의 그림을 모두 더했을 때
type Counted = { dots: Dots | null; ms: number } // dots 없음 = 못 풀었거나, 하나만으로도 한도를 넘어 세지 않았다
const KEEP = 200 // 한 홈의 카드(40)와 확인 창이 두 화면에서 쓰는 것보다 넉넉히 — 모자라면 셈이 되풀이된다
const counted = new Map<string, Counted>()
const keyOf = (p: Picture) => JSON.stringify(p)

export type Tools = { open: (p: Picture) => Promise<HTMLImageElement>; draw: typeof drawFull; count: typeof countDots }
const TOOLS: Tools = { open, draw: drawFull, count: countDots }
export type Use = { p: Picture; times: number; size?: Size } // times = 그 그림을 쓰는 카드의 수, size = 가장 큰 카드
// 그림을 하나씩 차례로 풀며 시간을 더한다 (security-card-style.md 12-3절 1). 한도를 넘으면 멈추고, 못 본 그림의 이름을 돌려준다.
// 바쁜 순간에 걸려 느리게 나온 것일 수 있다 → 한도를 넘기는 그림은 한 번 더 재서 짧은 쪽을 쓴다. 다시 그린 것을 꺼내 쓰지 않게 크기를 조금 바꾼다
export async function measure(uses: ReadonlyMap<string, Use>, { limit = DRAW_LIMIT, alive = () => true, known = counted, tools = TOOLS }: { limit?: number; alive?: () => boolean; known?: Map<string, Counted>; tools?: Tools } = {}): Promise<string[]> {
  const late: string[] = []
  let [spent, planned] = [0, 0]
  for (const [key, { p, times, size = USUAL }] of uses) {
    if (!alive()) return late
    if (known.has(key)) continue
    if (spent > limit) {
      late.push(key)
      continue
    }
    let one: Counted = { dots: null, ms: 0 }
    try {
      if ('svg' in p) {
        const img = await tools.open(p)
        let ms = tools.draw(img, p, size)
        if (planned + ms * times > limit) ms = Math.min(ms, tools.draw(img, p, [size[0] + 1, size[1]]))
        planned += ms * times
        const start = performance.now()
        one = { dots: ms > limit ? null : tools.count(img, p), ms }
        spent += ms + Math.min(ms, performance.now() - start) // 색을 세는 그림은 더 작다. 그보다 길면 바쁜 순간이다
      }
    } catch {
      // 못 풀면 그리지 않는다: 배경색과 거기에 맞춘 글자색으로 남는다
    }
    if (known.size >= KEEP) known.delete(known.keys().next().value!)
    known.set(key, one)
  }
  return late
}

export type DotsOf = (p: Picture, id?: string) => Dots | null
type Budget = { sizeOf?: (id: string) => Size | null; limit?: number; fresh?: boolean } // fresh = 방금 그려 본 그림 (확인 창의 새 모습)
// 파일 그림: 받아들일 때 센 색이 있으면 그것, 없으면 어떤 색이 와도 읽히는 막. 그림이 뜬 뒤에 다시 세지 않는다 → 스크롤해 뜰 때 글자색이 바뀌지 않는다
const unpacked = new Map<string, Dots>()
function savedDots({ dots }: PrintImage): Dots {
  const was = dots === undefined ? ANY_DOTS : unpacked.get(dots)
  if (was) return was
  const read = readDots(dots) ?? ANY_DOTS
  if (unpacked.size >= KEEP) unpacked.delete(unpacked.keys().next().value!)
  unpacked.set(dots!, read)
  return read
}
// 받아들이기에 함께 보낼 것: 창이 그려 보인 그림 파일의 지문과 센 색
export const shownPictures = ({ look }: Dress): PrintImage[] =>
  (look ? layersOf(look).flatMap((l) => pictureOf(l) ?? []) : []).flatMap((p) => {
    const dots = 'print' in p ? counted.get(keyOf(p))?.dots : undefined
    return 'print' in p && dots?.length ? [{ print: p.print, ...(p.fit && { fit: p.fit }), dots: packDots(dots) }] : []
  })
// 그리는 동안 물은 그림을 그린 뒤에 풀고, 다 풀면 다시 그린다. 그때까지는 null.
// 카드마다 그리는 시간을 더해, 한도를 넘기는 카드는 그림 없이 둔다. 가벼운 그림은 그 뒤에도 들어간다. heavy = 그렇게 그림을 뺀 카드
export function useDots({ sizeOf, limit = DRAW_LIMIT, fresh = false }: Budget = {}): { dotsOf: DotsOf; heavy: string[] } {
  const [, again] = useReducer((n: number) => n + 1, 0)
  useSyncExternalStore(photos.subscribe, photos.failures, () => 0) // 못 받은 그림의 카드는 색만으로 다시 입힌다
  const run = useRef({ alive: false, busy: false, late: new Set<string>() }).current
  const wanted = new Map<string, { p: Picture; ids: string[] }>()
  const heavy: string[] = []
  let sum = 0
  useEffect(() => {
    run.alive = true
    return () => void (run.alive = false)
  }, [])
  useEffect(() => {
    if (run.busy || !wanted.size) return
    run.busy = true
    const uses = new Map([...wanted].map(([key, { p, ids }]): [string, Use] => {
      const sizes = ids.flatMap((id) => sizeOf?.(id) ?? [])
      return [key, { p, times: ids.length, ...(sizes.length && { size: [Math.max(...sizes.filter((_, i) => i % 2 === 0)), Math.max(...sizes.filter((_, i) => i % 2 === 1))] as const }) }]
    }))
    void measure(uses, { limit, alive: () => run.alive }).then((late) => {
      late.forEach((key) => run.late.add(key))
      run.busy = false
      if (run.alive) again()
    })
  })
  const dotsOf: DotsOf = (p, id = '') => {
    const key = keyOf(p)
    const one = counted.get(key)
    if ('print' in p) return photos.failed(p.print) ? null : ((fresh && one?.dots) || savedDots(p))
    if (!one) {
      if (run.late.has(key)) heavy.push(id)
      else if (wanted.has(key)) wanted.get(key)!.ids.push(id)
      else wanted.set(key, { p, ids: [id] })
      return null
    }
    if (sum + one.ms > limit) {
      heavy.push(id)
      return null
    }
    sum += one.ms
    return one.dots
  }
  return { dotsOf, heavy }
}

// ── 받아들이기 전에 제 크기로 한 번 그려 본다 (CS6) ── 무거운 그림은 홈을 멈춘다. ok = 그렸고 색까지 셌다 → 창에 그림이 반드시 보인다
export type Drawn = 'ok' | 'slow' | 'bad'
export async function tryDraw(pictures: readonly Picture[], size: Size, { limit = DRAW_LIMIT, known = counted, tools = TOOLS, alive = () => true }: { limit?: number; known?: Map<string, Counted>; tools?: Tools; alive?: () => boolean } = {}): Promise<Drawn> {
  const draw = async (): Promise<Drawn> => {
    for (const p of pictures) {
      if (!alive()) return 'bad' // 창이 닫혔거나 갈무리 보기를 켰다 → 남은 그림을 받지 않는다
      const start = performance.now()
      const img = await tools.open(p)
      const ms = tools.draw(img, p, size)
      if (performance.now() - start > limit || ms > limit) return 'slow'
      const dots = tools.count(img, p)
      if (!dots.length) return 'bad'
      known.set(keyOf(p), { dots, ms })
    }
    return 'ok'
  }
  let timer = 0
  const late = new Promise<Drawn>((done) => (timer = window.setTimeout(() => done('slow'), limit * Math.max(1, pictures.length))))
  try {
    return await Promise.race([draw(), late])
  } catch {
    return 'bad'
  } finally {
    window.clearTimeout(timer)
  }
}
