// 입력 모듈의 모양 (docs/plan/plan-memo-module.md 4-2절 · 11절). 여러 줄 칸은 ui/TextField.tsx, 여기는 한 줄 모양의 것
import type { ComponentProps, KeyboardEvent } from 'react'

// 한 줄 모양 (작은 입구 — 헤더의 글로벌 검색, docs/plan/plan-top-header.md 4-4절 (나)): <input> 하나, 문 없음. 조합 규칙만 모듈이 맡고 Enter · Esc · 화살표의 뜻은 자리가 정한다
export type LineShape = { size: 'line' }
export type Line = Omit<ComponentProps<'input'>, 'id' | 'name' | 'type' | 'value' | 'placeholder' | 'onChange' | 'onKeyDown' | 'onCompositionEnd'> & {
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void // 조합 중에는 부르지 않는다
  onComposing: (composing: boolean) => void // 글이 바뀔 때 · 조합이 끝날 때 (글은 그대로일 수 있다)
}
