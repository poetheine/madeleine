import type { HomeCard } from '@schemas/home-cards'

// 갈무리 보기에서 내 카드의 글 가리기: 이름 · 빈 상태 · 출처 글 · 세기 이름 · 까닭은 사용자가 파일에 쓴 글이라 화면에 싣지 않는다. 저장소의 기본 카드는 그대로
// 확인 글(check) · 기다리는 새 선언(pending)은 기본 카드 자리에 붙어 있어도 가린다
export function coverMine(one: HomeCard): HomeCard {
  const { pending: _pending, pendingGo: _pendingGo, pendingKeyword: _pendingKeyword, keyword: _keyword, check, ...rest } = one
  const s: HomeCard = check ? { ...rest, check: { state: check.state, changes: [], lines: [] } } : rest
  if (!s.mine) return s
  const { row } = s.source
  const { icon: _icon, color: _color, ...plain } = s // 한 칸 아이콘에서는 그림이 곧 이름이다 → 기본 그림으로 (HC45)
  return {
    ...plain,
    title: '내 카드',
    empty: '보일 줄이 없다',
    source: { ...s.source, ...(s.source.to ? { to: '' } : {}), ...(s.source.doc ? { doc: '' } : {}), ref: '내 카드 파일', ...(row?.counts ? { row: { ...row, counts: row.counts.map((c) => ({ ...c, label: '수' })) } } : {}) },
    ...(s.go ? { go: { kind: 'none' as const, why: '갈 곳은 갈무리 보기에서 숨김' } } : {}),
    ...(s.problems ? { problems: ['까닭은 갈무리 보기에서 숨김'] } : {}),
  }
}
