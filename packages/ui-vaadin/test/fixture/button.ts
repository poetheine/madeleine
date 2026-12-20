import { createElement as h, Fragment, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Button, ButtonProvider } from '../../../foundry/src/shared/ui/Button.tsx'
import '../../../shell/src/tokens.css'
import '../../../shell/src/base.css'
import { ButtonVaadin } from '../../src/button.tsx'

// 공통 버튼을 실제 화면과 같은 길로 (docs/spec/spec-button.md, 이슈 #172). ?native = 어댑터 없이 브라우저 버튼. 글은 모두 지어낸 "남의 글"
const HOSTILE = '<img src=x onerror="window.__x=1"><b>굵게</b>'
const log: string[] = []
Object.assign(window, { __log: log })
const did = (what: string) => () => void log.push(what)
const Any = Button as unknown as (props: object) => ReactNode

function Form({ name, disabled, stop }: { name: string; disabled?: boolean; stop?: boolean }) {
  return h(
    'form',
    { 'data-form': name, onSubmit: (e: FormEvent) => (e.preventDefault(), did(`${name} 제출`)()) },
    h('input', { name: 'a', defaultValue: '1', 'aria-label': `${name} 칸` }),
    h('input', { name: 'b', defaultValue: '2', 'aria-label': `${name} 둘째 칸` }),
    h(Button, { label: '그냥 버튼', onClick: did(`${name} 그냥`) }),
    h(Button, { label: '저장', submit: true, disabled, 'data-t': name, onClick: (e) => (did(`${name} 누름`)(), stop && e.preventDefault()) }),
  )
}

function Page() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return h(
    Fragment,
    null,
    h('p', null, h(Button, { label: '하나', 'data-t': 'one', 'data-off': false, pressed: busy, id: 'one', onClick: () => (did('하나')(), setBusy(!busy)) })),
    h('p', null, h(Button, { label: '막힘', 'data-t': 'off', disabled: true, onClick: did('막힘') })),
    h('p', null, h(Button, { label: '바뀌는 막힘', 'data-t': 'busy', disabled: busy, onClick: did('바뀌는') })),
    h('p', null, h(Button, { label: '열기', 'data-t': 'open', onClick: () => (did('열기')(), flushSync(() => setOpen(true)), document.querySelector<HTMLElement>('[data-t=sure]')!.focus()) })),
    open && h('p', null, h(Button, { label: '지우기', 'data-t': 'sure', onClick: did('지우기') })),
    h(Form, { name: '열린' }),
    h(Form, { name: '막힌', disabled: true }),
    h(Form, { name: '멈춘', stop: true }),
    h('p', null, h(Button, { label: HOSTILE, 'data-t': 'hostile', title: HOSTILE } as never), h(Button, { label: HOSTILE, iconOnly: true, icon: 'pencil', 'data-t': 'named' })),
    // 타입을 속여 넘긴 것. 브라우저 버튼은 React가 이 이름을 버린다
    h('p', null, h(Any, { label: '속임', innerHTML: HOSTILE, outerHTML: HOSTILE, 'data-t': 'forged' })),
    ...(['sm', 'md', 'lg'] as const).map((size) =>
      h('p', { key: size, 'data-sizes': size }, ...(['plain', 'primary', 'ghost', 'danger'] as const).flatMap((kind) => [false, true].map((disabled) => h(Button, { key: `${kind}${disabled}`, label: '저장', kind, size, disabled, icon: 'pencil' }))), h(Button, { label: '고름', size, pressed: true }), h(Button, { label: '아이콘', size, iconOnly: true, icon: 'pencil' })),
    ),
  )
}
const native = new URLSearchParams(location.search).has('native')
createRoot(document.getElementById('root')!).render(h(ButtonProvider, { value: native ? undefined : ButtonVaadin }, h(Page)))
