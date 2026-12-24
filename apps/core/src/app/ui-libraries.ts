import { adapterNative, FIELD_TYPES, type CellMap, type FieldType, type LigandAdapter } from '@madeleine/ligand'
import type { ButtonAdapter } from '@madeleine/foundry/ui'
import { ButtonVaadin } from '@madeleine/ui-vaadin/button'
import { createElement, lazy, type ComponentType } from 'react'
import { UI_BASE } from './ui-base'

// UI 라이브러리를 고르는 자리 — 앱에서 라이브러리를 부르는 유일한 파일 (docs/plan/plan-ui-library-side-by-side.md 4-4절 · 5-1절, 이슈 #141).
// 실제 화면의 폼이 쓰는 것은 ui-base.ts의 한 낱말이 고른다(지금 Vaadin). 나머지는 개발 서버의 시험 화면과 시안만 쓴다.
// 늦게만 부른다 — 첫 묶음에 들어가지 않게 (빌드할 때 scripts/site-vaadin.mjs가 센다). 바로 부르는 것은 아래의 버튼 하나다 (docs/security/security-ui-vaadin.md VA19)
export const BUTTON: ButtonAdapter = ButtonVaadin // 공통 버튼을 그리는 것 (docs/spec/spec-button.md, 이슈 #172). 홈 · 메모 · 받은 것 화면이 받는다 — 나머지 화면은 아직 브라우저 버튼이다
// 늦게 부르는 화면 부품 (docs/security/security-vaadin-grid.md VG1 · 7절, 이슈 #200 · #201 · #216) — 첫 묶음에 들지 않게 import()로만. 화면은 받은 함수를 쓴다
export const GRID = () => import('@madeleine/ui-vaadin/grid') // 받은 것 목록
export const TABS = () => import('@madeleine/ui-vaadin/tabs') // 키워드 화면의 머리
export const CHECKBOX = () => import('@madeleine/ui-vaadin/checkbox') // 문서의 할 일 상자
const DEV_ONLY = (): Promise<never> => Promise.reject(new Error('개발 서버에서만'))

// PrimeUI는 이름이 아니라 파일 자리로 찾는다 (docs/plan/plan-primeui-out.md 5-2절): 폴더가 없으면 빈 목록이라 타입 검사도 빌드도 걸리지 않고, 아래 primeui가 null이 된다.
// 앞의 조건이 빌드에서 거짓으로 굳어야 파일이 생기지 않는다 — 부르지 않아도 import()가 있으면 생긴다. 다른 파일에서 온 UI_BASE는 굳지 않아
// 같은 값을 vite.config.ts의 define으로 받는다 (import.meta.env.UI_BASE)
type PrimeModule = { adapterPrimeUI: LigandAdapter; readyPrimeUI: (types: FieldType[]) => Promise<LigandAdapter> }
const [primeIndex] = import.meta.env.DEV || import.meta.env.UI_BASE === 'primeui' ? Object.values(import.meta.glob<PrimeModule>('../../../../packages/ui-primeui/src/index.ts')) : []
const [primeTrial] = import.meta.env.DEV ? Object.values(import.meta.glob<unknown>('../../../../packages/ui-primeui/src/trial/index.ts')) : []

// 실제 화면의 폼이 받는 길. ready = 쓸 칸까지 다 받은 뒤에 준다 (VA16, shared/ui/cells.tsx).
// late = 그릴 때 칸마다 받는 어댑터. 못 받으면 그 화면이 멈추므로 실제 화면의 폼에는 쓰지 않는다 — 앱의 바깥 기본이고, 시안의 폼이 쓴다
function formsOf(name: string, load: (types: FieldType[]) => Promise<LigandAdapter>) {
  let lost: Promise<never> | null = null // 한 번 못 받으면 새로 고칠 때까지 다시 받지 않는다 — Vite가 못 받은 CSS를 받은 것으로 쳐서 모양 없는 칸이 뜬다
  const ready = (types: FieldType[]): Promise<LigandAdapter> => lost ?? load(types).catch((e) => (lost = Promise.reject(e)))
  const lateCell = <T extends FieldType>(type: T) =>
    lazy(async () => {
      const { cells, Provider } = await ready([type])
      const Cell = cells[type] as ComponentType
      return { default: Provider ? (props: object) => createElement(Provider, null, createElement(Cell, props)) : Cell }
    }) as unknown as CellMap[T]
  return { ready, late: { name, cells: Object.fromEntries(FIELD_TYPES.map((t) => [t, lateCell(t)])) as unknown as LigandAdapter['cells'] } satisfies LigandAdapter }
}

const vaadin = {
  adapter: (): Promise<LigandAdapter> => import('@madeleine/ui-vaadin').then((m) => m.adapterVaadin),
}
const primeui = primeIndex
  ? {
      adapter: (): Promise<LigandAdapter> => primeIndex().then((m) => m.adapterPrimeUI),
      trialParts: <T>() => (primeTrial ? (primeTrial() as Promise<T>) : DEV_ONLY()), // 무엇이 들었는지는 부르는 화면이 적는다 (위 primeTrial이 부르는 파일)
    }
  : null

export const UI_LIBRARIES = {
  native: { adapter: async (): Promise<LigandAdapter> => adapterNative },
  primeui,
  vaadin,
}
export type UiLibraryId = keyof typeof UI_LIBRARIES

const loadBase = UI_BASE === 'primeui' ? (types: FieldType[]) => (primeIndex ? primeIndex().then((m) => m.readyPrimeUI(types)) : DEV_ONLY()) : (types: FieldType[]) => import('@madeleine/ui-vaadin').then((m) => m.readyVaadin(types))
export const FORMS = formsOf(UI_BASE, loadBase)
