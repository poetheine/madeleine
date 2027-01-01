// 카드 배경의 그림 파일 (이슈 #264, docs/security/security-card-style.md CS12 · CS14 · CS15 · CS18). 읽기만 한다 — 폴더도 파일도 만들지 않는다.
//   GET /api/card-images — 쓸 수 있는 그림의 이름 · 크기 · 지문 · GET /api/card-images/<지문> — 그림 하나. 이름으로는 달라고 할 수 없다
// 카드 파일에 적힌 이름은 폴더의 실제 목록과 견주기만 하고 경로로 잇지 않는다. 이름과 경로는 목록의 답 말고는 어디에도 싣지 않는다 (오류의 답 · 터미널)
import { createHash } from 'node:crypto'
import { constants, type BigIntStats } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { PRINT, type LookAt } from '@madeleine/db'
import { readEnv } from '@madeleine/db/env'
import { userDir } from '@madeleine/db/user-dir'
import type { PartSite, ReadDoor, Road } from '@madeleine/gate'
import { FILE_NAME, LOOK_LIMITS } from '../../../../schemas/card-look.ts'
import { visible } from '../../../../schemas/unknown-keys.ts'
import { headOf } from '../session-media/head.ts'
import { siteDir } from '../user-folder-guard.ts'

export const IMAGE_LIMITS = { bytes: 3 * 1024 * 1024, side: 4096, list: 200 } as const
export type CardImage = { name: string; size: number; w: number; h: number; print: string }
type Read = CardImage & { type: string }
export type CardImages = {
  look: LookAt // 카드에 적힌 이름들의 지금 지문
  list: () => Promise<{ images: CardImage[]; more: number }> // more = 목록에 싣지 않은 이름의 수
  send: (print: string) => Promise<{ type: string; bytes: Buffer } | null>
}

// 잘못 적으면(상대 경로 · 빈 값) 던진다 — 몰래 기본 자리로 돌아가지 않게
export function cardImagesDirOf(raw: string | undefined, home = homedir()): string {
  if (raw === undefined) return join(userDir(home), 'card-images')
  if (!raw || !isAbsolute(raw)) throw new Error('MADELEINE_CARD_IMAGES_DIR는 절대 경로여야 한다')
  return resolve(raw)
}
// 개발 사이트는 MADELEINE_CARD_IMAGES_DIR를 따로 줄 때만. null이면 폴더를 열지 않고, 목록은 비고 그림은 없다
export const myCardImagesDir = (site: Pick<PartSite, 'id'>, raw: string | undefined, home?: string) => siteDir(site, raw, cardImagesDirOf, home)
export const siteCardImages = (site: Pick<PartSite, 'id'>) => cardImages(() => myCardImagesDir(site, readEnv(process.env, 'CARD_IMAGES_DIR')))

// ── 파일 하나 ──
const keyOf = (st: BigIntStats) => [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join(':')

// 링크를 따라가지 않고 열어, 연 파일의 크기를 다시 본다. 읽는 사이 바뀌었으면 없는 것으로
async function load(at: string): Promise<{ key: string; bytes: Buffer } | null> {
  // 폴더의 목록 뒤에 링크로 갈아 끼우면 폴더 밖이 열린다 → 여기서 다시 보고, 여는 것도 따라가지 않는다(O_NOFOLLOW). 겹친 막이라 하나를 빼도 시험이 모른다
  if (!(await lstat(at)).isFile()) return null
  const fh = await open(at, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const st = await fh.stat({ bigint: true })
    const size = Number(st.size)
    if (!st.isFile() || size > IMAGE_LIMITS.bytes) return null
    const buf = Buffer.alloc(size + 1)
    let got = 0
    while (got < buf.length) {
      const { bytesRead } = await fh.read(buf, got, buf.length - got, got)
      if (!bytesRead) break
      got += bytesRead
    }
    return got === size && keyOf(await fh.stat({ bigint: true })) === keyOf(st) ? { key: keyOf(st), bytes: buf.subarray(0, size) } : null
  } finally {
    await fh.close()
  }
}
const printOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

// 형식은 확장자가 아니라 내용으로. 움직이는 것은 받지 않는다: headOf는 가로세로까지만 본다
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
async function pictureIn(b: Buffer): Promise<Omit<Read, 'name' | 'print'> | null> {
  const head = await headOf(async (at, len) => b.subarray(at, at + len))
  if (!head || !TYPES.includes(head.type) || head.w > IMAGE_LIMITS.side || head.h > IMAGE_LIMITS.side) return null
  if (head.type === 'image/png' && has(b, 8, ['acTL'], (at) => [b.toString('latin1', at + 4, at + 8), at + 12 + b.readUInt32BE(at)])) return null
  if (head.type === 'image/webp' && ((b.toString('latin1', 12, 16) === 'VP8X' && b[20] & 2) || has(b, 12, ['ANIM', 'ANMF'], (at) => [b.toString('latin1', at, at + 4), at + 8 + b.readUInt32LE(at + 4) + (b.readUInt32LE(at + 4) % 2)]))) return null
  return { type: head.type, w: head.w, h: head.h, size: b.length }
}
// 토막의 이름을 차례로 보며 그 가운데 하나가 있나
function has(b: Buffer, from: number, names: string[], step: (at: number) => [name: string, next: number]): boolean {
  for (let at = from; at + 8 <= b.length; ) {
    const [name, next] = step(at)
    if (names.includes(name)) return true
    at = next
  }
  return false
}

// 크기 · 고친 때 · 바뀐 때 · 파일 번호가 그대로면 앞에 읽은 것을 쓴다 (CS12)
const KEEP = 500
const known = new Map<string, { key: string; row: Omit<Read, 'name'> | null }>()
async function look(at: string): Promise<Omit<Read, 'name'> | null> {
  try {
    const st = await lstat(at, { bigint: true })
    if (!st.isFile() || Number(st.size) > IMAGE_LIMITS.bytes) return null
    const was = known.get(at)
    if (was?.key === keyOf(st)) return was.row
    const got = await load(at)
    if (!got) return null
    const picture = await pictureIn(got.bytes)
    const row = picture && { ...picture, print: printOf(got.bytes) }
    known.delete(at)
    if (known.size >= KEEP) known.delete(known.keys().next().value!)
    known.set(at, { key: got.key, row })
    return row
  } catch {
    return null
  }
}

const nfc = (name: string) => name.normalize('NFC') // Finder는 한글을 풀어 쓴다

// dirOf는 요청마다 부른다 — 켠 뒤에 만든 폴더 · 바꾼 링크도 보게
export function cardImages(dirOf: () => string | null): CardImages {
  // 폴더에 있는, 그림의 이름을 한 보통 파일: 모아 쓴 이름 → 자리. 폴더가 링크면 닫는다
  const places = async (): Promise<Map<string, string>> => {
    try {
      const dir = dirOf()
      if (dir === null || !(await lstat(dir)).isDirectory()) return new Map()
      const files = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name)
      return new Map(files.filter((n) => FILE_NAME.test(nfc(n)) && nfc(n).length <= LOOK_LIMITS.fileName && visible(nfc(n)) === nfc(n)).sort().map((n) => [nfc(n), join(dir, n)]))
    } catch {
      return new Map()
    }
  }
  return {
    async look(names) {
      if (!names.length) return () => null
      const all = await places()
      const prints = new Map<string, string | null>()
      for (const n of names) {
        const at = all.get(n)
        prints.set(n, at === undefined ? null : ((await look(at))?.print ?? null))
      }
      return (file) => prints.get(file) ?? null
    },
    async list() {
      const all = [...(await places())]
      const images: CardImage[] = []
      for (const [name, at] of all.slice(0, IMAGE_LIMITS.list)) {
        const row = await look(at)
        if (row) images.push({ name, size: row.size, w: row.w, h: row.h, print: row.print })
      }
      return { images, more: Math.max(0, all.length - IMAGE_LIMITS.list) }
    },
    async send(print) {
      if (!PRINT.test(print)) return null
      const all = [...(await places()).values()]
      // 앞에 읽은 것에서 먼저 찾는다. 카드에 적힌 그림은 홈을 읽을 때 이미 기억했다 → 모르는 지문은 기억하는 수까지만 찾는다
      const at = all.find((p) => known.get(p)?.row?.print === print)
      for (const place of at === undefined ? all.slice(0, KEEP) : [at]) {
        const row = await look(place)
        if (row?.print !== print) continue
        const got = await load(place).catch(() => null)
        // look과 load 사이에 바뀌었으면 확인하지 않은 그림이다 → 줄 바이트로 다시 센다 (CS12). 그 틈은 시험이 만들지 못한다
        if (got && printOf(got.bytes) === print) return { type: row.type, bytes: got.bytes }
      }
      return null
    },
  }
}
export const NO_IMAGES: CardImages = { look: async () => () => null, list: async () => ({ images: [], more: 0 }), send: async () => null }

// ── 길 ──
export const IMAGE_REASON = '카드의 그림은 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'
export const imageDoor: ReadDoor = {
  kind: 'opened',
  shape: (method, path) => method === 'GET' && /^\/api\/card-images(?:\/[0-9a-f]{64})?$/.test(path),
  deny: ({ secFetchSite }) => (secFetchSite === 'same-origin' ? null : IMAGE_REASON),
  team: 'always',
}
const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' }
export function mountCardImages(road: Road, images: CardImages) {
  road.get('/card-images', async (c) => c.json(await images.list().catch(() => ({ images: [], more: 0 })), 200, HEADERS))
  road.get('/card-images/:print', async (c) => {
    const got = await images.send(c.req.param('print')).catch(() => null)
    return got ? c.body(new Uint8Array(got.bytes), 200, { ...HEADERS, 'Content-Type': got.type }) : c.json({ detail: '없는 그림이다' }, 404, HEADERS)
  })
}
