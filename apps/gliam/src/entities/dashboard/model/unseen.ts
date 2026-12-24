// 눈에 안 보이는 글자 (docs/spec/spec-book-choices.md 2-5절, 보안 문서 BD16 · BD24). API 쪽 apps/gliam/api/dashboard.ts의 UNSEEN과 같은 식이다 — 한쪽을 고치면 다른 쪽도
export const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u
const EVERY = new RegExp(UNSEEN.source, 'gu')

/** 안 보이는 글자를 ⟦U+202E⟧처럼 보인다 — 뒤집힌 글을 읽고 고르지 않게. 줄바꿈만은 그대로 (화면에서 빈칸이 된다) */
export const showUnseen = (text: string) => text.replace(EVERY, (c) => (c === '\n' || c === '\r' ? c : `⟦U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}⟧`))
