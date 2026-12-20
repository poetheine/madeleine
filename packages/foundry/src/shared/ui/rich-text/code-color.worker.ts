import type { LanguageRegistration } from '@shikijs/core'
import type { CodeLang } from './code-lang'
import type { CodeRuns } from './code-runs'
import { loadGrammars, tokenize } from './code-tokenize'

// 색 일꾼 (Web Worker): 문법을 푸는 일과 정규식이 화면 실을 멈추지 않게 여기서 한다. 글은 어디에도 보내거나 담지 않는다

export interface ColorJob {
  id: number
  text: string
  lang: CodeLang
  grammars: LanguageRegistration[] // 이 일꾼이 아직 받지 않은 문법만
}
export interface ColorResult {
  id: number
  runs: CodeRuns | null
}

const ctx = self as unknown as {
  postMessage(m: ColorResult): void
  addEventListener(type: 'message', listener: (e: MessageEvent<ColorJob>) => void): void
}

ctx.addEventListener('message', (e) => {
  const { id, text, lang, grammars } = e.data
  let runs: CodeRuns | null = null
  try {
    loadGrammars(grammars)
    runs = tokenize(text, lang)
  } catch {
    // 색 없이 그린다 (오류 글에 코드 조각이 섞일 수 있어 싣지 않는다)
  }
  ctx.postMessage({ id, runs })
})
