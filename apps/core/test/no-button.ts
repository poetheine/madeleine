// 시험은 node에서 돈다(window가 없는 파일도 있다) → 웹 컴포넌트를 부르지 않고 브라우저 버튼으로 그린다 (docs/spec/spec-button.md "어댑터가 없으면"). 잇는 자리는 vitest.config.ts.
// Vaadin으로 그린 버튼은 packages/ui-vaadin의 check:button이 브라우저에서 본다
export const ButtonVaadin = undefined
