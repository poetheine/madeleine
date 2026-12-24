// jsdom에서 Vaadin 부품을 그리려면 모자란 것 (docs/spec/spec-document-checkbox.md 11절의 시험). Vaadin을 부르기 전에 한 번. 모양은 보지 않는다 — 스타일시트를 읽지 못했다는 말은 끈다
import { registerHooks } from 'node:module'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
export function forVaadin(dom: Any) {
  const G = globalThis as Any
  // node로 읽으면 @lit/react가 서버용 파일을 줘서 속성이 부품에 닿지 않는다 → 브라우저의 것으로
  registerHooks({ resolve: (name, ctx, next) => next(name, /^(?:@lit\/|lit(?:$|\/|-))/.test(name) ? { ...ctx, conditions: ['browser', 'import', 'default'] } : ctx) })
  G.CSS.registerProperty = () => {}
  for (const k of ['Event', 'CustomEvent', 'EventTarget']) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] }) // node의 것은 jsdom이 받지 않는다
  dom.window.document.adoptedStyleSheets = []
  dom.virtualConsole.removeAllListeners('jsdomError')
  dom.virtualConsole.on('jsdomError', (e: Any) => !/parse CSS/.test(e.message) && console.error(e.cause ?? e))
}
