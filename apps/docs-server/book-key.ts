import { createHash } from 'node:crypto'
import { lstatSync, type Stats } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { browserKey } from '@madeleine/browser-keys'
import { bookCookieOf, bookFile, BRIEF_MS, cookieValues, FILE_MAX, hashOf, KEY_SHAPE, readBook, sameHash, SEAT_MS, type SiteId } from '../core-api/src/gate/key-store.ts'
import { PRODUCT_NAME } from '../../schemas/product.ts'
import { BOOKS_PREFIX } from './sites.ts'

// 책의 열쇠 (이슈 #217, docs/security/security-book-reading.md 6-1절 BK18). 화면 서버(serve.ts)가 책의 앞머리에 온 요청마다 부른다.
// 열쇠 파일을 읽기만 해서 직접 본다. API에 묻지 않는다: 43713에서 답하는 쪽이 진짜 API인지 여기서는 알 수 없다 — API가 꺼진 사이 다른 계정이 그 번호를 잡을 수 있다.
// 쿠키를 주는 것은 API의 POST /api/key/book 하나이고(gate/key.ts), 닫힌 답은 그 길을 한 번 부르는 작은 쪽(여는 쪽) 하나다

const MAX_COOKIES = 4 // 같은 이름의 쿠키가 여럿이면 (다른 포트의 서버가 덮은 것)
const CLOSED_LINE = '[docs] 책을 닫아 두었다: 열쇠 파일을 읽지 못했거나, 권한이 넓거나, 들어온 브라우저가 없다 → API를 켜고 앱에 먼저 들어간다'

// 여는 쪽의 스크립트. '-'는 책의 이름이 될 수 없다 (books.ts NAME)
export const OPENER_SCRIPT = `${BOOKS_PREFIX}-/open.js`
export const GRANT_PATH = '/api/key/book'

// 내 것이고 나만 읽고 쓰나. 고리는 보통 폴더 · 파일이 아니라 여기서 걸린다
const mine = (s: Stats) => s.uid === process.getuid?.() && (s.mode & 0o077) === 0

// 이 쿠키로 열어도 되나 (BK18-5). 파일이 이상하면 던진다 — 오류에는 경로가 들어 있으므로 부르는 쪽이 잡아 버린다
function opens(dir: string, site: SiteId, values: readonly string[], clock: () => number): boolean {
  const file = bookFile(dir, site)
  const [folder, book] = [lstatSync(dir), lstatSync(file)]
  if (!folder.isDirectory() || !mine(folder) || !book.isFile() || !mine(book) || book.size > FILE_MAX) throw new Error('shape')
  const { seats, brief } = readBook(file)
  if (!seats.length && !brief.length) throw new Error('empty') // 깨진 파일도 빈 책으로 읽힌다
  const now = clock() // 파일을 읽은 뒤에 — 그사이 API가 적은 때를 앞날로 보지 않게
  const live = (at: number, ms = SEAT_MS) => at <= now && now - at <= ms // 지난 자리를 지우는 것은 API다. 꺼져 있으면 아무도 지우지 않는다
  const hashes = values.map(hashOf)
  // 짧은 자리는 로그인한 지 12시간까지 (docs/security/security-login.md LG11)
  return [...seats.filter((s) => live(s.used)), ...brief.filter((s) => live(s.made, BRIEF_MS))].some((s) => s.books?.some((p) => live(p.made) && hashes.some((h) => sameHash(h, p.h))))
}

// 여는 쪽에서 도는 것 (BK18-8): 조각 B를 실어 한 번 묻고, 받으면 같은 주소를 한 번만 다시 연다. 글자로 옮겨지므로 밖의 이름을 쓰지 않는다 — 값은 모두 인자로.
// 조각을 지우거나 고치지 않고, 실패해도 저절로 다시 묻지 않는다. 방금 다시 연 쪽인데 또 여기면(파일을 못 읽음 · 가짜 API의 204) 멈춘다
export function openBook({ key, header, grant, mark, shape, again }: { key: string; header: string; grant: string; mark: string; shape: string; again: number }) {
  const say = (id: string) => document.getElementById(id)?.removeAttribute('hidden')
  if (window.location.hostname !== '127.0.0.1') return say('host')
  let piece: string | null = null
  let reopened = false
  try {
    piece = window.localStorage.getItem(key)
    const at = Number(window.sessionStorage.getItem(mark) ?? 0)
    // 새로 온 것(남의 쪽에서 넘어오면 Strict 쿠키가 실리지 않는다)은 다시 연 것이 아니다 — 그때는 다시 묻는다
    reopened = at > 0 && Math.abs(Date.now() - at) < again && ((window.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? 'reload') === 'reload' // 알 수 없으면 다시 연 것으로 — 끝없이 돌지 않게
    window.sessionStorage.removeItem(mark)
  } catch {
    // 저장소를 못 쓰는 브라우저 — 조각이 없는 것과 같다
  }
  if (piece === null || !new RegExp(shape).test(piece)) return say('enter')
  if (reopened) return say('off')
  void fetch(grant, { method: 'POST', headers: { [header]: piece }, redirect: 'error', cache: 'no-store', credentials: 'same-origin' }).then(
    (r) => {
      if (r.status !== 204) return say(r.status === 401 || r.status === 403 ? 'enter' : 'off')
      try {
        window.sessionStorage.setItem(mark, String(Date.now()))
      } catch {
        return say('off') // 적어 두지 못하면 다시 열지 않는다 — 끝없이 돌 수 있다
      }
      window.location.reload()
    },
    () => say('off'),
  )
}
const SCRIPT = Buffer.from(
  `(${openBook.toString()})(${JSON.stringify({ key: browserKey('key'), header: 'x-madeleine-key', grant: GRANT_PATH, mark: browserKey('book-open'), shape: KEY_SHAPE.source, again: 30_000 })})\n`,
)

// 여는 쪽. 책 · 장 · 주소를 적지 않는다 (BK7). 모양은 "문서가 아직 없습니다"(serve.ts NO_DOCS_HTML)와 같은 값
const STYLE = `
:root { color-scheme: light dark; font-family: system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif; line-height: 1.5; }
body { margin: 0; padding: calc(18vh + 16px) 28px 24px; display: flex; justify-content: center; background: Canvas; color: CanvasText; }
main { width: 100%; max-width: 46rem; }
section { display: flex; flex-direction: column; gap: 12px; }
section[hidden] { display: none; }
h1 { margin: 0; font-size: 1.5rem; font-weight: 600; line-height: 1.3; }
p { margin: 0; line-height: 1.6; }
a { color: LinkText; }
`
const LINK = `<p><a href="/">${PRODUCT_NAME} 열기</a></p>`
export const OPENER_HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>열쇠가 필요합니다 · ${PRODUCT_NAME}</title>
<style>${STYLE}</style>
</head>
<body>
<main aria-live="polite">
<section id="enter" hidden>
<h1>먼저 ${PRODUCT_NAME}에 들어갑니다</h1>
<p>이 브라우저는 아직 들어온 적이 없거나, 열쇠가 맞지 않습니다. 들어간 뒤 이 쪽을 새로 고칩니다.</p>
${LINK}
</section>
<section id="off" hidden>
<h1>앱이 켜져 있는지 봅니다</h1>
<p>열쇠를 확인하지 못했습니다. API가 켜져 있는지 보고 이 쪽을 새로 고칩니다.</p>
${LINK}
</section>
<section id="host" hidden>
<h1>127.0.0.1로 엽니다</h1>
<p>localhost로 열면 브라우저가 열쇠를 따로 둡니다. 주소의 localhost를 127.0.0.1로 바꿉니다.</p>
</section>
<noscript><p>이 쪽은 스크립트가 켜져 있어야 열립니다.</p></noscript>
</main>
<script src="${OPENER_SCRIPT}"></script>
</body>
</html>
`

export type BookKey = { shut: (req: IncomingMessage, res: ServerResponse) => boolean }

// dir = 열쇠 폴더. 기본값을 두지 않는다 — 시험이 사용자의 것을 읽지 않게 (BK18-4)
export function bookKey({ dir, site, webPort, now = Date.now, say = (line) => console.log(line) }: { dir: string; site: SiteId; webPort: number; now?: () => number; say?: (line: string) => void }): BookKey {
  if (!dir) throw new Error('책의 열쇠 폴더를 주지 않았다')
  const name = bookCookieOf(webPort)
  let told = false // 까닭이 이어지는 동안 한 줄만
  const pass = (cookie: string | undefined): boolean => {
    const values = cookieValues(cookie, name).filter((v) => KEY_SHAPE.test(v)).slice(0, MAX_COOKIES)
    if (!values.length) return false
    try {
      const ok = opens(dir, site, values, now)
      told = false
      return ok
    } catch {
      if (!told) say(CLOSED_LINE)
      told = true
      return false
    }
  }

  const at = (host: string) => `http://${host}:${webPort}`
  const html = Buffer.from(OPENER_HTML)
  // 그 스크립트 하나와 그 길 하나만 연다. 요청의 Host를 옮기지 않는다
  const policy = [
    "default-src 'none'",
    `script-src ${at('127.0.0.1')}${OPENER_SCRIPT} ${at('localhost')}${OPENER_SCRIPT}`,
    `style-src 'sha256-${createHash('sha256').update(STYLE).digest('base64')}'`,
    `connect-src ${at('127.0.0.1')}${GRANT_PATH}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
  const send = (req: IncomingMessage, res: ServerResponse, status: number, type: string, body: Buffer) => {
    res.writeHead(status, {
      'Content-Type': `${type}; charset=utf-8`,
      'Content-Length': body.length,
      'Content-Security-Policy': policy,
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
    })
    res.end(req.method === 'HEAD' ? undefined : body)
    return true
  }

  return {
    // 답하고 참 = 여기서 끝났다 (여는 쪽이나 그 스크립트). 거짓 = 열렸다, 아무것도 보내지 않았다
    shut(req, res) {
      if ((req.method === 'GET' || req.method === 'HEAD') && (req.url ?? '').split(/[?#]/)[0] === OPENER_SCRIPT) return send(req, res, 200, 'text/javascript', SCRIPT)
      return pass(req.headers.cookie) ? false : send(req, res, 401, 'text/html', html)
    },
  }
}
