// 카드 배경으로 쓸 수 있는 그림 파일의 목록 — GET /api/card-images (docs/security/security-card-style.md CS15). 이름은 이 답과 카드 파일에만 있다
export type CardImageRow = { name: string; size: number; w: number; h: number; print: string }
export type CardImageList = { images: CardImageRow[]; more: number } // more = 200개가 넘어 싣지 않은 수

export async function readCardImages(signal: AbortSignal): Promise<CardImageList> {
  const r = await fetch('/api/card-images', { cache: 'no-store', headers: { Accept: 'application/json' }, signal })
  if (!r.ok) throw new Error(String(r.status))
  const { images, more } = (await r.json()) as Partial<CardImageList>
  return { images: Array.isArray(images) ? images : [], more: Number(more) || 0 }
}
