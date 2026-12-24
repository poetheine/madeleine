import './statistics-off.ts'
import { Checkbox, type CheckboxElement } from '@vaadin/react-components/Checkbox.js'
import type { ReactNode, Ref } from 'react'
import './checkbox.css'

// 글 속 할 일 상자의 입구 (docs/spec/spec-document-checkbox.md 11절, 이슈 #216). 앱은 이 파일을 import()로 늦게 부른다 — 첫 묶음에 들지 않게.
// 위의 import 차례가 뜻이다: 통계를 끄는 줄이 등록보다 먼저 (docs/security/security-ui-vaadin.md VA20 · VA22).
// 글은 React 자식(글 노드)으로 라벨 자리에, 이름은 aria-label로만 간다. Vaadin이 만드는 id에는 차례 번호만 든다
type Props = {
  done: boolean
  name: string
  press?: () => void // 없으면 보이기만 — 눌리지도 초점이 가지도 않는다
  children: ReactNode
  ref?: Ref<CheckboxElement>
}

export function CheckboxVaadin({ done, name, press, children, ref }: Props) {
  if (!press)
    return (
      <>
        <Checkbox className="check-line" checked={done} inert />
        {children}
      </>
    )
  return (
    <Checkbox
      ref={ref}
      className="check-line"
      checked={done}
      accessibleName={name}
      onChange={(e) => {
        ;(e.currentTarget as CheckboxElement).checked = done // Vaadin은 누르면 스스로 바꾼다. 상자는 늘 파일의 상태다 — 받아들여지면 새 done이 온다
        press()
      }}
    >
      <label slot="label">{children}</label>
    </Checkbox>
  )
}
