import { adapterNative, FIELD_TYPES, LigandAdapterProvider, LigandLayout, type FieldType, type FormData, type LigandAdapter, type LigandMode, type LigandNode } from '@madeleine/ligand'
import { useEffect, useState } from 'react'

// 부품 보기 (/dev/ligand, 개발 서버에서만 · spec-gliam-forms 8절):
// ligand 칸 8종을 한 화면에 · native ⇄ primeui 바꾸기 · 값이 어떻게 오가는지 보기.
// primeui로 아직 안 만든 칸은 native가 그린다 (어느 쪽인지 칸 이름 옆에 표시)
const OPTIONS = [
  { label: '하나', value: 1 },
  { label: '둘', value: 'two' },
  { label: '셋', value: 3 },
]

type AdapterName = 'native' | 'primeui'

// 그 어댑터가 스스로 만든 칸 (나머지는 native 칸을 그대로 쓴다)
const builtOf = (adapter: LigandAdapter) => FIELD_TYPES.filter((t) => adapter.cells[t] !== adapterNative.cells[t])

function nodes(adapter: AdapterName, built: FieldType[]): LigandNode[] {
  const f = (type: FieldType) => (adapter === 'native' ? ' · native' : built.includes(type) ? ` · ${adapter}` : ' · native (아직)')
  return [
    {
      type: 'card',
      title: `칸 8종 — ${adapter}`,
      children: [
        {
          type: 'block',
          columns: 2,
          fields: [
            { key: 'text', label: `text${f('text')}`, type: 'text', placeholder: '글자' },
            { key: 'number', label: `number${f('number')}`, type: 'number', min: 0, max: 100 },
            { key: 'select', label: `select${f('select')}`, type: 'select', options: OPTIONS, placeholder: '고르기' },
            { key: 'checkbox', label: `checkbox${f('checkbox')}`, type: 'checkbox' },
            { key: 'radio', label: `radio-group${f('radio-group')}`, type: 'radio-group', options: OPTIONS },
            { key: 'checks', label: `checkbox-group${f('checkbox-group')}`, type: 'checkbox-group', options: OPTIONS },
            { key: 'date', label: `date${f('date')}`, type: 'date' },
            { key: 'textarea', label: `textarea${f('textarea')}`, type: 'textarea', rows: 3, placeholder: '여러 줄', span: 2 },
          ],
        },
      ],
    },
  ]
}

const START: FormData = { text: '', number: 7, select: 'two', checkbox: true, radio: 1, checks: [3], date: '2026-11-13', textarea: '' }

// loadPrime: PrimeUI 어댑터를 받는 길 (앱이 준다). 이 저장소에 없으면 null
export function DevLigandPage({ loadPrime }: { loadPrime: (() => Promise<LigandAdapter>) | null }) {
  const [adapter, setAdapter] = useState<AdapterName>(loadPrime ? 'primeui' : 'native')
  const [prime, setPrime] = useState<LigandAdapter | null>(null)
  useEffect(() => void loadPrime?.().then(setPrime), [loadPrime])
  const chosen = adapter === 'native' ? adapterNative : prime
  const built = prime ? builtOf(prime) : []
  const [mode, setMode] = useState<LigandMode>('edit')
  const [value, setValue] = useState<FormData>(START)
  return (
    <div className="page">
      <header className="page__head">
        <h2>
          ligand 부품 보기<span className="page__sub">개발 서버에서만</span>
        </h2>
        <div className="page__actions">
          {(['native', 'primeui'] as const).map((name) => (
            <button key={name} type="button" disabled={name === 'primeui' && !loadPrime} className={adapter === name ? 'selected' : undefined} onClick={() => setAdapter(name)}>
              {name}
              {name === 'primeui' && !loadPrime && ' — 이 저장소에 없음'}
            </button>
          ))}
          <button type="button" onClick={() => setMode(mode === 'edit' ? 'view' : 'edit')}>
            {mode === 'edit' ? '보기 모드로' : '고침 모드로'}
          </button>
          <button type="button" onClick={() => setValue(START)}>
            처음 값
          </button>
        </div>
      </header>
      {prime && (
        <p className="muted">
          primeui로 만든 칸: {built.join(' · ')} ({built.length}/8)
          {built.length < 8 && ' — 나머지는 native가 채운다 (계약: 모든 칸 종류가 늘 채워짐)'}
        </p>
      )}
      {/* 어댑터를 바꾸면 칸 컴포넌트가 바뀌므로 key로 다시 그린다. 값(value)은 그대로 이어진다 */}
      {chosen && (
        <LigandAdapterProvider key={adapter} adapter={chosen}>
          <LigandLayout nodes={nodes(adapter, built)} value={value} mode={mode} onChange={setValue} />
        </LigandAdapterProvider>
      )}
      <section>
        <h3 className="section-title">formData (값이 위에서 아래로, 바뀐 것은 새 객체로 위로)</h3>
        <pre className="dev-json">{JSON.stringify(value, null, 2)}</pre>
      </section>
    </div>
  )
}
