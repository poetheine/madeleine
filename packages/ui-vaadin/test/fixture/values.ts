import { adapterNative, stopAtRefused, type FieldSchema, type LigandAdapter } from '@madeleine/ligand'
import { createElement as h, Fragment, Suspense, useRef, useState, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
// 토큰이 없으면 달력의 줄 높이가 셈이 안 되어(NaN) Vaadin의 달력이 열리다 멈춘다
import '../../../shell/src/tokens.css'
import '../../../ligand/src/assets/tokens.css'

// 칸 하나와 저장 단추뿐인 폼 (values-check.mjs가 연다). 라이브러리 셋에 같은 스키마와 값을 넣는다. 저장은 실제 폼이 할 일과 같다: 받지 않은 글이 있으면 멈춘다
const ADAPTERS: Record<string, () => Promise<LigandAdapter>> = {
  native: async () => adapterNative,
  // 이름이 아니라 파일 자리로 — 폴더가 없으면 이 줄도 쓰이지 않는다 (docs/plan/plan-primeui-out.md 5-2절)
  primeui: async () => (await Object.values(import.meta.glob<{ adapterPrimeUI: LigandAdapter }>('../../../ui-primeui/src/index.ts'))[0]()).adapterPrimeUI,
  vaadin: async () => (await import('../../src/index.ts')).adapterVaadin,
}
type Seen = { value: unknown; sent: unknown[]; saved: unknown; stops: number }
let root: Root | undefined

async function mount(library: string, first: FieldSchema, value: unknown) {
  const { cells, Provider = Fragment } = await ADAPTERS[library]()
  const seen: Seen = { value, sent: [], saved: '(저장 안 됨)', stops: 0 }
  function Form() {
    const [schema, setSchema] = useState(first)
    const [now, setNow] = useState(value)
    const form = useRef<HTMLDivElement>(null)
    seen.value = now
    Object.assign(window, { __seen: seen, __setSchema: setSchema, __setValue: setNow })
    const Cell = cells[schema.type] as unknown as ComponentType<{ schema: FieldSchema; value: unknown; onChange: (v: unknown) => void }>
    const save = () => (stopAtRefused(form.current!) ? seen.stops++ : (seen.saved = now))
    return h('div', { ref: form, className: 'lig-field' }, h('button', { id: 'save', type: 'button', onClick: save }, '저장'), h(Suspense, null, h(Cell, { schema, value: now, onChange: (v) => (seen.sent.push(v), setNow(v)) })))
  }
  root?.unmount()
  root = createRoot(document.getElementById('root')!)
  root.render(h(Provider, null, h(Form)))
}
Object.assign(window, { __mount: mount })
