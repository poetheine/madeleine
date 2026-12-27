import { createContext, useContext } from 'react'

// 세션 자리(Claude Code를 연 작업 폴더 하나 — 응답의 root)를 화면에서 부르는 말. 판이 정한다 (app/edition.ts sessionRootWord → SessionsPage가 건넨다).
// 받침 없는 낱말만 받는다 — 화면 글이 '를 · 는 · 가 · 의'를 그대로 붙인다
export const RootWord = createContext('저장소')
export const useRootWord = () => useContext(RootWord)
