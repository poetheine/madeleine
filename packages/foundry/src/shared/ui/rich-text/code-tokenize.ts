import { codeToTokensWithThemes, createShikiPrimitive, type LanguageRegistration } from '@shikijs/core'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import dark from '@shikijs/themes/github-dark-high-contrast'
import light from '@shikijs/themes/github-light-high-contrast'
import type { CodeLang } from './code-lang'
import { tokensToRuns, type CodeRuns, type ColorToken } from './code-runs'

// Shiki로 색 조각 만들기 (일꾼 안에서만 부른다 — code-color.worker.ts). 문법은 밖에서 받는다.
// 정규식 엔진은 JavaScript (wasm · 바깥 요청 없음). 테마는 바탕 --bg에서 글자색 대비 4.5:1이 되는 한 쌍

const TIME_LIMIT_MS = 2_000 // 한 줄에 쓰는 시간의 위. 짧으면 문법을 처음 푸는 첫 줄에서 걸려 색이 덜 나온다 (실은 일꾼이라 화면은 멈추지 않고, 블록 전체는 code-color.ts의 JOB_MS가 막는다)

const shiki = createShikiPrimitive({ themes: [light, dark], langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) })
const base = { light: shiki.getTheme(light).fg, dark: shiki.getTheme(dark).fg }

export function loadGrammars(grammars: LanguageRegistration[]) {
  if (grammars.length) shiki.loadLanguageSync(...grammars)
}

export function tokenize(text: string, lang: CodeLang): CodeRuns | null {
  const lines = codeToTokensWithThemes(shiki, text, { lang, themes: { light, dark }, tokenizeTimeLimit: TIME_LIMIT_MS })
  const tokens: ColorToken[] = []
  for (const line of lines) for (const t of line) tokens.push({ content: t.content, offset: t.offset, light: t.variants.light?.color, dark: t.variants.dark?.color })
  return tokensToRuns(text, tokens, base)
}
