import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { canCapture, type CapturePlan } from '@madeleine/db/capture'
import { webPlaceOf } from '@madeleine/db/home'
import { Button } from '@madeleine/foundry/ui'
import { SituationChecks, useInto } from '@/entities/situation'
import { useLinkOffer } from '../model/useLinkOffer'
import type { Over } from '../model/useNear'
import './link-offer.css'

// 알아본 것 한 덩이: 글 속의 주소 하나를 링크로 저장한다 (이슈 #127 · #145, docs/plan/plan-first-run.md 5절). 누구의 글인지, 어디에 놓였는지 모른다.
// 나타나고 사라질 때 글 칸과 단추 줄이 움직이지 않는다: 자리를 늘 비워 두거나(집중 모드), 남긴 메모 목록의 자리를 빌린다(over — 안내가 없으면 높이 0). 글이 길면 제 안에서 굴린다.
// DOM에서 단추가 앞에 있는 까닭: 칸에서 Tab 한 번에 닿게. 보이는 자리는 CSS가 바꾼다.
// 갈무리 보기에서는 부르는 쪽이 이것을 그리지 않는다
export type LinkOfferProps = {
  text: string
  composing: boolean
  over?: Over
  onEmpty: () => void
  onBack: (text: string) => void
  onSaved?: (first: boolean) => void // first = 이 사람의 첫 링크
  toField: () => void // 초점을 칸으로
  look?: ReactNode // 저장한 뒤 "홈 보기" 같은 것
}

const HEADS = { new: '링크로 저장할 수 있다', restored: '휴지통에 있는 링크다. 되살린다', had: '이미 저장한 링크다' } as const

export function LinkOffer({ toField, look, ...rest }: LinkOfferProps) {
  const box = useRef<HTMLDivElement>(null)
  const into = useInto()
  const { offer, waits, stop, say, lost, done, busy, save, undo } = useLinkOffer({ ...rest, box, into })
  const id = useId()
  const { over } = rest
  // 누른 단추가 사라지는 일 — 초점이 본문으로 떨어지지 않게. 그사이 다른 곳으로 갔으면 따라가지 않는다
  const next = useRef<'undo' | 'save' | 'field' | null>(null)
  useEffect(() => {
    const to = next.current
    if (!to) return
    next.current = null
    const on = document.activeElement
    if (on && on !== document.body && !box.current?.contains(on)) return
    const el = to === 'field' ? null : box.current?.querySelector<HTMLElement>(`[data-offer-${to}]`)
    if (el) el.focus()
    else toField()
  })
  const press = async () => {
    const was = await save()
    if (was === 'saved') next.current = 'undo'
    else if (was === 'changed') next.current = 'save'
  }
  const back = async () => {
    await undo()
    next.current = 'field'
  }
  const plan = offer?.plan
  const can = plan && canCapture(plan)
  const more = plan ? plan.labels.length + plan.fresh.length : 0
  const held = plan?.was?.situationIds ?? [] // 이미 담겨 있는 것은 여기서 빼지 않는다
  const adds = into.ids.filter((s) => !held.includes(s))
  const head = plan ? (plan.how ? `${HEADS[plan.how]} · ${plan.place}` : plan.why) : stop
  const shown = can ? 'offer' : done ? 'done' : over && (head || say) ? 'note' : undefined

  // 빌릴 목록의 높이(--list-h)와, 목록의 속이 물러날 안내의 높이(--offer-h). 안내는 목록보다 6px 넘게 낮으므로(link-offer.css) 물러나도 목록이 커지지 않는다
  const list = over?.list
  useLayoutEffect(() => {
    const el = list?.current
    if (!shown || !el) return
    const own = box.current?.querySelector<HTMLElement>('.link-offer__box')
    const read = () => {
      box.current?.style.setProperty('--list-h', `${el.offsetHeight}px`)
      if (own) el.style.setProperty('--offer-h', `${own.offsetHeight}px`)
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(read)
    watch.observe(el)
    if (own) watch.observe(own)
    return () => watch.disconnect()
  }, [list, shown])

  return (
    <div className="link-offer" ref={box} data-over={over ? true : undefined} data-state={shown}>
      <div className="link-offer__box">
        {can && <Button label={plan.how !== 'had' ? (plan.situationIds.length ? '저장하고 담기' : '링크로 저장') : !plan.situationIds.length ? '레이블만 더하기' : more ? '레이블 더하고 담기' : '상황에 담기'} kind="primary" data-offer-save disabled={busy || waits} describedBy={id} onClick={() => void press()} />}
        {!can && done && (
          <div className="link-offer__acts">
            <Button label="되돌리기" data-offer-undo disabled={busy} onClick={() => void back()} />
            {look}
          </div>
        )}
        <div className="link-offer__text" id={id} {...(plan && { tabIndex: 0, role: 'group', 'aria-label': '저장될 내용' })}>
          <div role="status">
            {say && <p>{say}</p>}
            {head && <p className="link-offer__head">{head}</p>}
            {/* 스위치는 굴려야 보일 수 있다 → 무엇에 담기는지는 늘 보이는 여기에. 껐을 때도 한 줄이라 아래가 움직이지 않는다 */}
            {plan?.how && into.situations.length > 0 && <p>{adds.length ? `${into.namesOf(adds)}에 담긴다` : '상황에 담지 않는다'}</p>}
          </div>
          {lost && <p className="link-offer__note">앞의 글 {lost}</p>}
          {plan?.url && <SituationChecks legend="담을 상황" of={into.situations} has={(s) => held.includes(s) || into.ids.includes(s)} noteOf={(s) => (held.includes(s) ? '이미 담겨 있다' : s === into.here ? '지금 여기' : '')} onFlip={(s) => !held.includes(s.id) && into.flip(s.id)} />}
          {plan?.how && <Inside plan={plan} can={!!can} />}
        </div>
      </div>
    </div>
  )
}

// 저장될 그대로. 글을 줄이지 않는다
function Inside({ plan, can }: { plan: CapturePlan; can: boolean }) {
  const { how, was } = plan
  const labels = [...plan.labels.map((l) => l.name), ...plan.fresh.map((l) => `${l}(새로 만듦)`)]
  const back = how === 'restored' ? was : null
  const name = back ? (plan.name && back.name ? `${back.name} → ${plan.name}` : plan.name || back.name) : how === 'had' ? was!.name : plan.name
  return (
    <>
      {plan.left.map((m) => (
        <p key={m} className="link-offer__warn">
          {m}
        </p>
      ))}
      {plan.risky && can && <p className="link-offer__warn">주소에 비밀일 수 있는 값(token · key 같은 이름)이 있다. 되돌려도 휴지통과 고친 기록에 남는다</p>}
      {can && <p>링크는 메모보다 넓게 읽힌다 (검색 · 에이전트)</p>}
      <p>주소 {plan.url}</p>
      <p>
        {name ? `이름 ${name}` : `이름 없음 · 홈에는 ${webPlaceOf(plan.url!)}`}
        {labels.length > 0 && ` · 레이블 ${labels.join(', ')}`}
      </p>
      {was?.received && <p>받은 링크다. 저장해도 받은 것으로 남는다</p>}
      {back && back.labels.length > 0 && <p>함께 살아나는 레이블 {back.labels.map((l) => `${l.name}${l.trashed ? '(휴지통)' : ''}`).join(', ')}</p>}
      {back?.note && <p className="link-offer__note">함께 살아나는 메모 {back.note}</p>}
      {plan.note && <p className="link-offer__note">메모 {plan.note}</p>}
    </>
  )
}
