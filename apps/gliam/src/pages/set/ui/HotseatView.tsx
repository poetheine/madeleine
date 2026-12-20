import { useState, type FormEvent } from 'react'
import {
  feedOf,
  interviewsOf,
  QUESTION_KIND_LABEL,
  learnedAt,
  nameOf,
  placeOf,
  postInterview,
  questionList,
  type CharacterSet,
  type Interview,
  type Scene,
} from '../../../entities/character-set'
import { ApiError } from '@madeleine/foundry/api'
import { Sources } from './Sources'
import { Timeline } from './Timeline'

// 핫시팅 기록 (넷째 보기, 이슈 #85 걸음 2 — 시안 apps/dev/plan/character-set/ui/HotseatView.tsx를 다시 씀): 인물 · 장면을 고르면 그 인물이 그 시점에 아는 것만 옆에.
// 질문 = 세트 노트의 questions(없으면 기본 질문) + 작가가 여기서 더한 것. 대답은 작가가 인물이 되어 쓴다 → 저장하면 세트 볼트에 인터뷰 노트 하나가 새로 생긴다.
// "인물이 대답하게"는 꺼져 있다 (모델 기능은 보류 중). 친 대답은 저장 전까지 이 화면에만 (localStorage에 두지 않음)
type Save = { state: 'idle' } | { state: 'saving' } | { state: 'saved'; note: string } | { state: 'error'; message: string }

export function HotseatView({
  set,
  name,
  write,
  scene,
  who,
  onScene,
  onWho,
  onSaved,
}: {
  set: CharacterSet
  name: string
  write: { enabled: boolean; reason: string }
  scene: Scene
  who: string
  onScene: (order: number) => void
  onWho: (id: string) => void
  onSaved: (iv: Interview) => void
}) {
  const order = scene.order
  const c = set.characters.find((x) => x.id === who) ?? set.characters[0]
  const key = `${c.id}@${order}`
  const [answers, setAnswers] = useState<Record<string, Record<string, string>>>({})
  const [added, setAdded] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [save, setSave] = useState<Save>({ state: 'idle' })

  const { questions, fromSet } = questionList(set, added)
  const mine = answers[key] ?? {}
  const entries = questions.map((q) => ({ question: q.text, answer: (mine[q.id] ?? '').trim() })).filter((e) => e.answer)
  const feed = feedOf(set, c.id, order)
  const past = interviewsOf(set, c.id)
  const place = placeOf(set, scene.place)
  const onStage = scene.present.includes(c.id)

  const setAnswer = (qid: string, text: string) => setAnswers((all) => ({ ...all, [key]: { ...(all[key] ?? {}), [qid]: text } }))
  const addQuestion = (e: FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    setAdded((xs) => [...xs, text])
    setDraft('')
  }
  const submit = async () => {
    if (!entries.length || !write.enabled || save.state === 'saving') return
    setSave({ state: 'saving' })
    try {
      const created = await postInterview(name, { character: c.id, scene: order, entries })
      setAnswers((all) => ({ ...all, [key]: {} }))
      setSave({ state: 'saved', note: created.note })
      onSaved(created.interview)
    } catch (err) {
      setSave({ state: 'error', message: err instanceof ApiError ? err.message : String(err) })
    }
  }

  return (
    <div className="cs-hot-layout">
      <Timeline scenes={set.scenes} order={order} onPick={onScene} placeName={(id) => placeOf(set, id)?.name ?? id} />
      <div className="cs-picker" role="group" aria-label="물을 인물 고르기">
        {set.characters.map((x) => (
          <button key={x.id} type="button" className="cs-pick" aria-pressed={x.id === c.id} onClick={() => onWho(x.id)}>
            {x.name}
            {!scene.present.includes(x.id) && <span className="muted"> · 무대 밖</span>}
          </button>
        ))}
      </div>
      <div className="cs-hot-cols">
        <section className="cs-hot" aria-label={`${c.name} 인터뷰 기록`}>
          <header className="cs-hot__head">
            <h3>
              {c.name}에게 묻기{' '}
              <span className="muted">
                · 장면 {order} “{scene.title}” 시점{place ? `, ${place.name}` : ''}
                {!onStage && ' (이 장면에서는 무대 밖)'}
              </span>
            </h3>
            <p className="muted">
              대답은 작가가 인물이 되어 쓴다. 저장하면 원고가 아니라 세트 볼트의 인터뷰 노트(<code>인터뷰/{c.name}/…</code>)가 새로 생긴다 · 쓴 대답{' '}
              <strong data-written={entries.length}>{entries.length}</strong> / {questions.length}
            </p>
            {!fromSet && <p className="muted cs-hot__base">세트 노트에 질문(questions 칸)이 없어 기본 질문 다섯을 보인다.</p>}
          </header>
          <ol className="cs-qs">
            {questions.map((q) => (
              <li key={q.id} className="cs-q">
                <label htmlFor={`a-${q.id}`} className="cs-q__text">
                  {q.kind && <span className="cs-q__kind">{QUESTION_KIND_LABEL[q.kind]}</span>}
                  {q.id.startsWith('q-add-') && <span className="cs-q__kind">더한 질문</span>}
                  {q.asker ? `${nameOf(set, q.asker)}이(가) 묻는다 — ` : ''}
                  {q.text}
                </label>
                <textarea
                  id={`a-${q.id}`}
                  className="cs-q__answer"
                  rows={2}
                  placeholder={`${c.name}로서 대답 쓰기`}
                  value={mine[q.id] ?? ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                />
              </li>
            ))}
          </ol>
          <form className="cs-hot__add" onSubmit={addQuestion}>
            <label htmlFor="cs-add-q" className="cs-label">
              질문 더하기
            </label>
            <input id="cs-add-q" type="text" value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} placeholder="물을 것 한 줄" />
            <button type="submit" disabled={!draft.trim()}>
              더하기
            </button>
          </form>
          <div className="cs-hot__save">
            <button type="button" className="cs-btn cs-btn--primary" disabled={!write.enabled || !entries.length || save.state === 'saving'} onClick={submit} aria-describedby="cs-save-why">
              {save.state === 'saving' ? '저장하는 중…' : `인터뷰 노트로 저장 (대답 ${entries.length})`}
            </button>
            <span id="cs-save-why" className="cs-hot__status" role="status" aria-live="polite" data-save={save.state}>
              {!write.enabled
                ? `저장 꺼짐 — ${write.reason}`
                : save.state === 'saved'
                  ? `저장함 — ${save.note} (새 노트, 기존 노트는 고치지 않음)`
                  : save.state === 'error'
                    ? `저장 못 함 — ${save.message}`
                    : entries.length
                      ? `${c.name} · 장면 ${order} 시점으로 저장한다`
                      : '대답을 하나 이상 쓰면 저장할 수 있다'}
            </span>
          </div>
          <div className="cs-hot__later">
            <button type="button" className="cs-btn" disabled aria-describedby="cs-later-why">
              인물이 대답하게
            </button>
            <span id="cs-later-why" className="muted">
              모델 기능은 보류 중
            </span>
          </div>
        </section>
        <aside className="cs-feed" aria-label={`${c.name}이(가) 장면 ${order} 시점에 아는 것과 모르는 것`} data-known={feed.known} data-hidden={feed.hidden}>
          <h4>
            인물에게 줄 사실 <span className="cs-count">{feed.known}</span>
          </h4>
          <p className="muted cs-feed__note">
            이 시점까지 {c.name}이(가) 아는 것만 (모두 {feed.common} · 혼자 · 몇몇 {feed.own}){feed.goal && ` · 원하는 것: ${feed.goal}`}
          </p>
          <ul className="cs-facts">
            {[...feed.knowledge.own, ...feed.knowledge.common].map((f) => (
              <li key={f.id} className="cs-fact">
                {learnedAt(f, c.id, order) && <span className="cs-fact__new">이번에 앎</span>}
                <span className="cs-fact__text">{f.text}</span>
                <Sources set={set} ids={f.sources} />
              </li>
            ))}
            {feed.known === 0 && <li className="muted">없음</li>}
          </ul>
          <h4>
            주지 않는 사실 <span className="cs-count">{feed.hidden}</span>
          </h4>
          <p className="muted cs-feed__note">다른 인물만 아는 것 (이 시점까지)</p>
          <ul className="cs-facts cs-facts--hidden">
            {feed.knowledge.othersOnly.map((f) => (
              <li key={f.id} className="cs-fact">
                <span className="cs-fact__text">{f.text}</span>
              </li>
            ))}
            {feed.hidden === 0 && <li className="muted">없음</li>}
          </ul>
          <p className="muted cs-feed__note">
            장면 {order} 뒤의 일 — 장면 {feed.later}개 · 원고 본문 · 원고 경로 <strong>0</strong> (세트는 원고를 모른다)
          </p>
        </aside>
      </div>
      <section className="cs-past" aria-label={`${c.name}의 지난 인터뷰`} data-past={past.length}>
        <h4>
          지난 인터뷰 <span className="cs-count">{past.length}</span>
        </h4>
        {past.length === 0 && <p className="muted">아직 없음 — 저장하면 여기와 Obsidian(세트 볼트의 인터뷰 폴더)에 보인다</p>}
        <ul className="cs-past__list">
          {past.map((iv) => (
            <li key={iv.note}>
              <details className="cs-past__item">
                <summary>
                  {iv.date || '날짜 없음'} · 장면 {iv.at} 시점 · 대답 {iv.entries.length} · <code>{iv.note}</code>
                </summary>
                {iv.mentions?.length ? (
                  <ul className="cs-past__mentions" aria-label="대답에 나온 가리킴">
                    {iv.mentions.map((m) => (
                      <li key={m.text} className="cs-past__mention" data-kind={m.kind ?? 'none'} title={m.kind ? undefined : '세트 안 인물 · 장소 · 자료로 풀리지 않음'}>
                        {m.text}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <dl className="cs-past__qa">
                  {iv.entries.map((e, i) => (
                    <div key={i}>
                      <dt>{e.question}</dt>
                      <dd>{e.answer}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
