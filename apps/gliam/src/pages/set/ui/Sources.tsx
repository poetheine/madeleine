import { SOURCE_KIND_LABEL, type CharacterSet } from '../../../entities/character-set'

// 칸마다 붙는 출처 딱지 (시안 ui/Sources.tsx). 색이 아니라 글자(책 · 사진 · 답사 · 구술 · 지어냄)로 갈래를 알린다. 지어냄은 점선
export const KIND_LABEL = SOURCE_KIND_LABEL

export function Sources({ set, ids }: { set: CharacterSet; ids: string[] }) {
  const found = ids.flatMap((id) => set.sources.filter((x) => x.id === id))
  if (!found.length)
    return (
      <span className="cs-src">
        <span className="cs-src__tag cs-src__tag--none">출처 없음</span>
      </span>
    )
  return (
    <span className="cs-src">
      {found.map((s) => {
        const full = s.where ? `${s.title} · ${s.where}` : s.title
        return (
          <span key={s.id} className={`cs-src__tag cs-src__tag--${s.kind}`} title={full} data-kind={s.kind}>
            {KIND_LABEL[s.kind]}
            <span className="sr-only"> 출처: {full}</span>
          </span>
        )
      })}
    </span>
  )
}
