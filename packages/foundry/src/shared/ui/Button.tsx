import { Icon, type IconName } from '@madeleine/icons'
import { createContext, useContext, type ComponentType, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react'
import './button.css'

// 버튼 하나 (docs/spec/spec-button.md 이슈 #172, 모양은 docs/design/design-ui-parts.md 1-1절). 크기와 상태의 값은 button.css에만 있다 — 화면 CSS에 버튼 높이를 적지 않는다.
// 무엇으로 그리는지는 화면이 모른다: ButtonProvider가 준 어댑터가 그리고, 없으면 브라우저의 <button>이다. 어댑터를 고르는 자리는 app/ui-libraries.ts 하나
type Data = { [name: `data-${string}`]: string | number | boolean | undefined }
export type ButtonProps = Data & {
  label: string // 이름. children이 없으면 이것이 그대로 보인다
  kind?: 'plain' | 'primary' | 'ghost' | 'danger'
  size?: 'md' | 'sm' | 'lg' // lg = 거듭 누르는 자리 (홈을 고칠 때)
  icon?: IconName
  iconOnly?: boolean // 정사각형. label은 읽히는 이름이 된다
  pressed?: boolean // 켜고 끄는 버튼일 때만
  disabled?: boolean // 초점은 받고 누르면 일하지 않는다
  submit?: boolean // 폼을 제출한다 (칸에서 Enter를 쳐도)
  describedBy?: string // 막힌 까닭을 적은 글의 id
  id?: string
  title?: string // 마우스를 올리면 뜨는 이름표 (아이콘 단추 — 고정 낱말만, docs/security/security-vaadin-grid.md VG6 · VG11)
  children?: ReactNode // 보이는 것이 이름과 다를 때
  onClick?: (e: MouseEvent<HTMLElement>) => void
  ref?: Ref<HTMLElement>
}

// 어댑터가 받는 것. 모양은 className과 data-*를 button.css가 읽어 정하므로, 어댑터는 요소와 누르기만 맡는다.
// disabled: 초점은 남기고 aria-disabled="true"를 보이며 onClick도 제출도 없게 · submit: onClick이 막지 않았으면 form.requestSubmit()
export type ButtonDraw = Data & {
  className: string
  id?: string
  title?: string
  submit: boolean
  disabled?: boolean
  onClick?: (e: MouseEvent<HTMLElement>) => void
  onKeyDownCapture: (e: KeyboardEvent) => void
  ref?: Ref<HTMLElement>
  children: ReactNode
  'aria-label'?: string
  'aria-pressed'?: boolean
  'aria-describedby'?: string
}
export type ButtonAdapter = ComponentType<ButtonDraw>

const Adapter = createContext<ButtonAdapter | undefined>(undefined)
export const ButtonProvider = Adapter.Provider

// 누르고 있는 글쇠는 한 번으로 친다 — 첫 누름이 초점을 옮기면 그 버튼까지 눌린다 (docs/security/security-ui-vaadin.md VA25)
function once(e: KeyboardEvent) {
  if (!e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return
  e.preventDefault()
  e.stopPropagation()
}

export function Button({ label, kind = 'plain', size = 'md', icon, iconOnly, pressed, disabled, submit = false, describedBy, id, title, children, onClick, ref, ...data }: ButtonProps) {
  const Draw = useContext(Adapter) ?? BrowserButton
  return (
    <Draw
      {...data}
      ref={ref}
      id={id}
      title={title}
      className="btn"
      data-kind={kind}
      data-size={size}
      data-icon-only={iconOnly || undefined}
      aria-pressed={pressed}
      aria-label={iconOnly || children !== undefined ? label : undefined}
      aria-describedby={describedBy}
      submit={submit}
      disabled={disabled}
      onClick={onClick}
      onKeyDownCapture={once}
    >
      {icon && <Icon name={icon} />}
      {children ?? (!iconOnly && label)}
    </Draw>
  )
}

function BrowserButton({ submit, disabled, onClick, ref, ...rest }: ButtonDraw) {
  // 막힌 제출 버튼의 클릭을 막으면 칸에서 친 Enter도 함께 막힌다 (브라우저가 이 버튼을 누른 것으로 친다)
  return <button {...rest} ref={ref as Ref<HTMLButtonElement>} type={submit ? 'submit' : 'button'} aria-disabled={disabled} onClick={disabled ? (e) => e.preventDefault() : onClick} />
}
