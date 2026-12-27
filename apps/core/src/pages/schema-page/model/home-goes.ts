import { keywordIdOf, linkIdOf } from '@madeleine/db/home'
import { GRID_COLS, growBox, type HomeCard, type HomeView } from '@schemas/home-cards'
import type { HomeSource } from '@schemas/page-schema'

// 홈의 답에 실린 것 가운데 DB에서 온 것 — 바로가기의 갈 곳과 키워드의 이름 (packages/db/src/home-links.ts · home-keywords.ts). 켜 둔 홈이 스스로 바뀔 때 카드의 글과 갈라 본다

// 이 표들의 줄이 바뀌면 홈의 답도 다시 읽어야 하나
export const goesBy = (view: HomeView, tables: ReadonlySet<string>) => {
  const uses = (s: HomeSource | undefined) => !!s && ((tables.has('portal.links') && s.kind === 'shortcut' && linkIdOf(s.to) !== null) || (tables.has('portal.keywords') && s.kind === 'table' && keywordIdOf(s) !== null))
  return view.sections.some((s) => uses(s.source) || uses(s.pending?.source))
}

// DB에서 온 것만 달라졌나
const FROM_DB = ['go', 'pendingGo', 'keyword', 'pendingKeyword', 'min']
const bare = (view: HomeView) => JSON.stringify(view, (k, v: unknown) => (FROM_DB.includes(k) ? undefined : v))
export const onlyGoes = (a: HomeView, b: HomeView) => bare(a) === bare(b)

// DB를 잠깐 읽지 못한 답: 같은 것을 가리키는 카드는 보던 갈 곳과 이름을 그대로 둔다. 카드의 글은 새 답을 따른다
export function keepRead(got: HomeView, seen: HomeView): HomeView {
  const layout = { ...got.layout }
  let kept = false
  const same = (a: HomeSource | undefined, b: HomeSource | undefined) => JSON.stringify(a) === JSON.stringify(b)
  const sections = got.sections.map((s): HomeCard => {
    const was = seen.sections.find((x) => x.id === s.id)
    if (!was) return s
    const out = { ...s }
    if (unread(s.go) && was.go && same(s.source, was.source)) {
      out.go = was.go
      // 받은 링크의 최소 칸과 "갈 곳이 바뀌었다"는 표시도 갈 곳을 읽어야 안다
      if (was.min) {
        out.min = was.min
        if (Object.hasOwn(layout, s.id)) layout[s.id] = growBox(layout[s.id], was.min, got.cols ?? GRID_COLS)
      }
      if (was.check?.goChanged) out.check = { ...(s.check ?? { state: 'same' as const, changes: [], lines: [] }), goChanged: true }
    }
    if (unread(s.keyword) && was.keyword && same(s.source, was.source)) out.keyword = was.keyword
    if (unread(s.pendingGo) && was.pendingGo && same(s.pending?.source, was.pending?.source)) out.pendingGo = was.pendingGo
    if (unread(s.pendingKeyword) && was.pendingKeyword && same(s.pending?.source, was.pending?.source)) out.pendingKeyword = was.pendingKeyword
    kept ||= out.go !== s.go || out.keyword !== s.keyword || out.pendingGo !== s.pendingGo || out.pendingKeyword !== s.pendingKeyword
    return out
  })
  return kept ? { ...got, sections, ...(got.layout ? { layout } : {}) } : got
}
const unread = (x: object | undefined) => !!x && 'unread' in x
