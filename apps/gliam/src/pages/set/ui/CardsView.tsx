import { Link, useSearchParams } from 'react-router'
import { knowledgeAt, knownCount, nameOf, placeOf, type CharacterSet, type Scene } from '../../../entities/character-set'
import { setPath } from '../../../shared/lens'
import { byHappened, CardDeck, lanesOf, sceneItems, SidePart } from '../../../widgets/story-cards'

// 장면 카드 (이슈 #177, docs/plan/plan-storyline.md 10절). 보기만. 일어난 차례로 잇고, 고르면 장소로 묶는다 (?by=place).
// 고른 장면은 다른 보기와 같은 ?scene= — 여기서는 주소에 적힌 때에만 곁 칸이 열린다
type Props = { set: CharacterSet; name: string; bookId?: string; scene?: Scene; onScene: (order: number) => void }

export function CardsView({ set, name, bookId, scene, onScene }: Props) {
  const [params, setParams] = useSearchParams()
  const byPlace = params.get('by') === 'place'
  const put = (key: string, value: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        if (value === null) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true, flushSync: true }, // 곧바로 그린다 — 화살표로 빨리 오갈 때 곁 칸이 초점과 어긋나지 않게
    )
  const items = byHappened(sceneItems(set, name, bookId))
  const lanes = lanesOf(items, (i) => (byPlace ? i.group : null), '장소가 적히지 않음')
  const sceneOf = (id: string) => set.scenes.find((s) => String(s.order) === id)!
  const at = (view?: string, who?: string) => `${setPath(bookId, name, view)}?scene=${scene?.order}${who ? `&who=${encodeURIComponent(who)}` : ''}`
  const who = params.get('who') ?? undefined // 무대 · 핫시팅으로 갈 때 고른 인물도 따라간다
  const place = scene && placeOf(set, scene.place)

  return (
    <>
      <div className="sc-tools">
        <span className="muted">장면 {items.length}</span>
        <label>
          묶기{' '}
          <select value={byPlace ? 'place' : ''} onChange={(e) => put('by', e.target.value || null)}>
            <option value="">묶지 않음 (일어난 차례)</option>
            <option value="place">장소</option>
          </select>
        </label>
      </div>
      {items.every((i) => !i.group) && <p className="muted">장소가 적힌 장면이 아직 없다{byPlace && '. 묶지 않고 일어난 차례로 이었다'}</p>}
      <CardDeck
        label="장면 카드"
        lanes={lanes}
        lineOf={(i) => [`장면 ${i.when.order}`, byPlace ? '' : (i.group?.label ?? ''), sceneOf(i.id).present.map((id) => nameOf(set, id)).join(', ')].filter(Boolean)}
        unit="개"
        open={scene ? String(scene.order) : null}
        onOpen={(id) => (id === null ? put('scene', null) : onScene(Number(id)))}
        sub={scene && `장면 ${scene.order}`}
      >
        {scene && (
          <>
            <dl>
              <SidePart name="때">{scene.when || <span className="muted">적히지 않음</span>}</SidePart>
              <SidePart name="장소">{place?.name || <span className="muted">적히지 않음</span>}</SidePart>
            </dl>
            <h4>무대 위에서 아는 것</h4>
            {scene.present.length ? (
              <ul className="sc-side__list">
                {scene.present.map((id) => {
                  const k = knowledgeAt(set, id, scene.order)
                  return (
                    <li key={id} data-who={id} data-known={knownCount(k)}>
                      <strong>{nameOf(set, id)}</strong> 아는 것 {knownCount(k)} · 모르는 것 {k.othersOnly.length}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="muted">무대 위에 적힌 인물이 없다</p>
            )}
            <p className="sc-side__go">
              <Link to={at(undefined, who)}>무대로</Link>
              <Link to={at('hotseat', who)}>핫시팅으로</Link>
            </p>
          </>
        )}
      </CardDeck>
    </>
  )
}
