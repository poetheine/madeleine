import { RichText } from '@madeleine/foundry/ui/rich-text'
import { Component, type ReactNode } from 'react'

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

export const DocText = ({ text }: { text: string }) => (
  <Fence text={text}>
    <RichText text={text} links />
  </Fence>
)
