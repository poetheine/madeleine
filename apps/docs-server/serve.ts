import { createHash } from 'node:crypto'
import { constants, createReadStream, existsSync, fstatSync, openSync, closeSync, readFileSync, realpathSync, type Stats } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Plugin } from 'vite'
import { keysDirOf, type SiteId } from '../core-api/src/gate/key-store.ts'
import { bookPlacesOf } from '../../packages/db/src/book-places.ts'
import { userDir } from '../../packages/db/src/user-dir.ts'
import { bookKey, type BookKey } from './book-key.ts'
import { bookSites, distOf, type BookSite } from './books.ts'
import { drawnLine, fillDrawn } from './drawn.ts'
import { DOCS_EDITION, type DocsLocale } from './edition.ts'
import { sweepTemp } from './folder.ts'
import { freshBooks, ROOT, type Fresh, type Verdict } from './fresh.ts'
import { BOOKS_PREFIX, DEVTOOLS_PATH, policyOf, SITES, type DocsSite } from './sites.ts'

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
export function openInside(dir: string | null, path: string): { fd: number; stat: Stats } | null {
  if (dir === null) return null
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

const NO_STORE = 'no-store'
function send(req: IncomingMessage, res: ServerResponse, status: number, path: string, { fd, stat }: { fd: number; stat: Stats }, line: string | null = null) {
  const tag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`
  const kept = status === 200 && res.getHeader('Cache-Control') !== NO_STORE // 책의 답에는 ETag도 304도 없다
  res.setHeader('Content-Type', TYPES[extname(path).toLowerCase()])
  if (kept) res.setHeader('ETag', tag)
  if (kept && req.headers['if-none-match'] === tag) {
    closeSync(fd)
    res.writeHead(304).end()
    return
  }
  if (line !== null && extname(path).toLowerCase() === '.html') {
    let html: Buffer
    try {
      html = Buffer.from(fillDrawn(readFileSync(fd, 'utf8'), line))
    } finally {
      closeSync(fd)
    }
    res.setHeader('Content-Length', html.length)
    res.writeHead(status)
    res.end(req.method === 'HEAD' ? undefined : html)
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

// 문서의 시작 언어 (자료 폴더 config.json의 docsLanguage, #204 — docs/plan/plan-public-docs-server.md 15-2 3).
// dir: 값('ko' · 'en')으로 시작하는 이 판의 언어 폴더('' = 뿌리). 그런 언어가 없으면(언어가 하나인 작업실 판에 'en') null = 정하지 않은 것과 같다
export type DocsEntry = { dir: string; lang: string }
export function entryOf(lang: string | null | undefined, locales: readonly Pick<DocsLocale, 'dir' | 'lang'>[] = DOCS_EDITION.locales): DocsEntry | null {
  if (!lang) return null
  const found = locales.find((l) => l.lang.toLowerCase().split('-')[0] === lang)
  return found ? { dir: found.dir, lang } : null
}
// 시작 언어를 정했을 때 들어가는 자리(/docs/ · /docs · /docs/index.html)의 답에 붙는다. 앱의 문서 단추(apps/core/src/app/parts/docs.tsx)가 보고 브라우저 언어를 묻지 않는다
export const FIXED_HEADER = 'X-Docs-Language'

// 책의 답에 더하는 머리 (docs/security/security-book-reading.md BK8): 브라우저에 남기지 않고, 다른 출처의 쪽이 그림 · 조각으로 부르지 못하고, 나가는 고리에 주소를 싣지 않는다
const CLOSED = { 'Cache-Control': NO_STORE, 'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer' }

// 이 사이트의 주소면 답하고 참. 아니면 손대지 않고 거짓.
// entry: 시작 언어의 폴더(entryOf). 들어가는 자리만 그리로 보낸다 — 그 밖의 쪽(영어의 다른 쪽 · 언어 바꾸기)은 그대로
// closed: 책의 사이트 — 머리를 더하고, 개발자 도구를 위한 예외(DS5-1)도 열지 않는다
// line: 쪽 위의 한 줄 (원문만, drawn.ts). 쪽을 내줄 때에만 부른다
export function answer(site: DocsSite, dir: string | null, req: IncomingMessage, res: ServerResponse, entry: DocsEntry | null = null, closed = false, line: () => string | null = () => null): boolean {
  const [path, query] = (req.url ?? '/').split('#')[0].split(/\?(.*)/s, 2)
  const bare = site.prefix.slice(0, -1)
  if (path !== bare && !path.startsWith(site.prefix)) return false
  res.setHeader('Content-Security-Policy', policyOf(site, req.headers.host && !closed ? `http://${req.headers.host}` : null))
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-cache') // 거둔 글이 브라우저에 남지 않게 — 쓸 때마다 다시 묻는다 (DS13)
  if (closed) for (const [k, v] of Object.entries(CLOSED)) res.setHeader(k, v)
  const say = (status: number, text: string) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(req.method === 'HEAD' ? undefined : text)
    return true
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return say(405, '읽기만 된다')
  }
  const tail = query ? `?${query}` : ''
  // 들어가는 자리: 시작 언어가 뿌리 밖이고 그 언어를 지었으면 그 언어의 첫 쪽으로. 뿌리면 머리 하나만 붙이고 그대로
  if (entry !== null && (path === bare || path === site.prefix || path === `${site.prefix}index.html`)) {
    if (entry.dir === '') res.setHeader(FIXED_HEADER, entry.lang)
    else {
      const found = openInside(dir, `${entry.dir}/index.html`)
      if (found) {
        closeSync(found.fd)
        res.writeHead(302, { Location: `${site.prefix}${entry.dir}/${tail}`, [FIXED_HEADER]: entry.lang }).end()
        return true
      }
    }
  }
  if (path === bare) {
    res.writeHead(302, { Location: site.prefix + tail }).end()
    return true
  }
  for (const at of candidates(path.slice(site.prefix.length))) {
    const found = openInside(dir, at)
    if (found) {
      send(req, res, 200, at, found, at.toLowerCase().endsWith('.html') ? line() : null)
      return true
    }
  }
  const missing = openInside(dir, '404.html')
  if (missing) send(req, res, 404, '404.html', missing, line())
  else {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(req.method === 'HEAD' ? undefined : closed ? NO_BOOK_HTML : NO_DOCS_HTML)
  }
  return true
}

// 문서를 짓지 못한 채 켰을 때의 쪽 (docs/plan/plan-notice-pages.md 5절 · 정할 것 7): 셸 없는 작은 HTML 한 장, 두 언어.
// 스크립트 · 바깥 글꼴 · 그림이 없다 (정책이 막는다 — 모양은 쪽 안의 style 하나). 모양 값은 안내 쪽(@madeleine/shell notice.css)을 숫자로 옮겼다
const BUILD_DOCS = DOCS_EDITION.terms ? 'pnpm site:docs' : 'pnpm build:docs' // 이 저장소의 쓰는 사이트 · 받은 사람의 판
const STYLE = `<style>
:root { color-scheme: light dark; font-family: system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif; line-height: 1.5; }
body { margin: 0; padding: calc(18vh + 16px) 28px 24px; display: flex; justify-content: center; background: Canvas; color: CanvasText; }
main { width: 100%; max-width: 46rem; display: flex; flex-direction: column; gap: 32px; }
section { display: flex; flex-direction: column; gap: 12px; }
h1 { margin: 0; font-size: 1.5rem; font-weight: 600; line-height: 1.3; }
p { margin: 0; opacity: 0.75; line-height: 1.6; }
code { display: block; padding: 8px 12px; border: 1px solid color-mix(in srgb, CanvasText 18%, transparent); border-radius: 6px; font-size: 1rem; }
</style>
`
export const NO_DOCS_HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>문서가 아직 없습니다 · No docs yet</title>
${STYLE}</head>
<body>
<main>
<section lang="ko">
<h1>문서가 아직 없습니다</h1>
<p>앱을 켤 때 문서를 짓지 못했습니다. 앱 폴더에서 이 명령으로 짓고, 이 쪽을 다시 엽니다.</p>
<code>${BUILD_DOCS}</code>
</section>
<section lang="en">
<h1>No docs yet</h1>
<p>The docs were not built when the app started. Build them with this command in the app folder, then reload this page.</p>
<code>${BUILD_DOCS}</code>
</section>
</main>
</body>
</html>
`

// 책의 것: 어느 책인지 적지 않는다 (BK7)
export const NO_BOOK_HTML = NO_DOCS_HTML.replaceAll(BUILD_DOCS, 'pnpm site:docs --book &lt;책&gt;').replace('앱을 켤 때 문서를 짓지 못했습니다. 앱 폴더', '아직 실은 글이 없습니다. 앱 폴더').replace('The docs were not built when the app started. Build', 'Nothing has been loaded yet. Build')

// 열 때 싣는 동안 · 멈췄을 때의 쪽 (fresh.ts). 책 · 장 · 파일의 이름도, 주소도, 오류의 원문도 싣지 않는다. 창 제목도 같다 (BK7 ②)
const notePage = (title: string, body: string) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${STYLE}</head>
<body>
<main>
<section>
<h1>${title}</h1>
${body}
</section>
</main>
</body>
</html>
`
// 다시 읽기: <meta refresh>는 주소에 #절이 있으면 쪽 안의 이동으로 보여 다시 읽지 않는다 (Chromium에서 확인). 이 한 줄만 해시로 연다 — 다른 스크립트도 연결도 안 된다
const AGAIN = 'setTimeout(() => location.reload(), 1000)'
const VERDICT_POLICY = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${createHash('sha256').update(AGAIN).digest('base64')}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
export const verdictHtml = (v: Verdict): string =>
  v.kind === 'wait'
    ? notePage('새 글을 싣는 중', '<p>몇 초 걸립니다. 끝나면 저절로 그 글이 열립니다.</p>\n<script>' + AGAIN + '</script>')
    : notePage('새 글을 싣지 못했습니다', `<p>까닭: ${v.why}</p>\n<p>${v.before === null ? '아직 실은 글이 없습니다.' : `<a href="?before=${v.before}">앞의 글 읽기</a>`}</p>`)

// 책의 앞머리(/docs/books/) 아래면 늘 여기서 답하고 참 — 우리 문서로 흐르지 않는다. 표에 없는 책은 짓지 않은 것과 같은 답이다.
// data: 자료 폴더. 자리는 표에서 온 이름으로만 짓는다 (BK4 ①). key: 책의 열쇠 — 닫혀 있으면 여기서 답이 끝난다 · writing: 원고 폴더 — 원문이 뽑은 뒤에 바뀌었는지 볼 때만 (없으면 보지 않는다) · fresh: 열 때 새로 싣기 (없으면 있는 글만 내준다)
export function answerBooks(sites: readonly BookSite[], data: string, key: BookKey, req: IncomingMessage, res: ServerResponse, writing: string | null = null, fresh: Fresh | null = null): boolean {
  const path = (req.url ?? '/').split(/[?#]/)[0]
  if (path !== BOOKS_PREFIX.slice(0, -1) && !path.startsWith(BOOKS_PREFIX)) return false
  if (key.shut(req, res)) return true // 표 · 302 · 405 · 파일보다 앞 — 닫힌 답으로 책이 있는지 알 수 없다 (BK18-6)
  const opened = sites.find((site) => path.startsWith(site.prefix))
  const verdict = opened && fresh ? fresh(opened, req) : null
  if (opened && verdict) {
    const html = Buffer.from(verdictHtml(verdict))
    res.writeHead(200, { ...CLOSED, 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length, 'Content-Security-Policy': VERDICT_POLICY, 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' })
    res.end(html)
    return true
  }
  for (const site of sites) if (answer(site, join(distOf(data, site), site.id), req, res, null, true, () => (site.edition.draft ? drawnLine({ data, writing, site }) : null))) return true
  return answer({ id: '', prefix: BOOKS_PREFIX, src: '', scope: [] }, null, req, res, null, true)
}

// 개발자 도구가 찾는 파일(DEVTOOLS_PATH): 내주지 않고 빈 404로 답하고 참 (앱 화면으로 넘기지 않는다). 다른 주소면 거짓
export function devtoolsMiss(req: IncomingMessage, res: ServerResponse): boolean {
  if ((req.url ?? '').split('?')[0] !== DEVTOOLS_PATH) return false
  res.writeHead(404, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end()
  return true
}

// 원고 폴더의 자리를 잘못 적었으면 원문의 한 줄만 덜 말한다 — 앱과 우리 문서는 그대로 뜬다
function writingOf(): string | null {
  try {
    return bookPlacesOf().given
  } catch {
    return null
  }
}

// lang: 문서의 시작 언어 (부르는 쪽 apps/core/vite.config.ts가 자료 폴더에서 읽어 준다). 없으면 지금처럼
// site: 이 화면 서버의 사이트. 책의 줄이 있는 판에서만 쓴다 (열쇠의 자리 · 쿠키의 이름)
export function docsSiteServe(dist = DIST, lang: string | null = null, site?: { id: SiteId; web: number }, books: readonly BookSite[] = bookSites()): Plugin {
  const entry = entryOf(lang)
  let shelf: { data: string; key: BookKey; writing: string | null } | null = null
  let fresh: Fresh | null = null
  if (books.length) {
    if (!site) throw new Error('책을 내주려면 사이트를 준다')
    shelf = { data: userDir(), key: bookKey({ dir: keysDirOf(site.id), site: site.id, webPort: site.web }), writing: writingOf() }
  }
  return {
    name: 'docs-server:serve',
    apply: 'serve',
    configurePreviewServer: async ({ middlewares, config }) => {
      for (const site of SITES) if (!existsSync(join(dist, site.id, 'index.html'))) config.logger.info(`[docs] ${site.prefix} 아직 짓지 않았다 → pnpm site:docs`)
      middlewares.use((req, res, next) => {
        if (devtoolsMiss(req, res)) return
        if (shelf && answerBooks(books, shelf.data, shelf.key, req, res, shelf.writing, fresh)) return
        if (!SITES.some((site) => answer(site, join(dist, site.id), req, res, site === SITES[0] ? entry : null))) next()
      })
      // 책을 열 때 새로 싣는 것은 쓰는 사이트에서만. 커밋 검사는 이 저장소에만 있는 파일이라 늦게 부른다 (다른 판에는 책의 줄이 없다)
      if (!shelf?.writing || site?.id !== 'author') return
      try {
        const { checkCommitted } = (await import(new URL('scripts/site-check.mjs', pathToFileURL(`${ROOT}/`)).href)) as { checkCommitted: (root: string, o: { paths: string[] }) => unknown }
        fresh = freshBooks({ data: shelf.data, writing: shelf.writing, committed: (paths) => void checkCommitted(ROOT, { paths }), say: (line) => config.logger.info(`[docs] ${line}`) })
        if (existsSync(dist)) sweepTemp(dist) // 끊긴 짓기가 남긴 원고의 사본 (BK5)
      } catch {
        config.logger.info('[docs] 책을 열 때 새로 싣지 못한다 — 있는 글만 내준다')
      }
    },
  }
}
