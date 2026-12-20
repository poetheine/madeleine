import { knowledgeAt, knownCount, placeOf, type CharacterSet } from '../../../entities/character-set'
import { KnowledgePanel } from './KnowledgePanel'

// 표 (시안 배치 B, 둘째 보기): 줄 = 인물, 열 = 장면. 칸 = 그 장면에 있으면 장소, 없으면 "— 무대 밖" (점선 + 글자). 칸을 누르면 아래에 그 시점에 아는 것
export function MatrixView({ set, who, order, onCell }: { set: CharacterSet; who: string; order: number; onCell: (who: string, order: number) => void }) {
  return (
    <div className="cs-matrix-layout">
      <div className="cs-matrix-wrap">
        <table className="cs-matrix">
          <caption className="sr-only">인물 × 장면. 칸을 누르면 아래에 그 인물이 그 장면에서 아는 것</caption>
          <thead>
            <tr>
              <th scope="col">인물</th>
              {set.scenes.map((s) => (
                <th key={s.id} scope="col">
                  <span className="cs-timeline__no">{s.order}</span> {s.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {set.characters.map((c) => (
              <tr key={c.id}>
                <th scope="row">{c.name}</th>
                {set.scenes.map((s) => {
                  const here = s.present.includes(c.id)
                  const k = knowledgeAt(set, c.id, s.order)
                  const on = who === c.id && order === s.order
                  return (
                    <td key={s.id} data-here={here || undefined}>
                      <button type="button" className="cs-cell" aria-pressed={on} onClick={() => onCell(c.id, s.order)} data-who={c.id} data-order={s.order} data-known={knownCount(k)}>
                        <span className="cs-cell__place">{here ? (placeOf(set, s.place)?.name ?? '무대 위') : '— 무대 밖'}</span>
                        <span className="cs-cell__meta">
                          앎 {knownCount(k)} · 모름 {k.othersOnly.length}
                        </span>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <KnowledgePanel set={set} who={who} order={order} />
    </div>
  )
}
