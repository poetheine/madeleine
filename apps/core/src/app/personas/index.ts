import type { PersonaDef } from '@madeleine/foundry/persona'
import { ASSEMBLY } from '../assembly'
import { EDITION } from '../edition'
import { personasFor } from './only-working'

// 페르소나 목록 (docs/design/design-persona-switch.md). 정의는 묶음의 선언에서 온다:
// - 코드 정의: 작가(데이터 있음) · 트레이더(껍데기) — apps/gliam/src/part.tsx(Gliam의 선언) · parts/trader.tsx
// - 데이터 정의(spec/specs.ts): CEO · 직장인 · 선생님 · 학생 넷 · 엄마 · 아빠 — 껍데기만, 컴포넌트 없이 데이터에서 만든다 (always.tsx)
// 배지 메뉴의 묶음(일 · 학생 · 가정)은 이 순서에서 처음 나온 차례대로
// 이 판에 내놓을 것과 차례는 ../edition.ts
export const PERSONAS: PersonaDef[] = personasFor(ASSEMBLY.personas.map((p) => p.def), EDITION)
