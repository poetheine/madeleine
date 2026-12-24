import { RichText, type RichChecks } from '@madeleine/foundry/ui/rich-text'
import { Component, type ReactNode } from 'react'
import { CheckboxLoader, LateCheckbox, type LoadCheckbox } from './LateCheckbox'

// 문서의 글 그리기. 그리다 난 오류는 여기서 멈춘다 — 옆의 카드와 글 칸은 그대로다 (docs/security/security-documents.md DC13).
// 글이 바뀌면 다시 그려 본다
type Seen = { text: string; bad: boolean }
class Fence extends Component<{ text: string; children: ReactNode }, Seen> {
  state: Seen = { text: this.props.text, bad: false }
  static getDerivedStateFromProps({ text }: { text: string }, state: Seen): Seen | null {
    return text === state.text ? null : { text, bad: false }
  }
  static getDerivedStateFromError(): Partial<Seen> {
    return { bad: true }
  }
  render() {
    return !this.state.bad ? (
      this.props.children
    ) : (
      <p role="status" className="muted" data-doc-broken>
        이 글을 그리지 못했다. 파일은 그대로다
      </p>
    )
  }
}

// checks = 할 일 상자를 줄마다 어떻게 보이나. 없으면 모두 보이기만 한다 (docs/spec/spec-document-checkbox.md 3절)
// checkbox = 상자 부품을 늦게 받는 함수 (고르는 자리는 app/ui-libraries.ts). 없으면 브라우저 상자
export type DocChecks = RichChecks
export const DocText = ({ text, checks = true, checkbox }: { text: string; checks?: true | DocChecks; checkbox?: LoadCheckbox }) => (
  <Fence text={text}>
    <CheckboxLoader value={checkbox}>
      <RichText text={text} links checks={checks} checkbox={LateCheckbox} />
    </CheckboxLoader>
  </Fence>
)
