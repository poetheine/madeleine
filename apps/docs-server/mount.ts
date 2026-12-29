import { createRequire } from 'node:module'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, normalize } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Connect, Plugin, ViteDevServer } from 'vite'
import { ownerOf } from './.vitepress-react/theme/owners.ts'
import { BOOKS } from './edition.ts'
import { fsAllowed } from './guard.ts'
import { answerShelf } from './shelf.ts'
import { SITES } from './sites.ts'

// 한 서버 안에 두 주소 주인 (이슈 #114, docs/spec/spec-vitepress-react-host.md 6-2 · 6-3).
// NeuroLens 개발 서버(apps/core, Vite)가 이 플러그인을 부르면, 같은 Node 안에 VitePress React 개발 서버를 미들웨어 모드로 하나 더 띄우고
// 주소 주인 표(theme/owners.ts)가 'docs-server'라고 하는 요청만 그쪽 미들웨어로 넘긴다. 나머지는 손대지 않고 NeuroLens로 흐른다.
// - 같은 출처가 되므로 페르소나는 탭 값(sessionStorage madeleine.persona.tab)을 그대로 읽는다 (6-3 첫 줄 — theme/persona.ts는 그대로)
// - 두 Vite는 따로다: 뿌리(글 폴더) · base(sites.ts의 앞머리) · 미리 묶기 자리(.vitepress-react/cache) · 파일 지켜보기 · 모듈 그래프 모두 문서 쪽 것
// - HMR: 문서 쪽 WebSocket을 NeuroLens의 http 서버 위에 얹는다. Vite는 연결 요청을 `base` 경로로 가른다 —
//   NeuroLens HMR은 '/', 문서 쪽은 그 앞머리 (sec-websocket-protocol: vite-hmr, 토큰도 인스턴스마다 따로) → 섞이지 않는다
// - 못 띄우면(의존 없음 · 설정 오류) 한 줄 경고만 하고 /docs/도 예전처럼 NeuroLens로 흐른다 — NeuroLens 화면에 영향 없음
// 단독 실행(`pnpm --filter docs-server dev`)은 이 파일을 지나지 않는다.

const HERE = dirname(fileURLToPath(import.meta.url))

// 문서 쪽 Vite가 <앞머리>@fs/<절대 경로>로 내줄 수 있는 자리 — NeuroLens의 fs.allow와 같은 뜻으로 좁힌다.
// VitePress React는 자기 설정 훅에서 server.fs.allow에 searchForWorkspaceRoot(cwd) = 저장소 전체를 더하고(포크 src/node/plugin.ts 179 ~ 186),
// 넘긴 server.fs.allow는 그 위에 합쳐질 뿐이라 좁혀지지 않는다 (재어 봄: 저장소 맨 위 package.json이 200) → 넘기기 전에 여기서 거른다.
// 자리의 목록은 guard.ts의 FS_ALLOW
const BASE = SITES[0].prefix
const FS_PREFIX = `${BASE}@fs/`
function askedFile(pathname: string): string {
  try {
    return normalize(decodeURIComponent(pathname.slice(FS_PREFIX.length - 1)))
  } catch {
    return ''
  }
}

type DocsServer = ViteDevServer
type VitepressReact = {
  createServer: (root: string, server: Record<string, unknown>, restart?: () => Promise<void>) => Promise<DocsServer>
}

// vitepress-react는 이 앱(apps/docs-server)의 의존이다 — 부르는 쪽(apps/core)에 의존을 더하지 않게, 이 파일 자리에서 풀어 동적으로 부른다
async function loadVitepressReact(): Promise<VitepressReact> {
  const entry = createRequire(import.meta.url).resolve('vitepress-react')
  return (await import(pathToFileURL(entry).href)) as VitepressReact
}


// load: 시험이 문서 프로그램을 바꿔 끼운다
export function docsServerMount(load = loadVitepressReact): Plugin {
  return {
    name: 'docs-server:mount',
    apply: 'serve',
    configureServer(server) {
      const logger = server.config.logger
      const httpServer = server.httpServer
      // NeuroLens 개발 서버가 거는 보안 헤더(frame-ancestors 'none' 등)를 그대로 — 값을 다시 적지 않는다.
      // 문서 쪽 Vite에도 주지만, VitePress React의 HTML 미들웨어는 server.headers를 붙이지 않아 넘기기 전에 여기서 한 번 더 건다
      const headers = server.config.server.headers ?? {}

      let docs: Promise<DocsServer | null>
      let closed = false
      const start = (): Promise<DocsServer | null> =>
        load()
          .then(({ createServer }) =>
            createServer(
              HERE,
              {
                middlewareMode: true,
                // HMR WebSocket을 NeuroLens http 서버 위에 (경로 = 앞머리). http 서버가 없으면(NeuroLens도 미들웨어 모드) HMR 없이
                ws: httpServer ? { server: httpServer } : false,
                headers,
                cors: false,
              },
              restart,
            ),
          )
          .catch((e: unknown) => {
            logger.warn(`[docs-server] /docs/를 붙이지 못함 — 중심 화면만 뜬다: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
            return null
          })
      // 문서 쪽 설정(.vitepress-react/config.ts)이 바뀌면 VitePress React가 부른다 — 문서 쪽만 다시 띄운다
      // 한 번에 하나, 앞의 것을 닫은 뒤에: 파일 여럿이 잇달아 저장되면 파일마다 불린다. 둘이 겹쳐 떠 있으면 같은 연결 요청을 둘 다 받아 ws가 던지고 서버가 죽는다 (2026-12-25)
      let waiting = false // 아직 시작하지 않은 다시 띄우기가 있다 → 그 한 번이 함께 맡는다
      async function restart() {
        if (waiting || closed) return
        waiting = true
        docs = docs.then(async (old) => {
          waiting = false
          await old?.close().catch(() => {})
          return closed ? null : start()
        })
        await docs
        logger.info('[docs-server] 문서 쪽 다시 띄움', { timestamp: true })
      }
      // 기다리지 않는다 — NeuroLens가 먼저 뜨고, 첫 /docs/ 요청이 준비를 기다린다
      docs = start()

      const close = async () => {
        if (closed) return
        closed = true
        await (await docs)?.close()
      }
      httpServer?.once('close', () => void close())

      // configureServer 앞자리: NeuroLens의 SPA 대체(index.html)보다 먼저 돈다. Host 검사 · 잘못된 요청 거르기는 Vite가 이보다 앞에 둔다
      const mount: Connect.NextHandleFunction = (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
        const url = req.url ?? '/'
        const owner = ownerOf(url)
        // 책은 개발 사이트에 없다 (docs/security/security-book-reading.md BK3)
        if (owner === 'docs-books' && BOOKS.length) {
          res.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          res.end('404')
          return
        }
        // 목록의 자리와, 책의 줄이 없는 판의 책 자리
        if (owner === 'docs-shelf' || owner === 'docs-books') return void (answerShelf(req, res) || next())
        if (owner === 'core' || owner === null) return next()
        const [pathname, query = ''] = url.split(/\?(.*)/s, 2)
        // 끝 '/'가 없는 앞머리도 표에서 문서 쪽이지만 문서 Vite의 base 미들웨어는 '/'까지 맞아야 알아본다 → 붙여 보낸다
        if (pathname === BASE.slice(0, -1)) {
          res.writeHead(302, { Location: BASE + (query ? `?${query}` : '') })
          res.end()
          return
        }
        if (pathname.startsWith(FS_PREFIX) && !fsAllowed(askedFile(pathname))) {
          res.writeHead(403, { ...headers, 'Content-Type': 'text/plain' })
          res.end('403 — 문서 쪽이 내주지 않는 자리')
          return
        }
        docs.then(
          (d) => {
            if (!d) return next()
            for (const [k, v] of Object.entries(headers)) if (v !== undefined) res.setHeader(k, v)
            d.middlewares(req, res, next)
          },
          (e: unknown) => next(e),
        )
      }
      server.middlewares.use(mount)
    },
  }
}
