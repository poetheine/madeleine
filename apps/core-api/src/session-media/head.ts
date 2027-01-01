// 그림 파일의 머리 읽기 (docs/plan/plan-thread-media.md 5절 8 · 10): 형식과 가로세로만. 그림을 풀지 않는다 — 푸는 것은 브라우저가 따로 가둔 곳에서 한다.
// 형식은 이 표에서만 고른다 (TM8). SVG는 스크립트와 바깥 주소를 품을 수 있는 글 파일이라 없다
export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | 'image/avif'
const BY_EXT: Record<string, ImageType> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' }
export const typeOfName = (path: string): ImageType | null => BY_EXT[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? null

export interface Head {
  type: ImageType
  w: number
  h: number
}
// at부터 len바이트. 파일이 거기까지 없으면 있는 만큼
export type ReadAt = (at: number, len: number) => Promise<Buffer>

// 모르는 꼴이거나 가로세로를 읽지 못하면 null
export async function headOf(read: ReadAt): Promise<Head | null> {
  const b = await read(0, 32)
  const ascii = (from: number, to: number) => b.toString('latin1', from, to)
  if (b.length < 16) return null
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return ascii(12, 16) === 'IHDR' && b.length >= 24 ? sized('image/png', b.readUInt32BE(16), b.readUInt32BE(20)) : null
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return sized('image/gif', b.readUInt16LE(6), b.readUInt16LE(8))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return webp(b, ascii(12, 16))
  if (b[0] === 0xff && b[1] === 0xd8) return jpeg(read)
  if (ascii(4, 8) === 'ftyp') return avif(read, b.readUInt32BE(0))
  return null
}
const sized = (type: ImageType, w: number, h: number): Head | null => (w > 0 && h > 0 ? { type, w, h } : null)

function webp(b: Buffer, kind: string): Head | null {
  if (b.length < 30) return null
  if (kind === 'VP8X') return sized('image/webp', b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1)
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21)
    return b[20] === 0x2f ? sized('image/webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1) : null
  }
  return kind === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a ? sized('image/webp', b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff) : null
}

// 크기가 적힌 토막(SOF)까지 토막의 길이만큼 건너뛴다
async function jpeg(read: ReadAt): Promise<Head | null> {
  let at = 2
  for (let n = 0; n < 1000; n++) {
    const b = await read(at, 9)
    if (b.length < 9 || b[0] !== 0xff) return null
    const mark = b[1]
    if (mark === 0xff) at += 1 // 채움
    else if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return sized('image/jpeg', b.readUInt16BE(7), b.readUInt16BE(5))
    else if (mark === 0xd9 || mark === 0xda || b.readUInt16BE(2) < 2) return null
    else at += 2 + b.readUInt16BE(2)
  }
  return null
}

// ftyp → meta 안의 ispe(가로세로). 격자 · 투명 · 작은 사본마다 하나씩 있어 가장 큰 것을 쓴다
async function avif(read: ReadAt, ftyp: number): Promise<Head | null> {
  if (ftyp < 16 || ftyp > 1024) return null
  const brands = (await read(8, ftyp - 8)).toString('latin1')
  if (!/^(?:.{4})*?avi[fs]/s.test(brands)) return null
  let at = ftyp
  for (let n = 0; n < 16; n++) {
    const box = await read(at, 8)
    if (box.length < 8) return null
    const size = box.readUInt32BE(0)
    if (box.toString('latin1', 4, 8) !== 'meta') {
      if (size < 8) return null
      at += size
      continue
    }
    if (size < 8 || size > 1024 * 1024) return null
    const meta = await read(at, size)
    if (meta.length < size) return null
    let [w, h] = [0, 0]
    for (let i = meta.indexOf('ispe', 0, 'latin1'); i !== -1 && i + 16 <= meta.length; i = meta.indexOf('ispe', i + 4, 'latin1')) {
      w = Math.max(w, meta.readUInt32BE(i + 8))
      h = Math.max(h, meta.readUInt32BE(i + 12))
    }
    return sized('image/avif', w, h)
  }
  return null
}

// 통째로 읽은 것이 끝까지 쓰인 파일인가. 렌더가 아직 쓰는 중이면 머리는 맞는데 끝이 없다
export function finished(type: ImageType, b: Buffer): boolean {
  if (type === 'image/png') return b.lastIndexOf(Buffer.from('IEND')) > 0
  if (type === 'image/jpeg') return b.lastIndexOf(Buffer.from([0xff, 0xd9])) > b.lastIndexOf(Buffer.from([0xff, 0xda]))
  if (type === 'image/webp') return b.readUInt32LE(4) + 8 <= b.length
  return true
}
