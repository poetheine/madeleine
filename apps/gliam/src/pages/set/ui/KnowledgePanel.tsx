import { knowledgeAt, knownCount, learnedAt, nameOf, relationsAt, valueAt, type CharacterSet, type Fact } from '../../../entities/character-set'
import { Sources } from './Sources'

// 고른 인물이 고른 시점에 아는 것 · 원하는 것 · 관계 (시안 ui/KnowledgePanel.tsx). "다른 인물만 아는 것" = 극적 아이러니의 자리.
// "이번에 앎" · "이번에 바뀜"은 색이 아니라 글자 딱지로
// 걸음 3: onEditFact가 있으면(쓰기가 켜진 사이트) 사실마다 "고치기" 단추 — 무대 가운데 칸에 사실 폼이 열린다
type EditFact = { onEditFact?: (id: string) => void; editing?: string }

function FactEditButton({ f, onEditFact, editing }: EditFact & { f: Fact }) {
  if (!onEditFact) return null
  return (
    <button type="button" className="cs-fact__edit" onClick={() => onEditFact(f.id)} aria-pressed={editing === f.id} aria-label={`사실 고치기: ${f.text.slice(0, 30)}`}>
      고치기
    </button>
  )
}

function FactRow({ set, f, who, order, onEditFact, editing }: { set: CharacterSet; f: Fact; who: string; order: number } & EditFact) {
  const fresh = learnedAt(f, who, order)
  return (
    <li className="cs-fact" data-fresh={fresh || undefined}>
      {fresh && <span className="cs-fact__new">이번에 앎</span>}
      <span className="cs-fact__text">{f.text}</span>
      <Sources set={set} ids={f.sources} />
      <FactEditButton f={f} onEditFact={onEditFact} editing={editing} />
    </li>
  )
}

export function KnowledgePanel({ set, who, order, onEditFact, editing }: { set: CharacterSet; who: string; order: number } & EditFact) {
  const c = set.characters.find((x) => x.id === who)
  if (!c) return null
  const k = knowledgeAt(set, who, order)
  const goal = valueAt(c.goal, order)
  const rels = relationsAt(set, who, order)
  const known = knownCount(k)
  return (
    <section className="cs-know" aria-label={`${c.name}이(가) 장면 ${order}에서 아는 것`} data-known={known} data-unknown={k.othersOnly.length}>
      <header className="cs-know__head">
        <h3>{c.name}</h3>
        <span className="cs-know__sum muted" aria-live="polite">
          장면 {order} 시점 · 아는 것 {known} · 모르는 것 {k.othersOnly.length}
        </span>
      </header>
      {goal && (
        <p className="cs-know__goal">
          <span className="cs-label">원하는 것</span> {goal.value}
          {goal.since === order && order > 1 && <span className="cs-fact__new">이번에 바뀜</span>}
        </p>
      )}
      <h4 className="cs-know__h">
        혼자 · 몇몇만 아는 것 <span className="cs-count">{k.own.length}</span>
      </h4>
      <ul className="cs-facts">
        {k.own.map((f) => (
          <FactRow key={f.id} set={set} f={f} who={who} order={order} onEditFact={onEditFact} editing={editing} />
        ))}
        {k.own.length === 0 && <li className="muted">없음</li>}
      </ul>
      <h4 className="cs-know__h">
        모두 아는 것 <span className="cs-count">{k.common.length}</span>
      </h4>
      <ul className="cs-facts">
        {k.common.map((f) => (
          <FactRow key={f.id} set={set} f={f} who={who} order={order} onEditFact={onEditFact} editing={editing} />
        ))}
        {k.common.length === 0 && <li className="muted">없음</li>}
      </ul>
      <h4 className="cs-know__h">
        모르는 것 (다른 인물만 앎) <span className="cs-count">{k.othersOnly.length}</span>
      </h4>
      <ul className="cs-facts cs-facts--hidden">
        {k.othersOnly.map((f) => (
          <li key={f.id} className="cs-fact">
            <span className="cs-fact__text">{f.text}</span>
            <span className="muted">
              — 아는 인물:{' '}
              {f.scope === 'private'
                ? f.knowers
                    .filter((x) => x.since <= order)
                    .map((x) => nameOf(set, x.who))
                    .join(' · ')
                : ''}
            </span>
            <FactEditButton f={f} onEditFact={onEditFact} editing={editing} />
          </li>
        ))}
        {k.othersOnly.length === 0 && <li className="muted">없음</li>}
      </ul>
      <h4 className="cs-know__h">이 시점의 관계</h4>
      <ul className="cs-rels">
        {rels.map((r) => (
          <li key={r.to}>
            <span className="cs-rels__to">{nameOf(set, r.to)}</span> {r.now.value}
            {r.now.since === order && order > 1 && <span className="cs-fact__new">이번에 바뀜</span>}
          </li>
        ))}
        {rels.length === 0 && <li className="muted">없음</li>}
      </ul>
    </section>
  )
}
