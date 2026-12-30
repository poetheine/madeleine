import '../core-api/src/gate/first-port.ts' // 맨 먼저 — site.ts의 번호가 여기서 정해진다
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { readEnv } from '@madeleine/db/env'
import { docsLanguageOf } from '@madeleine/db/user-dir'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { siteOf, type Site } from '../core-api/src/site.ts'
import { UI_BASE } from './src/app/ui-base.ts'
import { STATISTICS_ALIAS } from '../../packages/ui-vaadin/src/statistics-alias.ts'
import { PRODUCT_NAME } from '../../schemas/product.ts'

// WebSocket 연결 요청이 끊겨도(RST) 화면 서버가 죽지 않게: Vite는 프록시에 맞지 않는 연결 요청의 소켓을 처리기 없이 둔다
// (core-api/src/upgrade.ts와 같은 까닭). 빌드를 내줄 때(preview)는 /api 밖의 연결 요청이 있을 수 없으므로 닫는다
const upgradeGuard: Plugin = {
  name: 'core:upgrade-guard',
  configureServer: ({ httpServer }) => void httpServer?.prependListener('upgrade', (_req, socket) => socket.on('error', () => socket.destroy())),
  configurePreviewServer: ({ httpServer }) =>
    void httpServer.prependListener('upgrade', (req, socket) => {
      socket.on('error', () => socket.destroy())
      if (req.url?.startsWith('/api/')) return
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
      socket.destroy()
    }),
}

// 새 시안 폴더를 다시 켜지 않고 알아채게 (docs/plan/plan-dev-workspace.md 6-4절): 개발 서버는 제 뿌리(apps/core) 밖에서 이미 읽은 파일만 지켜본다 → 시안 폴더를 통째로 더한다. 폴더가 없는 판(공개판)은 건너뛴다
const PLAN_DIR = '../dev/plan'
const watchPlans: Plugin = {
  name: 'core:watch-plans',
  configureServer: ({ watcher }) => {
    const dir = fileURLToPath(new URL(PLAN_DIR, import.meta.url))
    if (existsSync(dir)) watcher.add(dir)
  },
}

// 시안 공간의 두 쪽은 시안을 틀(iframe)에 연다 (docs/plan/plan-layout-board.md 12-2). 개발 서버의 시안 하나 주소(/cns/dev/plan/<슬러그>)와 그 위에 펴는 문서 쪽(/docs/… 의 HTML 답, 12-5)만 같은 출처의 틀을 받고, 나머지는 아래 serve.headers의 'none' 그대로다
// Vite가 답을 쓰면서 server.headers를 다시 걸므로 답의 머리가 나가는 순간에 덮는다
const PLAN_ONE = /^\/cns\/dev\/plan\/[A-Za-z0-9][\w-]*\/?(?:\?|$)/
const DOC_PAGE = /^\/docs\/(?:(?:[A-Za-z0-9][\w-]*\/)*[A-Za-z0-9][\w-]*)?(?:\?|$)/ // 문서의 꼴은 apps/dev/src/plan-links.ts isDoc과 같다
const planFrames: Plugin = {
  name: 'core:plan-frames',
  configureServer: ({ middlewares }) => {
    if (!existsSync(fileURLToPath(new URL(PLAN_DIR, import.meta.url)))) return
    middlewares.use((req, res, next) => {
      const doc = DOC_PAGE.test(req.url ?? '')
      if (doc || PLAN_ONE.test(req.url ?? '')) {
        const write = res.writeHead
        res.writeHead = ((...args: Parameters<typeof write>) => {
          if (!doc || /^text\/html\b/.test(String(res.getHeader('Content-Type')))) {
            res.setHeader('Content-Security-Policy', "frame-ancestors 'self'")
            res.setHeader('X-Frame-Options', 'SAMEORIGIN')
          }
          return write.apply(res, args)
        }) as typeof write
      }
      next()
    })
  },
}

// 시안 목록의 이슈 고리가 쓸 저장소 이름(<계정>/<저장소>). 소스에 적지 않고 이 폴더의 git 원격에서 읽는다 — 이름만 꺼내고 주소의 나머지는 버린다. 모르면 빈 글이고 고리 없이 번호만 보인다
const planRepo = () => {
  if (!existsSync(fileURLToPath(new URL(PLAN_DIR, import.meta.url)))) return ''
  try {
    const url = execFileSync('git', ['config', '--get', 'remote.origin.url'], { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 })
    return /github\.com[:/]([\w-]+\/[\w.-]+?)(?:\.git)?\s*$/.exec(url)?.[1] ?? ''
  } catch {
    return ''
  }
}

// 사이트 둘 (docs/spec/spec-two-sites.md). 포트는 core-api/src/ports.ts 한 곳에, 고르는 값은 MADELEINE_SITE (안 적으면 개발 사이트)
// - 쓰는 사이트: 빌드한 화면 43712 (scripts/site.mjs가 띄운다) → API 43713
// - 개발 사이트: 개발 서버 43722 → API 43723
// 둘 다 이 PC 안에서만 (127.0.0.1 · strictPort)
export default defineConfig(async ({ command, mode, isPreview }) => {
  // 실제 폼을 PrimeUI로 골랐는데 그 폴더가 없으면 멈춘다 — 조용히 다른 것으로 바꾸지 않는다 (docs/plan/plan-primeui-out.md 5-2절). 키는 이때의 빌드만 찾는다
  if (UI_BASE === 'primeui' && !isPreview) {
    const check = new URL('../../packages/ui-primeui/src/build-check.ts', import.meta.url)
    if (!existsSync(check)) throw new Error("src/app/ui-base.ts가 'primeui'인데 packages/ui-primeui 폴더가 없다 → 'vaadin'으로 되돌리거나 폴더를 둔다")
    if (command === 'build') ((await import(check.href)) as { checkBuild: (env: Record<string, string>) => void }).checkBuild(loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_'))
  }
  const site = siteOf(readEnv(process.env, 'SITE'))
  // 개발 서버에서만: `/docs/` 앞머리는 VitePress React(apps/docs-server)가 같은 서버 안에서 맡는다 (이슈 #114, 주소 주인 표 docs-server 6-2). 폴더가 없는 판(공개판)은 건너뛴다
  const mount = new URL('../docs-server/mount.ts', import.meta.url)
  const docs = command === 'serve' && !isPreview && existsSync(mount) ? [((await import(mount.href)) as { docsServerMount: () => Plugin }).docsServerMount()] : []
  // 지은 화면을 내줄 때: 지은 문서를 같은 앞머리로 (docs/security/security-docs-on-site.md). 여기서는 파일만 내준다 — 문서 프로그램을 부르지 않는다. 폴더가 없는 판은 건너뛴다
  const built = new URL('../docs-server/serve.ts', import.meta.url)
  // 문서의 시작 언어(자료 폴더 config.json의 docsLanguage, #204)를 건넨다. 이 저장소에서는 읽지 않는다(늘 null). 틀린 값은 pnpm start가 한 줄 알린다 — 여기서는 조용히 버린다
  if (isPreview && existsSync(built)) docs.push(((await import(built.href)) as { docsSiteServe: (dist: string | undefined, lang: string | null, site: Site) => Plugin }).docsSiteServe(undefined, docsLanguageOf().lang, site))
  if (site.id === 'author' && command === 'serve' && !isPreview) throw new Error('쓰는 사이트는 개발 서버로 띄우지 않는다 → pnpm site:build · pnpm site:start')
  const serve = {
    host: '127.0.0.1',
    port: site.web,
    strictPort: true,
    // Vite 기본값은 이 PC의 모든 포트에 CORS를 열어 다른 포트의 화면이 이 사이트의 /api를 읽을 수 있다 → 닫는다
    cors: false,
    // ws: 웹 터미널 /api/term (docs/spec/spec-agent-space-live.md 1단계)
    // configure: API가 답을 다 보내지 못하고 끊기면(API만 다시 켜짐) 화면 쪽도 끊는다 — Vite는 끊지 않아, 열린 알림 흐름(SSE)이 붙어 있는 줄 알고 다시 붙지 않는다
    proxy: { '/api': { target: `http://127.0.0.1:${site.api}`, ws: true, configure: (proxy) => proxy.on('proxyRes', (from, _req, to) => from.on('close', () => { if (!from.complete) to.destroy() })) } },
    // 남의 사이트가 이 화면을 틀(iframe)에 끼워 클릭을 끌어내지 못하게 (docs/security/security-two-sites.md 5절 6). 틀을 쓰는 곳은 개발 서버의 시안 공간 하나다 (위의 planFrames)
    // Referrer-Policy: 바깥으로 나가는 요청에 이 화면의 주소를 싣지 않는다 — 한 번 주소의 #k=는 원래 실리지 않지만 한 겹 더 (docs/security/security-local-key.md KEY5)
    headers: { 'Content-Security-Policy': "frame-ancestors 'none'", 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
  }
  return {
    plugins: [react(), upgradeGuard, ...(command === 'serve' && !isPreview ? [watchPlans, planFrames] : []), ...docs], // planFrames가 문서 쪽보다 앞: 문서 쪽이 답을 맡기 전에 머리를 덮을 자리를 건다
    // FSD 층을 '@/shared/...'처럼 부른다 (tsconfig.json의 paths와 같게)
    // '@schemas/...' = 저장소 맨 위 schemas/ (껍데기 · 페이지 스키마, spec-parent-data.md 4절)
    resolve: {
      alias: [
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        { find: '@schemas', replacement: fileURLToPath(new URL('../../schemas', import.meta.url)) },
        STATISTICS_ALIAS, // Vaadin의 사용 통계를 공식 빈 파일로 (#141, docs/security/security-ui-vaadin.md VA3)
      ],
    },
    // tokens.css의 light-dark()를 그대로 남긴다 — 낮춰 쓰면 :root에서 값이 굳어, 한 덩이만 어둡게(color-scheme: dark) 하는 것이 듣지 않는다 (집중 모드의 메모 카드)
    // outDir: 손으로 하는 빌드(pnpm core:build)는 따로. 쓰는 사이트의 dist/site는 scripts/site.mjs만 갈아 끼운다 (dist/를 통째로 비우면 안 된다)
    build: { outDir: 'dist/check', cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5'] },
    define: { __MADELEINE_SITE__: JSON.stringify(site.id), ...(globalThis.__MADELEINE_PORT__ && { __MADELEINE_PORT__: String(globalThis.__MADELEINE_PORT__) }), 'import.meta.env.UI_BASE': JSON.stringify(UI_BASE), 'import.meta.env.PRODUCT_NAME': JSON.stringify(PRODUCT_NAME) /* index.html의 제목 */, ...(command === 'serve' && !isPreview && { 'import.meta.env.PLAN_REPO': JSON.stringify(planRepo()) }) },
    // dist/: 쓰는 사이트를 빌드할 때 개발 사이트의 화면이 새로 고쳐지지 않게
    // fs.allow: 개발 서버가 파일로 내주는 자리를 화면이 쓰는 곳만 (기본은 저장소 전체 — scratches/의 개인 자료까지). fs.deny는 적으면 기본 목록(.env 등)을 잃으므로 건드리지 않는다
    // ../gliam: core가 싣는 앱 꾸러미(@madeleine/gliam)의 화면 소스. 빠뜨리면 빌드는 되고 개발 서버만 403을 준다 (docs/plan/plan-gliam-app.md 7절 2)
    // ../dev: 개발용 시안 꾸러미(@madeleine/dev) — src = 선언 · 시안 틀, plan = 시안. 공개판에는 폴더가 없다 (docs/plan/plan-dev-workspace.md 6-4절)
    // core-api에서는 화면이 가져다 쓰는 순수 파일만 하나씩: 사이트와 번호 · 서비스 등록 칸 검사(write-check.ts — site.ts만 부름) · env 이름 거름 (#120 설정 탭)
    server: {
      ...serve,
      watch: { ignored: [fileURLToPath(new URL('./dist', import.meta.url)) + '/**'] },
      fs: {
        allow: ['.', '../gliam/src', '../studio/src', '../dev/src', PLAN_DIR, '../../packages', '../../schemas', '../../node_modules', '../core-api/src/site.ts', '../core-api/src/ports.ts', '../core-api/src/services/write-check.ts', '../core-api/src/env-names.ts'].map((p) =>
          fileURLToPath(new URL(p, import.meta.url)),
        ),
      },
    },
    preview: serve,
  }
})
