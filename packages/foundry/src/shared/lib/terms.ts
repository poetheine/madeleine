import { createContext, useContext } from 'react'

// 만드는 사람의 말(표 이름 · 파일 자리 · 우리 문서의 번호)을 화면에 보이나. 앱이 판의 스위치로 준다 (apps/core/src/app/edition.ts terms). 기본은 보인다
const Terms = createContext(true)
export const TermsProvider = Terms.Provider
export const useTerms = () => useContext(Terms)

// 글에서 우리 문서 · 이슈를 가리키는 괄호를 뺀다: "… 보인다 (plan-some.md 19-6 · 20-4)" → "… 보인다"
export const withoutRefs = (text: string) => text.replace(/\s*\([^()]*(?:[\w-]+\.md\b|#\d+)[^()]*\)/g, '')
