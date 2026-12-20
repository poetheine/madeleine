// 확인 스크립트가 함께 쓰는 것: 빈 번호 · 막은 브라우저 · 저장값 읽기 (docs/security/security-ui-vaadin.md 6절 "브라우저 차림")
import { createServer as createTcp } from 'node:net'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

export const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const ROOT = resolve(PACKAGE, '../..')

// vite는 이 패키지의 의존이 아니다 → 앱이 깐 것을 빌려 쓴다 (시험에서만)
export const loadVite = () => import(pathToFileURL(resolve(ROOT, 'apps/core/node_modules/vite/dist/node/index.js')).href)

const free = (port) =>
  new Promise((done) => {
    const s = createTcp()
    s.once('error', () => done(false))
    s.listen(port, '127.0.0.1', () => s.close(() => done(true)))
  })

// 여유 구간 43900 ~ 43999의 빈 번호 (43931은 다른 일이 쓴다)
export async function freePort() {
  for (let port = 43940; port <= 43999; port++) if (await free(port)) return port
  throw new Error('43940 ~ 43999에 빈 번호가 없음')
}

// 바깥 이름 풀기를 막은 브라우저. 장치를 뗀 대조에서도 진짜로 나가지 않는다
export const launch = () => chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })

// 그 서버가 아닌 요청은 적고 끊는다
export async function openContext(browser, origin, options = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'ko-KR', ...options })
  const outside = []
  const errors = []
  await context.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(`${origin}/`) || url.startsWith('data:') || url.startsWith('blob:')) return route.fallback()
    outside.push(url)
    return route.abort()
  })
  context.on('page', (page) => {
    page.on('websocket', (ws) => {
      if (!ws.url().startsWith(origin.replace('http', 'ws'))) outside.push(ws.url())
    })
    page.on('pageerror', (e) => errors.push(`페이지: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`콘솔: ${m.text()}`)
    })
  })
  return { context, outside, errors }
}

// 저장된 것의 이름 전부: localStorage · sessionStorage · IndexedDB · 쿠키
export async function stored(page) {
  const names = await page.evaluate(async () => [
    ...Object.keys(localStorage).map((k) => `local:${k}`),
    ...Object.keys(sessionStorage).map((k) => `session:${k}`),
    ...(await indexedDB.databases()).map((d) => `idb:${d.name}`),
  ])
  const cookies = await page.context().cookies()
  return [...names, ...cookies.map((c) => `cookie:${c.name}`)].sort()
}

export const FIRST_USE = 'vaadin.statistics.firstuse'
export const twoDaysAgo = () => String(Date.now() - 2 * 24 * 60 * 60 * 1000)

// 결과 모으기
export function reporter() {
  let failed = 0
  return {
    check(ok, name, detail = '') {
      if (!ok) failed++
      console.log(`${ok ? '통과' : '실패'}  ${name}${detail ? ` — ${detail}` : ''}`)
    },
    get failed() {
      return failed
    },
  }
}
