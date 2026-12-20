import { circleLayout, edgePath, nameOf, placeOf, relationEdgesAt, type CharacterSet, type Scene } from '../../../entities/character-set'
import { Sources } from './Sources'
import { Timeline } from './Timeline'

// 관계도 (다섯째 보기, 이슈 #85 걸음 2): 인물 노트의 rel.<인물>[@장면]을 고른 장면 시점으로 그린다 — SVG(설치 없음).
// 뜻을 색만으로 전하지 않는다: 이번에 바뀐 줄은 굵은 실선 + 선 위 글자 "바뀜" + 아래 목록의 "이번에 바뀜" 딱지, 무대 밖 인물은 점선 동그라미 + "무대 밖" 글자.
// 그림은 보기용(role="img" + 요약 한 줄)이고, 같은 내용을 아래 목록이 글로 준다. 장면은 연표(← → Home End)로 옮긴다
const W = 640
const H = 440
const NODE_R = 34
const LABEL_MAX = 14 // 선 위 글자 (넘치면 … — 온전한 글은 목록과 <title>에)

const cut = (s: string) => (s.length > LABEL_MAX ? `${s.slice(0, LABEL_MAX - 1)}…` : s)

export function RelationsView({ set, scene, onScene }: { set: CharacterSet; scene: Scene; onScene: (order: number) => void }) {
  const order = scene.order
  const edges = relationEdgesAt(set, order)
  const changed = edges.filter((e) => e.changed)
  const pos = circleLayout(
    set.characters.map((c) => c.id),
    W / 2,
    H / 2,
    Math.min(W, H) / 2 - NODE_R - 24,
  )
  const summary = `장면 ${order} 시점의 관계 ${edges.length}줄, 이번에 바뀐 것 ${changed.length}줄`

  return (
    <div className="cs-rel-layout">
      <Timeline scenes={set.scenes} order={order} onPick={onScene} placeName={(id) => placeOf(set, id)?.name ?? id} />
      <div className="cs-rel-cols">
        <figure className="cs-rel-figure" data-edges={edges.length} data-changed={changed.length}>
          <svg viewBox={`0 0 ${W} ${H}`} className="cs-rel-svg" role="img" aria-labelledby="cs-rel-title">
            <title id="cs-rel-title">{summary}</title>
            <defs>
              <marker id="cs-rel-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" className="cs-rel-arrow" />
              </marker>
            </defs>
            {edges.map((e) => {
              const a = pos.get(e.from)
              const b = pos.get(e.to)
              if (!a || !b) return null
              const { d, mid } = edgePath(a, b, NODE_R + 4)
              return (
                <g key={`${e.from}-${e.to}`} className="cs-rel-edge" data-changed={e.changed || undefined}>
                  <title>
                    {nameOf(set, e.from)} → {nameOf(set, e.to)}: {e.label}
                    {e.changed ? ` (이번에 바뀜${e.before ? `, 전: ${e.before}` : ', 처음 생김'})` : ''}
                  </title>
                  <path d={d} className="cs-rel-line" markerEnd="url(#cs-rel-arrow)" />
                  <text x={mid.x} y={mid.y} className="cs-rel-label" textAnchor="middle" dominantBaseline="middle">
                    {e.changed ? `바뀜 · ${cut(e.label)}` : cut(e.label)}
                  </text>
                </g>
              )
            })}
            {set.characters.map((c) => {
              const p = pos.get(c.id)
              if (!p) return null
              const here = scene.present.includes(c.id)
              return (
                <g key={c.id} className="cs-rel-node" data-here={here || undefined}>
                  <circle cx={p.x} cy={p.y} r={NODE_R} />
                  <text x={p.x} y={here ? p.y : p.y - 7} textAnchor="middle" dominantBaseline="middle" className="cs-rel-name">
                    {c.name}
                  </text>
                  {!here && (
                    <text x={p.x} y={p.y + 11} textAnchor="middle" dominantBaseline="middle" className="cs-rel-off">
                      무대 밖
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
          <figcaption className="muted">
            화살표 = 앞 인물이 뒤 인물을 어떻게 보나 · 굵은 실선과 “바뀜” = 이 장면에서 바뀐 관계 · 점선 동그라미 = 이 장면에서 무대 밖
          </figcaption>
        </figure>
        <section className="cs-rel-list" aria-label={summary}>
          <h4>
            장면 {order} 시점의 관계 <span className="cs-count">{edges.length}</span>
            <span className="muted cs-rel-list__sum" aria-live="polite">
              {' '}
              · 이번에 바뀜 {changed.length}
            </span>
          </h4>
          <ul className="cs-rels">
            {edges.map((e) => (
              <li key={`${e.from}-${e.to}`} data-changed={e.changed || undefined}>
                <span className="cs-rels__to">
                  {nameOf(set, e.from)} → {nameOf(set, e.to)}
                </span>{' '}
                {e.label}
                {e.changed && <span className="cs-fact__new">이번에 바뀜</span>}
                {e.changed && <span className="muted"> {e.before ? `(전: ${e.before})` : '(처음 생김)'}</span>} <Sources set={set} ids={e.sources} />
              </li>
            ))}
            {edges.length === 0 && <li className="muted">이 시점의 관계가 없다 — 인물 노트에 rel.&lt;인물&gt; 칸을 더하면 보인다</li>}
          </ul>
        </section>
      </div>
    </div>
  )
}
