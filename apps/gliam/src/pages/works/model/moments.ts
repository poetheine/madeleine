import type { OpenWork, WorkTake } from '../../../entities/work'
import type { Moment, Story, Take } from '../../../widgets/story-film'

// 작품의 자료 → 모듈의 모양 (docs/plan/plan-gliam-works.md 7절). 순간 = 컷 하나이고 이름은 1부터의 차례다 — 컷에는 id가 없다
export type Texts = Record<string, { text: string | null; bad?: boolean }>
const FPS = 30 // 적혀 있지 않을 때

// 먼저 여는 판 = 파일이 가장 새것. 파일이 없는 판은 뒤로
const newest = (a: WorkTake, b: WorkTake) => (b.file?.at ?? -1) - (a.file?.at ?? -1)

export function momentsOf(work: OpenWork, texts: Texts): Moment[] {
  const titles = new Map([...work.docs, ...work.stories].flatMap((d) => (d.key ? [[d.key, d.title] as const] : [])).reverse())
  const whole = work.stories.flatMap((s) => (s.key ? [s.key] : [])) // 작품이 통째로 가리킨 이야기는 모든 순간에서 읽는다
  const read = (keys: string[]): Story[] => [...new Set(keys)].map((id) => ({ id, title: titles.get(id) ?? id, ...(texts[id] ?? { text: null }) }))
  if (!work.cuts.length) return whole.length ? [{ id: '1', title: work.title, stories: read(whole), builds: [] }] : [] // 영상 없는 작품
  return work.cuts.map((cut, i) => ({
    id: String(i + 1),
    title: cut.title,
    stories: read([...cut.docs, ...whole]),
    builds: work.takes.filter((t) => t.cut === i).sort(newest).map((t) => ({ take: t.id })),
  }))
}
export const takesOf = (work: OpenWork): Take[] =>
  work.takes.map(({ id, title, kind, fps, ask, file, big }) => ({ id, title, kind, fps: fps ?? FPS, ...(ask && { mark: '작가 차례' }), ...(!file && { shut: big ? '너무 커서 열지 않음' : '파일 없음' }) }))
