import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Link as RouterLink } from 'react-router'
import { attachChoices, attachLink, attachProblem, detachLink, LINK_ROLE_LABEL, settled, type AttachChoice, type AttachedKeyword, type Keyword, type KeywordLink, type Link } from '@/entities/keyword'
import { ApiError } from '@madeleine/foundry/api'
import { ScrollArea } from '@madeleine/foundry/ui'
import { InputModule, type LineShape } from '@/widgets/input-module'

// 링크 옆 칸의 "붙은 키워드" (docs/plan/plan-keyword-link-ui.md 맨 끝 절, #64): 고치기를 누르지 않아도 바로 붙이고 뗀다.
// 붙이기 = 치면 걸러지는 목록에서 고름, 역할은 늘 "저장한 링크". 떼기 = 그 역할로 붙은 것만 — 대표 홈페이지 · 저장소 · 내비게이션은 키워드 화면에서.
// 키: 칸에서 ↓ ↑ = 고르기 · Enter = 붙이기 · Esc = 목록 닫기 (닫혀 있으면 옆 칸의 Esc — 링크 목록으로). 붙인 뒤 초점은 칸에 남는다.
// 결과는 옆 칸 머리의 알림 자리(onSay)에 한 번. 목록은 떠 있지 않고 자리를 차지한다 — 옆 칸이 제 안에서 스크롤하므로 잘리지 않게

const SHAPE: LineShape = { size: 'line' }
const TERM_MAX = 200
const nameOf = (term: string) => `「${term || '(비어 있음)'}」`
const rolesText = (a: AttachedKeyword) => [...(a.saved === null ? [] : [LINK_ROLE_LABEL.saved]), ...a.others.map((r) => LINK_ROLE_LABEL[r])].join(' · ')
const whyText = ({ via, matched, keyword }: AttachChoice) => (via === 'alias' ? `변형 「${matched}」` : keyword.expansion)

type Props = {
  id: string // 옆 칸의 id — 안의 id들의 앞머리
  link: Link // 저장된 그대로 (목업 아님)
  attached: AttachedKeyword[]
  keywords: Keyword[] // 고를 수 있는 키워드 (고친 때 최근 것부터)
  joined: boolean // 키워드 · 잇는 줄을 읽었나
  mocked: boolean
  boardTo: string // 키워드 화면 주소
  onSay: (m: string) => void
  onJoins: (change: (joins: KeywordLink[]) => KeywordLink[]) => void // 붙이거나 뗀 잇는 줄을 바로 보이고, 다시 읽는다
  onStale: () => void // 다른 곳에서 바뀌어 거절됐다 — 다시 읽는다
}

export function LinkKeywords({ id, link, attached, keywords, joined, mocked, boardTo, onSay, onJoins, onStale }: Props) {
  const root = useRef<HTMLElement>(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false) // 그려지기 전의 두 번째 누름도 막는다
  const send = async (failed: string, job: () => Promise<string>) => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    onSay('') // 같은 글이 이어져도 다시 읽히게
    try {
      onSay(await job())
    } catch (e) {
      onSay(`${failed} — ${e instanceof Error ? e.message : String(e)}`)
      if (e instanceof ApiError && [400, 404, 409].includes(e.status)) onStale()
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const attach = (k: Keyword, done: () => void) =>
    send(`${nameOf(k.term)} 붙이지 못함`, async () => {
      const r = await attachLink(k.id, { url: link.url, role: 'saved' })
      onJoins((joins) => [...joins.filter((j) => j.id !== r.keywordLink.id), r.keywordLink])
      done()
      // 서버는 주소로 링크를 찾는다 — 그 사이 다른 곳에서 이 링크의 주소를 고쳤으면 다른 줄에 붙는다
      return r.link.id === link.id ? `${nameOf(k.term)} 붙임` : `${nameOf(k.term)} — 이 링크의 주소가 그 사이 바뀌어 같은 주소의 다른 링크에 붙음`
    })

  // 떼면 누른 단추가 사라진다: 남은 제 칩 → 그 자리에 온 이웃 칩 → 붙이기 칸 → 절 머리로 (그 사이 다른 데로 간 초점은 그대로)
  const leaving = useRef<{ id: number; at: number } | null>(null)
  const detach = (a: AttachedKeyword, at: number) => {
    const klId = a.saved
    if (klId === null || sending.current) return
    leaving.current = { id: a.id, at }
    void send(`${nameOf(a.term)} 떼지 못함`, async () => {
      const { detached } = await detachLink(a.id, klId)
      onJoins((joins) => joins.filter((j) => !detached.includes(j.id)))
      return a.others.length ? `${nameOf(a.term)} 저장한 링크에서 뗌 — ${rolesText({ ...a, saved: null })}로는 그대로 붙어 있음` : `${nameOf(a.term)} 뗌 — 링크와 키워드는 그대로`
    })
  }
  useLayoutEffect(() => {
    const gone = leaving.current
    if (!gone || attached.some((a) => a.id === gone.id && a.saved !== null)) return
    leaving.current = null
    if (document.activeElement !== document.body) return
    const near = attached.find((a) => a.id === gone.id) ?? attached[Math.min(gone.at, attached.length - 1)]
    const chip = near && root.current?.querySelector(`[data-kw="${near.id}"]`)
    const to = chip?.querySelector<HTMLElement>('button') ?? chip?.querySelector<HTMLElement>('a') ?? root.current?.querySelector<HTMLElement>('input') ?? root.current?.querySelector<HTMLElement>('h4')
    to?.focus()
  }, [attached])

  const problem = attachProblem(link)
  return (
    <section ref={root} className="kb-sec" aria-labelledby={`${id}-kw`} aria-busy={busy || undefined}>
      <h4 id={`${id}-kw`} className="kb-sec__h" tabIndex={-1}>
        붙은 키워드 {joined && <span className="kb-sec__n">{attached.length}</span>}
      </h4>
      {attached.length > 0 ? (
        <ul className="kb-chips">
          {attached.map((a, i) => (
            <li key={a.id} className="lk-chip" data-kw={a.id}>
              <RouterLink className="kb-chip" to={`${boardTo}?open=${a.id}`}>
                {a.term}
                {a.others.length > 0 && <span className="lk-chip__role"> {rolesText(a)}</span>}
              </RouterLink>
              {!mocked && a.saved !== null && (
                <button
                  type="button"
                  className="kb-btn kb-btn--quiet"
                  aria-label={`${nameOf(a.term)} 떼기`}
                  onKeyDown={(e) => e.key === 'Enter' && e.repeat && e.preventDefault()} // 누르고 있으면 옮겨 간 이웃까지 떼지 않게
                  onClick={() => detach(a, i)}
                >
                  떼기
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="kb-sec__note">{joined ? '없다' : '읽지 못함'}</p>
      )}
      {!mocked && attached.some((a) => a.others.length > 0) && (
        <p className="kb-sec__note">대표 홈페이지 · GitHub 저장소 · 사이트 내비게이션으로 붙은 것은 키워드 화면에서 뗀다 (낱말을 누르면 간다)</p>
      )}
      {mocked ? (
        <p className="kb-sec__note">목업 표시 중에는 붙이거나 뗄 수 없다</p>
      ) : !joined ? null : problem ? (
        <p className="kb-sec__note">붙일 수 없다 — {problem}</p>
      ) : (
        <Picker id={id} attached={attached} keywords={keywords} busy={busy} boardTo={boardTo} onSay={onSay} onPick={attach} />
      )}
    </section>
  )
}

type PickerProps = Pick<Props, 'id' | 'attached' | 'keywords' | 'boardTo' | 'onSay'> & { busy: boolean; onPick: (k: Keyword, done: () => void) => Promise<void> }

function Picker({ id, attached, keywords, busy, boardTo, onSay, onPick }: PickerProps) {
  const base = useId().replace(/:/g, '')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [text, setText] = useState('')
  const [composing, setComposing] = useState(false)
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)

  const q = settled(text, composing).trim()
  const choices = attachChoices(q, keywords, attached)
  const listed = open && choices.length > 0
  const at = Math.max(0, choices.findIndex((c) => c.keyword.id === picked))

  // 고른 줄이 보이게: 목록이 옆 칸 바닥 아래로 열렸으면 목록부터 (목록의 틀 = 떠 있는 스크롤바의 바깥, #64)
  useLayoutEffect(() => {
    if (!listed) return
    list.current?.closest('.lk-scroll')?.scrollIntoView({ block: 'nearest' })
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [listed, at, choices.length])

  const choose = (c: AttachChoice) => {
    if (busy) return
    if (c.on) return onSay(`${nameOf(c.keyword.term)} 이미 붙어 있다 (${rolesText(c.on)})`)
    const sent = text
    void onPick(c.keyword, () => {
      setText((now) => (now === sent ? '' : now)) // 보내는 동안 다음 낱말을 치기 시작했으면 그대로
      setPicked(null)
    })
  }
  // 한글 조합 중의 키는 InputModule이 부르지 않는다
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!choices.length) return
      e.preventDefault()
      if (!listed) return setOpen(true)
      setPicked(choices[(at + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length].keyword.id)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (e.repeat || !choices.length) return
      if (listed) choose(choices[at])
      else setOpen(true)
    } else if (e.key === 'Escape' && listed) {
      e.preventDefault()
      e.stopPropagation() // 옆 칸의 Esc(링크 목록으로)는 다음 번에
      setOpen(false)
    }
  }
  const onBlur = (e: FocusEvent) => {
    // 다른 창으로 간 것이면 열어 둔다
    if (document.activeElement !== e.target && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }

  return (
    <div className="lk-add" data-takes-esc={listed || undefined} onBlur={onBlur}>
      <label className="kb-sec__note" htmlFor={`${id}-attach`}>
        키워드 붙이기 (저장한 링크로)
      </label>
      <InputModule
        shape={SHAPE}
        id={`${id}-attach`}
        name="attach-keyword"
        placeholder="낱말 · 풀어 쓴 말 · 변형"
        text={text}
        onText={(t) => {
          setText(t)
          setPicked(null)
          setOpen(true)
        }}
        line={{
          ref: input,
          className: 'lk-add__input',
          maxLength: TERM_MAX,
          onKeyDown,
          onComposing: setComposing,
          onClick: () => setOpen(true),
          role: 'combobox',
          'aria-haspopup': 'listbox',
          'aria-autocomplete': 'list',
          'aria-expanded': listed,
          'aria-controls': listed ? `${base}-list` : undefined,
          'aria-activedescendant': listed ? `${base}-${choices[at].keyword.id}` : undefined,
        }}
      />
      {listed && (
        // 눌러도 초점은 칸에 남는다 (손잡이를 눌러도 — 그래서 틀에서 막는다)
        <div className="lk-scroll" onMouseDown={(e) => e.preventDefault()}>
          <ScrollArea>
            <ul ref={list} id={`${base}-list`} className="lk-list" role="listbox" aria-label="붙일 키워드">
              {choices.map((c, i) => (
                <li
                  key={c.keyword.id}
                  id={`${base}-${c.keyword.id}`}
                  role="option"
                  aria-selected={i === at}
                  aria-disabled={c.on ? true : undefined}
                  className="lk-opt"
                  onClick={() => {
                    input.current?.focus()
                    choose(c)
                  }}
                >
                  <span className="lk-opt__term">{c.keyword.term || '(비어 있음)'}</span>
                  <span className="lk-opt__why">{whyText(c)}</span>
                  {c.on && <span className="kb-tag">붙어 있음</span>}
                </li>
              ))}
            </ul>
          </ScrollArea>
        </div>
      )}
      {/* 찾은 수는 읽어 주기만, 없음은 보이기도 */}
      <p className={q && !choices.length ? 'kb-sec__note' : 'sr-only'} aria-live="polite">
        {!q ? (
          ''
        ) : choices.length ? (
          listed && !busy && `${choices.length}개`
        ) : (
          <>
            맞는 키워드가 없다 — <RouterLink to={boardTo}>키워드 화면에서 만든다 ↗</RouterLink>
          </>
        )}
      </p>
    </div>
  )
}
