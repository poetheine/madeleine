import { useState } from 'react'
import { knowledgeAt, knownCount, placeOf, valueAt, type CharacterSet, type Scene } from '../../../entities/character-set'
import { FactEditor, SceneEditor } from './CardEditors'
import { KnowledgePanel } from './KnowledgePanel'
import { EditButton } from './NoteEditor'
import type { EditContext } from './SheetView'
import { Sources } from './Sources'
import { Timeline } from './Timeline'

// 무대 (시안 배치 A, 정한 것 6의 기본 보기): 위 = 연표 띠, 가운데 = 그 장면의 장소와 무대 위 인물, 오른쪽 = 고른 인물이 그 시점에 아는 것.
// 걸음 3: 가운데 칸이 장면 고치기 · 사실 고치기 폼으로 바뀐다 (사실은 오른쪽 목록의 "고치기"로)
type Editing = { kind: 'scene'; id: string } | { kind: 'fact'; id: string } | null

export function StageView({
  set,
  scene,
  who,
  onScene,
  onWho,
  edit,
}: {
  set: CharacterSet
  scene: Scene
  who: string
  onScene: (order: number) => void
  onWho: (id: string) => void
  edit: EditContext
}) {
  const [editing, setEditing] = useState<Editing>(null)
  const order = scene.order
  const fact = editing?.kind === 'fact' ? set.facts.find((f) => f.id === editing.id) : undefined
  const close = () => setEditing(null)
  const place = placeOf(set, scene.place)
  const off = set.characters.filter((c) => !scene.present.includes(c.id))

  return (
    <div className="cs-stage-layout">
      <Timeline scenes={set.scenes} order={order} onPick={onScene} placeName={(id) => placeOf(set, id)?.name ?? id} />
      <div className="cs-stage">
        {editing?.kind === 'scene' && editing.id === scene.id ? (
          <SceneEditor set={set} scene={scene} name={edit.name} files={edit.files} refresh={edit.refresh} onClose={close} />
        ) : fact ? (
          <FactEditor set={set} fact={fact} name={edit.name} files={edit.files} refresh={edit.refresh} onClose={close} />
        ) : (
        <section className="cs-board" aria-label={`장면 ${order} 무대`}>
          <header className="cs-board__head">
            <h3>
              {order}. {scene.title}
            </h3>
            <span className="muted">{scene.when}</span>
            <EditButton label="장면 고치기" write={edit.write} onClick={() => setEditing({ kind: 'scene', id: scene.id })} id="cs-scene-edit-why" />
          </header>
          {place ? (
            <div className="cs-place">
              <p className="cs-place__name">
                <span className="cs-label">장소</span> {place.name}
              </p>
              <p>
                {place.look.value} <Sources set={set} ids={place.look.sources} />
              </p>
              {place.sound && (
                <p className="muted">
                  <span className="cs-label">소리 · 냄새</span> {place.sound.value} <Sources set={set} ids={place.sound.sources} />
                </p>
              )}
            </div>
          ) : (
            <p className="muted">
              <span className="cs-label">장소</span> 적히지 않음
            </p>
          )}
          <p className="cs-label cs-board__on">무대 위</p>
          <ul className="cs-cast" aria-label="무대 위 인물 (누르면 오른쪽에 그 인물이 아는 것)">
            {scene.present.map((id) => {
              const c = set.characters.find((x) => x.id === id)
              if (!c) return null
              const k = knowledgeAt(set, id, order)
              const look = valueAt(c.look, order)
              return (
                <li key={id}>
                  <button type="button" className="cs-actor" aria-pressed={who === id} onClick={() => onWho(id)} data-who={id} data-known={knownCount(k)}>
                    <span className="cs-actor__name">{c.name}</span>
                    <span className="cs-actor__role">{c.role}</span>
                    {look && <span className="cs-actor__look">{look.value}</span>}
                    <span className="cs-actor__meta">
                      아는 것 {knownCount(k)} · 모르는 것 {k.othersOnly.length}
                    </span>
                  </button>
                </li>
              )
            })}
            {scene.present.length === 0 && <li className="muted">없음</li>}
          </ul>
          <p className="cs-offstage muted">
            <span className="cs-label">무대 밖</span> {off.length ? off.map((c) => c.name).join(' · ') : '없음'}
          </p>
          {set.era.value && (
            <p className="cs-era muted">
              <span className="cs-label">시대 · 배경</span> {set.era.value} <Sources set={set} ids={set.era.sources} />
            </p>
          )}
        </section>
        )}
        <KnowledgePanel set={set} who={who} order={order} onEditFact={edit.write.enabled ? (id) => setEditing({ kind: 'fact', id }) : undefined} editing={fact?.id} />
      </div>
    </div>
  )
}
