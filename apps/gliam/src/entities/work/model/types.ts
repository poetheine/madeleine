// GET /api/works · /api/works?list · /api/works/<작품>의 답 (apps/gliam/api/works/read.ts). 이름은 늘 폴더 이름이고, 파일의 경로는 오지 않는다
export type WorkStatus = 'draft' | 'in-production' | 'published' | 'on-hold'
export type WorkSize = { width?: number | string; height?: number | string; seconds?: number | string; count?: number | string }
type Broken = { id: string; broken: true }
type Facts = { id: string; broken: false; title: string; genre: string; status: WorkStatus | null; size: WorkSize }
export type WorkRow = Broken | (Facts & {
  takes: number | null // null = 시안 목록(studio.json)이 없다
  moments: [built: number, of: number] | null
  asks: number // 작품이 사용자에게 묻는 것
  opens: boolean // 나란히 볼 것이 있다
})
export type WorkTake = { id: string; cut: number; title: string; kind: 'film' | 'image'; fps: number | null; ask: string; file: { at: number; size: number } | null; big?: true /* 있지만 너무 커서 열지 않는다 */ }
export type WorkStory = { title: string; key: string | null /* null = 제목만 */ }
export type WorkDetail = Broken | (Facts & {
  cuts: { title: string; docs: string[] }[]
  takes: WorkTake[]
  docs: { key: string; title: string }[]
  stories: WorkStory[]
  others: number // 여기서 열지 않는 갈래의 시안
  skipped: number // 꼴이 틀려 읽지 못한 것
})
export type OpenWork = Extract<WorkDetail, { broken: false }>
export type WorksOpen = { open: boolean }
export type WorkList = { open: false } | { open: true; works: WorkRow[] }

export const WORK_STATUS: Record<WorkStatus, string> = { draft: '구상', 'in-production': '만드는 중', published: '발행함', 'on-hold': '멈춤' }

// 크기의 한 줄: 1080 × 1920 · 20초 · 4장. 모르면 빈 글. 숫자가 아니면 적힌 그대로
export function sizeText({ width, height, seconds, count }: WorkSize): string {
  const unit = (v: number | string | undefined, name: string) => (v === undefined ? '' : typeof v === 'number' ? `${v}${name}` : v)
  const sides = [width, height].filter((v) => v !== undefined).join(' × ')
  return [sides, unit(seconds, '초'), unit(count, '장')].filter(Boolean).join(' · ')
}
