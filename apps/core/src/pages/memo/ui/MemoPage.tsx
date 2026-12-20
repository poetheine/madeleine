import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { markSeen, seenOther } from '@/entities/memo'
import { useMock } from '@madeleine/foundry/lib'
import { usePersona, usePersonas, type PersonaDef } from '@madeleine/foundry/persona'
import { Button, ButtonProvider, CaptureHidden, type ButtonAdapter } from '@madeleine/foundry/ui'
import { MemoPad } from '@/widgets/memo-pad'
import './memo-page.css'

// 메모 `/<앱>/<Lens>/memo` (docs/spec/spec-memo-page.md, 이슈 #27). 셸 안의 공통 화면이고, 같은 주소에 `?only=memo`가 붙으면 셸 없이 선다(alone — 분할 화면 · 작은 창).
// 누구의 메모인가 = 주소의 페르소나. 목록에는 이 페르소나의 것과 공통 메모(헤더의 서랍에서 남긴 것)가 함께 서고, 여기서 새로 남기는 것은 이 페르소나의 것이다.
// 주소의 값은 셸이 있고 없고만 정한다 — 무엇이 보이나, 무엇을 할 수 있나를 주소로 받지 않는다.
// 글 · 목록 · 저장은 입력부(widgets/memo-pad)의 일이다

const focusMemo = () => document.getElementById('memo-text')?.focus()

// 이 탭의 페르소나가 바뀐 뒤 처음 열 때 한 줄 (정할 것 20-(나)). 글이 사라진 것이 아니라 칸이 바뀐 것이라는 말이 핵심
function SwitchedNote({ persona }: { persona: PersonaDef }) {
  const list = usePersonas()
  const [before, setBefore] = useState(() => seenOther(persona.id))
  useEffect(() => markSeen(persona.id), [persona.id])
  if (!before) return null
  const from = list.find((p) => p.id === before)?.label ?? before
  return (
    <div role="status" className="memo-page__note" data-memo-switched>
      <span>
        이 탭의 페르소나가 바뀌었다: {from} → {persona.label}. 아래는 {persona.label}의 메모다 ({from}의 메모는 그대로 있다).
      </span>
      <Button
        label="알았다"
        size="sm"
        onClick={() => {
          setBefore(null)
          focusMemo()
        }}
      />
    </div>
  )
}

// 셸이 없으면 셸이 하던 일 둘을 여기서: 갈무리 보기 · 셸 안의 같은 화면으로
function AloneEnd() {
  const { on, available, toggle } = useMock()
  const { pathname } = useLocation()
  return (
    <span className="memo-page__end">
      {available && <Button label="가리기" size="sm" kind="ghost" pressed={on} onClick={toggle} />}
      <Link to={pathname}>틀과 함께 열기</Link>
    </span>
  )
}

function Memo({ persona }: { persona: PersonaDef }) {
  // 탭이 여럿일 때 어느 탭이 누구의 메모인지. 떠나면 앞 제목으로
  useEffect(() => {
    const before = document.title
    document.title = `메모 · ${persona.label}`
    return () => {
      document.title = before
    }
  }, [persona.label])

  return (
    <>
      <SwitchedNote persona={persona} />
      <MemoPad persona={persona.id} id="memo-text" labelledBy="memo-title" placeholder={`${persona.label}의 메모`} withCommon={persona.label} greet rows={4} lowRows={1} undos="each" />
    </>
  )
}

// 페르소나가 바뀌면 통째로 다시 그린다 (key): 치던 글은 앞 페르소나에 남고, 칸 · 한글 조합 · 알림이 새 페르소나로 섞이지 않는다.
// 갈무리 보기: 칸을 그리지 않는다 — 글 · 목록 · 개수를 읽지도 쓰지도 않게 (plan-capture-safe 정한 것 8). 끄면 저장된 글로 다시 연다. 셸 안에서는 덮개가 먼저 선다
// button = 버튼을 그리는 것. 고르는 자리는 app/ui-libraries.ts (docs/spec/spec-button.md)
export function MemoPage({ button, alone }: { button?: ButtonAdapter; alone?: boolean }) {
  const persona = usePersona()
  const { on } = useMock()
  const Box = alone ? 'main' : 'div'
  const Title = alone ? 'h1' : 'h2'
  return (
    <ButtonProvider value={button}>
      <Box className="memo-page" data-fill data-alone={alone || undefined}>
        <div className="memo-page__head">
          <Title id="memo-title">메모</Title>
          <span id="memo-persona">
            <span aria-hidden>[{persona.badge}] </span>
            {persona.label}
          </span>
          {alone && <AloneEnd />}
        </div>
        {on ? <CaptureHidden what="메모" /> : <Memo key={persona.id} persona={persona} />}
      </Box>
    </ButtonProvider>
  )
}
