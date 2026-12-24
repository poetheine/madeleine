// 글(매니페스트)과 장면(세트)이 함께 쓰는 카드 한 장 (이슈 #177, docs/plan/plan-storyline.md 10절). 없는 칸은 빈 채로 둔다
export type StoryItem = {
  id: string // 글 = key · 장면 = 순서
  title: string // 제목이 없으면 '' (카드가 "제목 없음"으로)
  summary: string // 글 = 메모. 장면에는 아직 칸이 없다
  group: { id: string; label: string } | null // 글 = 매니페스트의 묶음 · 장면 = 장소
  status: string | null // 글 = 발행 · 미발행
  read: number // 읽는 차례 (받은 차례, 1부터)
  when: { order: number | null; date: string | null } // 장면 = 일어난 차례 · 글 = 발행한 때 (ISO)
  threads: string[] // 줄기는 뒤 묶음에서
  to: string // 이 단위의 화면 주소
}

// 묶어 놓은 것. label이 빈 글이면 머리를 그리지 않는다
export type Lane = { id: string; label: string; items: StoryItem[] }
