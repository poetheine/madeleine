#!/usr/bin/env node
// 상태표의 우리 것과 Vaadin이 같은 모양인가 (docs/design/design-ui-parts.md, docs/plan/plan-design-system.md 7절 "재는 시험", 이슈 #147).
// Vaadin의 판을 올리거나 단추 · 칸의 토큰과 잇는 줄(design.css · boundary.css)을 고친 뒤 다시 돌린다.
//
// 쓰는 법 (저장소 맨 위에서, 개발 서버 43722가 떠 있을 때):
//   pnpm --filter @madeleine/ui-vaadin check:states      다르면 끝 코드 1
//
// 칸마다 높이 · 글자 · 바탕 · 테두리 · 초점 · 여백을 견주고, 높이는 명세의 36 · 28인지도 본다.
// /api 요청은 모두 지어낸 빈 응답이다. 쓰는 사이트(43712 · 43713)는 열지 않는다. 서버는 띄우지도 끄지도 않는다
import { launch, openContext, reporter } from './lib.mjs'

const ORIGIN = 'http://127.0.0.1:43722'
const CELLS = 86 // 밝은 · 어두운 두 벌. 상태표에 줄을 더하면 여기도 고친다

const result = reporter()
const check = result.check
const list = (a, max = 8) => (a.length ? `${a.slice(0, max).join(' | ')}${a.length > max ? ` … 모두 ${a.length}` : ''}` : '0')

// 칸마다 우리 것과 Vaadin의 다른 값
function compare() {
  const COMMON = ['fontSize', 'fontWeight', 'lineHeight', 'color', 'backgroundColor', 'opacity', 'boxShadow', 'borderTopLeftRadius', 'borderTopWidth', 'borderTopStyle', 'borderTopColor', 'borderBottomColor', 'paddingLeft', 'paddingRight']
  const FOCUS = ['outlineStyle', 'outlineWidth', 'outlineColor', 'outlineOffset']
  const out = { cells: 0, focus: 0, diff: [], height: [] }
  for (const cell of document.querySelectorAll('[data-cell]')) {
    const name = `${cell.closest('[data-scheme]').dataset.scheme} ${cell.dataset.cell}`
    const ours = cell.querySelector('[data-who="ours"] :is(button, input, select)')
    const host = cell.querySelector('[data-who="vaadin"] :is(vaadin-button, vaadin-text-field, vaadin-select)')
    // 칸은 겉 요소가 아니라 테두리를 그리는 안쪽 상자를 본다 (겉에는 틀림의 까닭 줄까지 들어 있다)
    const theirs = host?.localName === 'vaadin-button' ? host : host?.shadowRoot?.querySelector('[part~="input-field"]')
    if (!ours || !theirs) {
      out.diff.push(`${name} 요소 없음`)
      continue
    }
    out.cells++
    const [a, b] = [getComputedStyle(ours), getComputedStyle(theirs)]
    // 브라우저의 select는 line-height를 늘 normal로 답한다 → 높이로 본다
    const props = COMMON.filter((p) => !(p === 'lineHeight' && ours.localName === 'select'))
    // 테두리가 없을 때의 초점 값은 뜻이 없다
    if (a.outlineStyle !== 'none' || b.outlineStyle !== 'none') (props.push(...FOCUS), out.focus++)
    for (const p of props) if (a[p] !== b[p]) out.diff.push(`${name} ${p}: ${a[p]} ↔ ${b[p]}`)
    const [h, v] = [ours, theirs].map((e) => e.getBoundingClientRect().height)
    const want = ours.closest('[data-ds-size="sm"]') ? 28 : 36
    if (h !== want || v !== want) out.height.push(`${name} ${h} ↔ ${v} (명세 ${want})`)
  }
  return out
}

const browser = await launch()
try {
  if (!(await fetch(`${ORIGIN}/@vite/env`).then((r) => r.ok, () => false))) throw new Error('개발 서버 43722가 떠 있지 않다')
  const { context, outside, errors } = await openContext(browser, ORIGIN, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await context.route(
    (u) => u.pathname.startsWith('/api/'),
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  )
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/cns/dev/plan/design-system?s=states`)
  await page.waitForFunction((n) => document.querySelectorAll('[data-cell]').length === n && [...document.querySelectorAll('[data-who="vaadin"] :is(vaadin-text-field, vaadin-select)')].every((e) => e.shadowRoot?.querySelector('[part~="input-field"]')), CELLS, { timeout: 30_000 })
  await page.waitForTimeout(700)

  const found = await page.evaluate(compare)
  check(found.cells === CELLS, '상태표의 칸을 모두 견주었다', `${found.cells}칸`)
  check(found.height.length === 0, '높이가 명세와 같다 (보통 36 · 작음 28)', `다른 칸 ${list(found.height)}`)
  check(found.diff.length === 0, '우리 것과 Vaadin의 바탕 · 글자 · 테두리 · 초점 · 여백', `다른 값 ${list(found.diff)}`)
  check(found.focus === 16, '초점이 두 벌 × 여덟 줄에서 보인다', `${found.focus}칸`)

  // 대조: 한쪽만 바꾸면 잡히는가
  await page.addStyleTag({ content: '[data-who="vaadin"] vaadin-button { border-radius: 7px !important } [data-who="ours"] .ligand-input { min-height: 37px !important; height: 37px !important }' })
  const dirty = await page.evaluate(compare)
  check(dirty.diff.length > 0 && dirty.height.length > 0, '대조: 한쪽의 모서리와 높이를 바꾸면 잡힌다', `다른 값 ${dirty.diff.length} · 높이 ${dirty.height.length}`)

  check(outside.length === 0, '바깥 요청', list(outside))
  check(errors.length === 0, '콘솔 · 페이지 오류', list([...new Set(errors)]))
} finally {
  await browser.close()
}
console.log(result.failed ? `\n실패 ${result.failed}` : '\n모두 통과')
process.exit(result.failed ? 1 : 0)
