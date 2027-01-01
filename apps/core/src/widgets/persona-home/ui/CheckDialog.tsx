import { NEW_OUTSIDE, type HomeCard, type HomeCheck, type HomeKeyword } from '@schemas/home-cards'
import type { CardCss, Dress } from '@schemas/card-look'
import type { HomeSection } from '@schemas/page-schema'
import { Button } from '@madeleine/foundry/ui'
import type { Answer } from '../api/home'
import { describeCard } from '../model/decl'
import { isReceived, placeOf, type ScreenName } from './CardFace'
import { LookCompare, useDrawn } from './LookCompare'
import { Modal } from './Modal'

// 확인할 카드 하나: 무엇이 바뀌었는지 보고 답한다. 한 번에 하나씩만 — "모두 받아들이기"는 두지 않는다 (security-home-cards.md HC23).
// 글은 할 수 있는 말만 한다 (HC25): 누가 고쳤는지 모르고, 이 확인이 막는 벽도 아니다
export type CheckItem =
  | { kind: 'card'; id: string; title: string; card: HomeCard }
  | { kind: 'hidden'; id: string; title: string; check?: HomeCheck; look?: Dress['look']; pendingDress?: Dress } // 감춘 것이 화면 밖에서 풀림. check = 선언이나 꾸밈도 함께 바뀜 — 다시 보이기가 그것까지 받아들인다
  | { kind: 'gone'; id: string; title: string } // 화면 밖에서 없어짐

type Props = {
  item: CheckItem | null
  base?: HomeSection // 지금의 기본 카드 (기본이 바뀌었을 때 견준다)
  error: string
  busy: boolean
  screenName: ScreenName
  sizeOf: (id: string) => [w: number, h: number] | null // 홈에 선 카드의 크기 (px)
  lenderOf: (persona: string) => string // 페르소나의 이름
  onAnswer: (a: Answer) => void
  onClose: () => void
}

// 화면 밖에서 놓인, 이 상황 밖의 자료를 읽는 새 카드 — 앞 모습이 없다. 되돌리면 지워진다 (docs/security/security-situations.md SI18 · security-home-live.md HL7)
export const isDrawnNew = (c: HomeCard): boolean => !!c.check?.fresh && !!c.pending

const ASK: Record<string, [Answer, string][]> = {
  waiting: [['accept', '받아들이기'], ['revert', '앞 모습으로']],
  drawn: [['accept', '받아들이기'], ['revert', '카드 지우기']],
  look_off: [['revert', '꾸밈 되돌리기']], // 이 판이 그리지 못하거나 그림 파일이 없는 꾸밈만 기다림 — 보지 못한 것은 받아들이지 않는다
  hidden: [['accept', '다시 보이기'], ['revert', '감춘 채로']],
  gone: [['revert', '되돌려 놓기'], ['seen', '없는 채로']],
  look: [['seen', '봤다']],
}

function headline(item: CheckItem, lenderOf: Props['lenderOf']): string {
  if (item.kind === 'hidden') return '감춘 카드가 화면 밖에서 풀렸다. 답할 때까지 감춰 둔다.'
  if (item.kind === 'gone') return '확인해 둔 카드가 화면 밖에서 없어졌다.'
  const { check, source, pending } = item.card
  if (isDrawnNew(item.card)) return `화면 밖에서 놓인 새 카드다. ${pending!.source.of ? `${lenderOf(pending!.source.of)}의 자료를 읽는다` : check!.changes.includes(NEW_OUTSIDE) ? '이 상황 밖의 자료를 읽는다' : '메모처럼 혼자 보던 칸을 보인다'}. 받아들일 때까지 읽지 않는다.`
  if (check?.lookOnly) return '화면 밖에서 꾸밈이 바뀌었다. 자료는 지금 것이고, 꾸밈은 확인해 둔 모습 그대로다.'
  if (check?.state === 'waiting') return source.kind === 'shortcut' ? '화면 밖에서 바뀌었다. 갈 곳이나 그림이 바뀌어서 앞의 모습을 보이고 있다.' : '화면 밖에서 바뀌었다. 읽는 자료가 넓어져서 앞의 모습을 보이고 있다.'
  if (check?.state === 'new') return '화면 밖에서 놓인 새 카드다. 아직 확인하지 않았다.'
  if (check?.state === 'changed') return '화면 밖에서 바뀌었다. 읽는 자료가 넓어지지 않아 바로 보인다.'
  return check?.goChanged ? '확인한 뒤 링크 화면에서 주소가 다른 사이트나 앱으로 바뀌었다.' : '확인한 뒤 저장소의 기본 카드가 바뀌었다. 내 카드는 그대로다.'
}

export function CheckDialog({ item, base, error, busy, screenName, sizeOf, lenderOf, onAnswer, onClose }: Props) {
  const card = item?.kind === 'card' ? item.card : undefined
  const check = card?.check ?? (item?.kind === 'hidden' ? item.check : undefined)
  const asks = !item ? [] : ASK[item.kind === 'card' ? (isDrawnNew(item.card) ? 'drawn' : check?.lookOnly && (check.lookOff || check.lookGone) ? 'look_off' : check?.state === 'waiting' ? 'waiting' : 'look') : item.kind]
  // 꾸밈이 기다리면 앞 모습과 새 모습을 나란히 그린다. 이 판이 그리지 못하는 꾸밈은 받아들일 수도 없다
  const from = item?.kind === 'card' ? item.card : item?.kind === 'hidden' ? item : undefined
  const next = check?.lookOff || check?.lookGone ? undefined : from?.pendingDress
  const size = (item && sizeOf(item.id)) ?? SIZE
  const drawn = useDrawn(next, size)
  return (
    <Modal
      open={!!item}
      small={!next}
      title={item ? `확인할 카드: ${item.title}` : ''}
      onClose={onClose}
      actions={
        <>
          <Button label="나중에" data-first onClick={onClose} />
          {asks.filter(([a]) => a !== 'accept' || drawn !== 'plain').map(([a, name]) => (
            <Button key={a} label={name} data-answer={a} disabled={busy || (a === 'accept' && drawn !== 'ok')} onClick={() => onAnswer(a)} />
          ))}
        </>
      }
    >
      {item && (
        <div className="home-check">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p>{headline(item, lenderOf)}</p>
          {check?.lookOff && <p data-look-off>{item.kind === 'card' && check.lookOnly ? '이 판은 아직 이 꾸밈을 그리지 못해 받아들일 수 없다. 꾸밈을 되돌리거나 그대로 둘 수 있다.' : '이 판은 아직 이 꾸밈을 그리지 못한다. 받아들여도 꾸밈은 계속 기다린다.'}</p>}
          {check?.lookGone && !check.lookOff && <p data-look-gone>꾸밈에 적힌 그림 파일이 폴더에 없거나 받지 못할 파일이다. JPG · PNG · WebP만, 3MB와 4096px까지 받고 움직이는 그림은 받지 않는다. {item.kind === 'card' && check.lookOnly ? '받아들일 수 없다. 파일을 넣고 홈을 다시 읽거나 꾸밈을 되돌린다.' : '받아들여도 꾸밈은 계속 기다린다.'}</p>}
          {check?.lookLost && <p data-look-lost>확인해 둔 그림의 파일이 바뀌었거나 없어서 앞 그림은 보일 수 없다. 되돌리면 그림 없이 색만 남는다.</p>}
          {item.kind === 'hidden' && check && !check.lookOnly && <p>카드의 글도 함께 바뀌어 읽는 자료가 넓어진다. 다시 보이면 이것까지 받아들인다.</p>}
          {item.kind === 'hidden' && next && <p data-look-too>{check?.lookOnly ? '카드의 꾸밈도 감춘 사이 바뀌었다' : '꾸밈도 바뀌었다'}. 다시 보이면 아래의 새 꾸밈까지 받아들인다.</p>}
          {card && next && !check?.lookOnly && <p data-look-too>꾸밈도 함께 바뀌었다. 받아들이면 아래의 새 꾸밈까지 받아들인다.</p>}
          {next && from && <LookCompare card={card} title={item.title} before={from.look} next={next.look} drawn={drawn} size={size} screenName={screenName} />}
          {check && check.changes.length > 0 && !(card && isDrawnNew(card)) && (
            <ul data-changes>
              {check.changes.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {card?.go && (
            <p>
              {card.pendingGo ? '앞의 갈 곳' : '지금 갈 곳'}: {placeOf(card.go, screenName)}
              {isReceived(card.go) && ' · 받은 링크'}
            </p>
          )}
          {card?.pendingGo && (
            <p data-pending-go>
              새로 갈 곳: {placeOf(card.pendingGo, screenName)}
              {isReceived(card.pendingGo) && ' · 받은 링크'}
            </p>
          )}
          {card?.keyword && (
            <p>
              {card.pending ? '앞의 키워드' : '키워드'}: {keywordText(card.keyword)}
            </p>
          )}
          {card?.pendingKeyword && <p data-pending-keyword>새 키워드: {keywordText(card.pendingKeyword)}</p>}
          {card && isDrawnNew(card) && (
            <ul data-drawn>
              {describeCard(card.pending!).map((d) => (
                <li key={d.what}>
                  {d.what}: {d.text}
                </li>
              ))}
            </ul>
          )}
          {check?.baseChanged && base && card && <Compare mine={card} base={base} />}
          {from?.pendingDress?.css && <CssLines was={card?.css} now={from.pendingDress.css} />}
          {card?.lookProblems && (
            <div data-look-problems>
              <p>꾸밈에서 뺀 값</p>
              <ul>
                {card.lookProblems.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          {check && check.lines.length > 0 && (
            <details>
              <summary>글에서 바뀐 줄</summary>
              <pre>{check.lines.join('\n')}</pre>
            </details>
          )}
          {(check?.state === 'waiting' || check?.state === 'new') && (
            <details>
              <summary>이 확인이 하는 일</summary>
              <p>이 확인은 실수를 알아채는 표시다. 이 PC의 파일을 고칠 수 있는 프로그램은 확인 기록도 고칠 수 있다.</p>
            </details>
          )}
        </div>
      )}
    </Modal>
  )
}

const SIZE: [number, number] = [431, 260] // 홈에 서지 않은 카드 (감춘 것 · 갈무리)

// 손으로 적은 스타일은 그림으로 다 알 수 없다 → 새 것을 한 줄도 빼지 않고 적는다 (docs/security/security-card-style.md CS10)
function CssLines({ was = {}, now }: { was?: CardCss; now: CardCss }) {
  const gone = Object.keys(was).filter((k) => !Object.hasOwn(now, k))
  return (
    <div data-css-lines>
      <p>손으로 적은 스타일 {Object.keys(now).length}줄</p>
      <pre>{[...Object.entries(now).map(([k, v]) => `${was[k] === v ? ' ' : '+'} ${k}: ${v}`), ...gone.map((k) => `- ${k}: ${was[k]}`)].join('\n')}</pre>
    </div>
  )
}

const keywordText = (k: HomeKeyword) => ('term' in k ? k.term : k.why)

function Compare({ mine, base }: { mine: HomeCard; base: HomeSection }) {
  const now = describeCard(base)
  const rows = describeCard(mine).map((m) => ({ ...m, base: now.find((b) => b.what === m.what)?.text ?? '없음' }))
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">칸</th>
          <th scope="col">내 카드</th>
          <th scope="col">지금의 기본</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.what}>
            <th scope="row">{r.what}</th>
            <td>{r.text}</td>
            <td>{r.base}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
