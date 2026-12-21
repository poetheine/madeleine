import { constants, createReadStream, existsSync, fstatSync, openSync, closeSync, realpathSync, type Stats } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { policyOf, SITES, type DocsSite } from './sites.ts'

// 쓰는 사이트(43712)가 지은 문서를 내준다 (docs/security/security-docs-on-site.md DS3 ~ DS5 · DS13). 이 폴더 안의 보통 파일만, 답은 늘 여기서 끝난다.
// 개발 서버용(mount.ts)과 다르다: 프로그램(vitepress-react)을 부르지 않고 지은 파일만 읽는다

const DIST = fileURLToPath(new URL('./dist', import.meta.url))

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
}

// 앞머리 뒤의 주소 → 폴더 안의 자리들 (먼저 맞는 것). 내줄 수 없는 주소면 빈 목록.
// 칸마다 한 번만 풀고, 풀린 칸에 나누는 글자 · 빈 글자 · %가 있거나 점으로 시작하면 거절한다
export function candidates(rest: string): string[] {
  const parts = rest.split('/')
  const folder = parts.at(-1) === '' // '/docs/' · '/docs/x/'
  if (folder) parts.pop()
  const names: string[] = []
  for (const part of parts) {
    let name: string
    try {
      name = decodeURIComponent(part)
    } catch {
      return []
    }
    if (name === '' || name.startsWith('.') || /[/\\%\0]/.test(name)) return []
    names.push(name)
  }
  if (folder) return [[...names, 'index.html'].join('/')]
  const path = names.join('/')
  return Object.hasOwn(TYPES, extname(path).toLowerCase()) ? [path, `${path}.html`] : [`${path}.html`]
}

// 폴더 안의 보통 파일을 연다. 고리(심볼릭 링크)를 지나면 실제 경로가 달라지므로 열지 않는다. 없으면 null
export function openInside(dir: string, path: string): { fd: number; stat: Stats } | null {
  let fd: number | undefined
  try {
    const root = realpathSync(dir)
    const file = join(root, path)
    if (realpathSync(file) !== file) return null
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const stat = fstatSync(fd)
    if (stat.isFile()) return { fd, stat }
  } catch {
    // 없음 · 못 읽음
  }
  if (fd !== undefined) closeSync(fd)
  return null
}

function send(req: IncomingMessage, res: ServerResponse, status: number, path: string, { fd, stat }: { fd: number; stat: Stats }) {
  const tag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`
  res.setHeader('Content-Type', TYPES[extname(path).toLowerCase()])
  res.setHeader('Cache-Control', 'no-cache') // 거둔 글이 브라우저에 남지 않게 — 쓸 때마다 다시 묻는다 (DS13)
  if (status === 200) res.setHeader('ETag', tag)
  if (status === 200 && req.headers['if-none-match'] === tag) {
    closeSync(fd)
    res.writeHead(304).end()
    return
  }
  res.setHeader('Content-Length', stat.size)
  res.writeHead(status)
  if (req.method === 'HEAD') {
    closeSync(fd)
    res.end()
    return
  }
  const file = createReadStream('', { fd })
  file.on('error', () => res.destroy())
  res.on('close', () => file.destroy())
  file.pipe(res)
}

// 이 사이트의 주소면 답하고 참. 아니면 손대지 않고 거짓
export function answer(site: DocsSite, dir: string, req: IncomingMessage, res: ServerResponse): boolean {
  const [path, query] = (req.url ?? '/').split('#')[0].split(/\?(.*)/s, 2)
  const bare = site.prefix.slice(0, -1)
  if (path !== bare && !path.startsWith(site.prefix)) return false
  res.setHeader('Content-Security-Policy', policyOf(site))
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  const say = (status: number, text: string) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' })
    res.end(req.method === 'HEAD' ? undefined : text)
    return true
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return say(405, '읽기만 된다')
  }
  if (path === bare) {
    res.writeHead(302, { Location: site.prefix + (query ? `?${query}` : ''), 'Cache-Control': 'no-cache' }).end()
    return true
  }
  for (const at of candidates(path.slice(site.prefix.length))) {
    const found = openInside(dir, at)
    if (found) {
      send(req, res, 200, at, found)
      return true
    }
  }
  const missing = openInside(dir, '404.html')
  if (missing) send(req, res, 404, '404.html', missing)
  else say(404, '없는 문서다')
  return true
}

export function docsSiteServe(dist = DIST): Plugin {
  return {
    name: 'docs-server:serve',
    apply: 'serve',
    configurePreviewServer: ({ middlewares, config }) => {
      for (const site of SITES) if (!existsSync(join(dist, site.id, 'index.html'))) config.logger.info(`[docs] ${site.prefix} 아직 짓지 않았다 → pnpm site:docs`)
      middlewares.use((req, res, next) => {
        if (!SITES.some((site) => answer(site, join(dist, site.id), req, res))) next()
      })
    },
  }
}
