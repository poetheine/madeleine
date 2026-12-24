import { BrowserCheck, type RichCheckProps } from '@madeleine/foundry/ui/rich-text'
import { Component, createContext, createRef, useContext, useEffect, useSyncExternalStore } from 'react'

// 할 일 상자를 그리는 것 (docs/spec/spec-document-checkbox.md 11절): Vaadin의 것을 늦게 받는다. 상자가 하나라도 그려질 때만 부르고, 오는 동안과 못 받았을 때는 브라우저 상자가 선다
type Part = typeof import('@madeleine/ui-vaadin/checkbox')
export type LoadCheckbox = () => Promise<Part>
export const CheckboxLoader = createContext<LoadCheckbox | undefined>(undefined)

let part: Part | null = null
let asked = false // 못 받으면 새로 고칠 때까지 다시 부르지 않는다 (app/ui-libraries.ts의 lost와 같은 까닭)
const heard = new Set<() => void>()
const hear = (f: () => void) => (heard.add(f), () => void heard.delete(f))

export function LateCheckbox(props: RichCheckProps) {
  const load = useContext(CheckboxLoader)
  const got = useSyncExternalStore(hear, () => part)
  useEffect(() => {
    if (!load || asked) return
    asked = true
    load().then(
      (p) => {
        part = p
        for (const f of [...heard]) f()
      },
      () => undefined,
    )
  }, [load])
  return <Swap {...props} part={load ? got : null} />
}

// 바뀌는 순간 초점이 상자에 있었으면 새 상자로 옮긴다. 초점 테두리도 있던 대로
class Swap extends Component<RichCheckProps & { part: Part | null }> {
  old = createRef<HTMLInputElement>()
  now = createRef<HTMLElement>()
  getSnapshotBeforeUpdate(): FocusOptions | null {
    const el = this.props.part && this.old.current
    return el && el === document.activeElement ? { focusVisible: el.matches(':focus-visible'), preventScroll: true } : null
  }
  componentDidUpdate(_was: unknown, _state: unknown, focus: FocusOptions | null) {
    if (focus) this.now.current?.focus(focus)
  }
  render() {
    const { part: got, ...box } = this.props
    return got ? <got.CheckboxVaadin {...box} ref={this.now as never} /> : <BrowserCheck {...box} ref={this.old} />
  }
}
