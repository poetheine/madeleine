import type { FieldSchema, LigandNode } from '@madeleine/ligand'
import { useState } from 'react'
import {
  addChanging,
  CHANGING,
  changingKey,
  changingSinces,
  characterForm,
  characterPatch,
  factForm,
  factPatch,
  fileOf,
  KNOWER_PREFIX,
  removeChanging,
  sceneForm,
  scenePatch,
  sourceOptions,
  type Character,
  type CharacterSet,
  type Fact,
  type FormValues,
  type NoteFile,
  type Scene,
} from '../../../entities/character-set'
import { Button } from '@madeleine/foundry/ui'
import { NoteEditor } from './NoteEditor'

// 인물 · 장면 · 사실 고치기 폼 (이슈 #85 걸음 3). 칸은 ligand 폼 칸, 칸마다 출처 = 자료 카드 고르기(갈래 글자 + 이름).
// 바뀌는 칸(생김새 · 목표 · 두려움)은 "장면 N부터" 값을 더하거나 뺀다
type Common = { set: CharacterSet; name: string; files: NoteFile[]; refresh: () => Promise<void>; onClose: () => void }

const text = (key: string, label: string, extra: Partial<FieldSchema> = {}): FieldSchema => ({ key, label, type: 'text', ...extra }) as FieldSchema
const area = (key: string, label: string, rows = 2, extra: Partial<FieldSchema> = {}): FieldSchema => ({ key, label, type: 'textarea', rows, ...extra }) as FieldSchema
const checks = (key: string, label: string, options: { label: string; value: string | number }[]): FieldSchema => ({ key, label, type: 'checkbox-group', options })

export function CharacterEditor({ set, name, files, refresh, onClose, c }: Common & { c: Character }) {
  const sources = sourceOptions(set)
  const src = (key: string, label: string) => checks(`${key}_src`, `${label} 출처`, sources)
  const sourced = (key: string, label: string, multi = false) => [multi ? area(key, label, 2) : text(key, label), src(key, label)]
  const changingFields = (shown: FormValues, field: string, label: string) =>
    changingSinces(shown, field).flatMap((n) => {
      const k = changingKey(field, n)
      const l = n === 1 ? label : `${label} · 장면 ${n}부터`
      return [text(k, l), src(k, l)]
    })
  const nodes = (shown: FormValues): LigandNode[] => [
    { type: 'block', label: '누구', columns: 2, labelWidth: 96, fields: [text('name', '이름'), text('role', '한 줄 소개'), area('aliases', '다른 이름 (줄마다 하나)', 2, { span: 2 })] },
    {
      type: 'block',
      label: '어떤 사람인가',
      columns: 1,
      labelWidth: 168,
      fields: [
        ...sourced('age', '나이'),
        ...changingFields(shown, 'look', '생김새'),
        ...sourced('voice', '말투', true),
        area('mes_example', '말투 예문 (줄마다 하나)', 3),
        src('mes_example', '말투 예문'),
        ...sourced('habit', '버릇'),
      ],
    },
    { type: 'block', label: '무엇을 원하나', columns: 1, labelWidth: 168, fields: [...changingFields(shown, 'goal', '목표'), ...changingFields(shown, 'fear', '두려움')] },
  ]
  return (
    <NoteEditor
      key={c.id}
      name={name}
      title={`${c.name} 인물 시트`}
      file={fileOf(files, 'character', c.id)}
      original={characterForm(c)}
      nodes={nodes}
      toPatch={characterPatch}
      refresh={refresh}
      onClose={onClose}
      extra={(shown, edit) => <ChangingControls set={set} shown={shown} edit={edit} />}
    />
  )
}

// "장면 N부터" 값 더하기 · 빼기 — 칸마다 장면 고르기 + 단추 (키보드로 닿음, 글로 알림)
function ChangingControls({ set, shown, edit }: { set: CharacterSet; shown: FormValues; edit: (p: FormValues) => void }) {
  return (
    <fieldset className="cs-changing">
      <legend>장면부터 바뀌는 값</legend>
      {CHANGING.map(({ field, label }) => {
        const have = changingSinces(shown, field)
        return <ChangingRow key={field} set={set} field={field} label={label} have={have} edit={edit} />
      })}
    </fieldset>
  )
}

function ChangingRow({ set, field, label, have, edit }: { set: CharacterSet; field: string; label: string; have: number[]; edit: (p: FormValues) => void }) {
  const free = set.scenes.map((s) => s.order).filter((o) => !have.includes(o))
  const [pick, setPick] = useState<number | ''>('')
  const chosen: number | '' = pick !== '' && free.includes(pick) ? pick : free.length ? free[0] : ''
  const id = `cs-add-${field}`
  return (
    <div className="cs-changing__row" data-field={field}>
      <span className="cs-changing__label">{label}</span>
      <span className="cs-changing__have">
        {have.length ? have.map((n) => (n === 1 ? '처음' : `장면 ${n}`)).join(' · ') : '값 없음'}
      </span>
      <label htmlFor={id} className="sr-only">
        {label}: 값을 더할 장면
      </label>
      <select id={id} value={chosen} onChange={(e) => setPick(Number(e.target.value))} disabled={!free.length}>
        {free.map((o) => (
          <option key={o} value={o}>
            장면 {o}
          </option>
        ))}
      </select>
      <Button label="부터 값 더하기" size="sm" disabled={chosen === ''} onClick={() => chosen !== '' && edit(addChanging(field, chosen))} />
      {have
        .filter((n) => n > 1)
        .map((n) => (
          <button key={n} type="button" className="btn" data-size="sm" onClick={() => edit(removeChanging(field, n))} aria-label={`${label} 장면 ${n}부터 값 빼기`}>
            장면 {n} 빼기
          </button>
        ))}
    </div>
  )
}

export function SceneEditor({ set, name, files, refresh, onClose, scene }: Common & { scene: Scene }) {
  const places = [{ label: '적히지 않음', value: '' }, ...set.places.map((p) => ({ label: p.name, value: p.id }))]
  const people = set.characters.map((c) => ({ label: c.name, value: c.id }))
  const nodes = (): LigandNode[] => [
    {
      type: 'block',
      columns: 1,
      labelWidth: 96,
      fields: [text('title', '제목'), text('when', '작품 안의 때'), { key: 'place', label: '장소', type: 'select', options: places }, checks('present', '무대 위', people)],
    },
  ]
  return (
    <NoteEditor
      key={scene.id}
      name={name}
      title={`장면 ${scene.order}`}
      file={fileOf(files, 'scene', scene.id)}
      original={sceneForm(scene)}
      nodes={nodes}
      toPatch={scenePatch}
      refresh={refresh}
      onClose={onClose}
    />
  )
}

export function FactEditor({ set, name, files, refresh, onClose, fact }: Common & { fact: Fact }) {
  const scenes = set.scenes.map((s) => ({ label: `장면 ${s.order}부터`, value: s.order }))
  const knowerOptions = [{ label: '모름', value: 0 }, ...scenes]
  const about = [...set.characters.map((c) => ({ label: `인물 · ${c.name}`, value: c.id })), ...set.places.map((p) => ({ label: `장소 · ${p.name}`, value: p.id }))]
  const nodes = (shown: FormValues): LigandNode[] => {
    const priv = shown.scope === 'private'
    return [
      {
        type: 'block',
        columns: 1,
        labelWidth: 120,
        fields: [
          area('text', '사실 (노트 본문 첫 문단)', 2),
          {
            key: 'scope',
            label: '누가 아나',
            type: 'radio-group',
            options: [
              { label: '모두 앎', value: 'common' },
              { label: '몇몇만 앎', value: 'private' },
            ],
          },
          { key: 'since', label: '모두 아는 때', type: 'select', options: scenes, disabled: priv },
          ...set.characters.map((c): FieldSchema => ({ key: `${KNOWER_PREFIX}${c.id}`, label: `${c.name}이(가) 아는 때`, type: 'select', options: knowerOptions, disabled: !priv })),
          checks('src', '출처', sourceOptions(set)),
          checks('about', '가리키는 것', about),
        ],
      },
    ]
  }
  return (
    <NoteEditor
      key={fact.id}
      name={name}
      title="사실"
      file={fileOf(files, 'fact', fact.id)}
      original={factForm(fact, set)}
      nodes={nodes}
      toPatch={(o, e) => factPatch(o, e, set)}
      refresh={refresh}
      onClose={onClose}
    />
  )
}
