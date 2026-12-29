// /docs/ = 이 컴퓨터에 있는 문서 묶음의 목록 (docs/spec/spec-public-docs.md 8절). 우리 글이 이름을 가진 판(place.ts)에서만 여기까지 온다.
// 개발 서버(mount.ts)와 지은 것을 내주는 서버(serve.ts)가 함께 쓴다. 요청에서 온 글은 쪽에도 넘기는 주소의 앞부분에도 싣지 않는다
import type { IncomingMessage, ServerResponse } from 'node:http'
import { PRODUCT_NAME } from '../../schemas/product.ts'
import { DOCS_EDITION, type DocsLocale } from './edition.ts'
import { GUIDE, MOVED } from './place.ts'
import { DOCS_ROOT, policyOf, SITES, type DocsSite } from './sites.ts'

// 셸 없는 작은 쪽의 모양. 스크립트 · 바깥 글꼴 · 그림이 없다 (정책이 막는다 — 모양은 쪽 안의 style 하나). 모양 값은 안내 쪽(@madeleine/shell notice.css)을 숫자로 옮겼다
export const STYLE = `<style>
:root { color-scheme: light dark; font-family: system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif; line-height: 1.5; }
body { margin: 0; padding: calc(18vh + 16px) 28px 24px; display: flex; justify-content: center; background: Canvas; color: CanvasText; }
main { width: 100%; max-width: 46rem; display: flex; flex-direction: column; gap: 32px; }
section { display: flex; flex-direction: column; gap: 12px; }
h1 { margin: 0; font-size: 1.5rem; font-weight: 600; line-height: 1.3; }
p { margin: 0; opacity: 0.75; line-height: 1.6; }
code { display: block; padding: 8px 12px; border: 1px solid color-mix(in srgb, CanvasText 18%, transparent); border-radius: 6px; font-size: 1rem; }
</style>
`
// 목록에만 더하는 모양
const LIST_STYLE = `<style>
a { color: inherit; text-underline-offset: 3px; }
a:focus-visible { outline: 2px solid light-dark(#2f5bd3, #7c9cff); outline-offset: 2px; border-radius: 2px; }
main > p a { display: inline-block; padding: 4px 0; }
ul { margin: 0; padding: 0; list-style: none; border-top: 1px solid color-mix(in srgb, CanvasText 18%, transparent); }
li { padding: 14px 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; border-bottom: 1px solid color-mix(in srgb, CanvasText 18%, transparent); }
li > :first-child { font-size: 1.125rem; font-weight: 600; }
li > p { flex: 1 1 14rem; }
</style>
`

const WORDS = {
  ko: { lang: 'ko', title: '문서', about: '이 컴퓨터에 있는 문서입니다.', none: '아직 지은 문서가 없습니다. 앱 폴더에서 이 명령으로 짓고, 이 쪽을 다시 엽니다.', missing: '없는 문서입니다', why: '주소가 바뀌었거나 없는 문서입니다.', list: '문서 목록', home: `${PRODUCT_NAME} 홈` },
  en: { lang: 'en', title: 'Docs', about: 'The docs on this computer.', none: 'No docs are built yet. Build them with this command in the app folder, then reload this page.', missing: 'Page not found', why: 'The address may have changed, or there is no such page.', list: 'All docs', home: `${PRODUCT_NAME} home` },
} as const
type Lang = keyof typeof WORDS

// 목록의 한 줄: 묶음 하나. 언어마다 이름과 들어가는 자리가 있고, 첫 언어가 기본이다
export type Bundle = { faces: readonly { lang: string; label: string; to: string; name: string; about: string }[] }
export const guideBundle = (site: DocsSite, locales: readonly DocsLocale[] = DOCS_EDITION.locales): Bundle => ({
  faces: locales.map((l) => ({ lang: l.lang, label: l.label, to: `${site.prefix}${l.dir && `${l.dir}/`}`, name: `${PRODUCT_NAME} ${l.words.docs}`, about: l.words.description.replaceAll('{name}', PRODUCT_NAME) })),
})

const text = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const page = (lang: Lang, title: string, body: string) => `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ${PRODUCT_NAME}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
${STYLE}${LIST_STYLE}</head>
<body>
<main>
${body}
</main>
</body>
</html>
`
export function shelfHtml(bundles: readonly Bundle[], lang: Lang): string {
  const w = WORDS[lang]
  const rows = bundles.map(({ faces }) => {
    const face = faces.find((f) => f.lang.startsWith(lang)) ?? faces[0]
    const others = faces.filter((f) => f !== face).map((f) => `\n<a href="${text(f.to)}" lang="${f.lang}" hreflang="${f.lang}">${text(f.label)}</a>`)
    return `<li>\n<a href="${text(face.to)}" lang="${face.lang}">${text(face.name)}</a>\n<p lang="${face.lang}">${text(face.about)}</p>${others.join('')}\n</li>`
  })
  return page(lang, w.title, `<section>\n<h1>${w.title}</h1>\n<p>${rows.length ? w.about : w.none}</p>\n${rows.length ? `<ul>\n${rows.join('\n')}\n</ul>` : '<code>pnpm build:docs</code>'}\n</section>\n<p><a href="/">${w.home}</a></p>`)
}
const missingHtml = (lang: Lang) => page(lang, WORDS[lang].missing, `<section>\n<h1>${WORDS[lang].missing}</h1>\n<p>${WORDS[lang].why}</p>\n</section>\n<p><a href="${DOCS_ROOT}">${WORDS[lang].list}</a> · <a href="/">${WORDS[lang].home}</a></p>`)

// 옛 주소 → 새 주소 (/docs/ 뒤의 자리로 찾는다). 우리가 아는 이름만 표에 있고, 보내는 자리도 표의 값이다 — 바깥으로 새는 넘김이 없다
export function movesOf(site: DocsSite = SITES[0], names: readonly string[] = MOVED, locales: readonly Pick<DocsLocale, 'dir'>[] = DOCS_EDITION.locales): ReadonlyMap<string, string> {
  const moves = new Map<string, string>()
  for (const { dir } of locales) {
    const at = dir && `${dir}/`
    for (const name of names) for (const old of [name, `${name}.html`]) moves.set(`${at}${old}`, `${site.prefix}${at}${name}`)
    if (dir) for (const old of [dir, at, `${at}index`, `${at}index.html`]) moves.set(old, `${site.prefix}${at}`)
  }
  return moves
}
const MOVES = GUIDE ? movesOf() : new Map<string, string>()

// 브라우저가 가장 바라는 언어가 한국어면 한국어, 아니면 영어 (앱의 문서 단추와 같은 규칙 — 첫 언어만 본다)
const wants = (req: IncomingMessage): Lang => (/^\s*ko\b/i.test(req.headers['accept-language'] ?? '') ? 'ko' : 'en')

// /docs 아래면 답하고 참, 아니면 손대지 않고 거짓. 우리 글의 앞머리(sites.ts)는 부르는 쪽이 먼저 답한다.
// built: 지은 문서가 있나 (없는 묶음은 줄이 없다) · lang: 받은 사람이 정한 시작 언어 ('ko' · 'en')
export function answerShelf(req: IncomingMessage, res: ServerResponse, { built = () => true, lang = null }: { built?: (site: DocsSite) => boolean; lang?: string | null } = {}): boolean {
  const [path, query] = (req.url ?? '/').split('#')[0].split(/\?(.*)/s, 2)
  const bare = DOCS_ROOT.slice(0, -1)
  if (path !== bare && !path.startsWith(DOCS_ROOT)) return false
  res.setHeader('Content-Security-Policy', policyOf(SITES[0], req.headers.host ? `http://${req.headers.host}` : null))
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Vary', 'Accept-Language')
  const say = (status: number, type: string, body: string) => {
    res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Content-Length': Buffer.byteLength(body) })
    res.end(req.method === 'HEAD' ? undefined : body)
    return true
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return say(405, 'text/plain', '읽기만 된다')
  }
  const rest = path === bare ? null : path.slice(DOCS_ROOT.length)
  const to = rest === null || rest === 'index' || rest === 'index.html' ? DOCS_ROOT : MOVES.get(rest)
  if (to) {
    res.writeHead(302, { Location: query ? `${to}?${query}` : to }).end() // #절은 브라우저가 새 주소에 이어 붙인다
    return true
  }
  const shown: Lang = lang === 'ko' || lang === 'en' ? lang : wants(req)
  if (rest) return say(404, 'text/html', missingHtml(shown))
  return say(200, 'text/html', shelfHtml(SITES.filter(built).map((site) => guideBundle(site)), shown))
}
