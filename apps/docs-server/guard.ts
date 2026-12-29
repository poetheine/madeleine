import { realpathSync } from 'node:fs'
import { extname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import type { MarkdownRenderer } from 'vitepress-react'

// 개발 서버가 파일 주소(<앞머리>@fs/…)로 내주는 자리. 두 곳이 이것을 쓴다: 프로그램의 허락 목록(.vitepress-react/config.ts)과 그 앞의 검사(mount.ts).
// 이 앱은 폴더째가 아니라 테마가 쓰는 것만 적는다 — dist/에는 지은 결과와 짓는 동안의 책의 글이 있다 (docs/security/security-book-reading.md BK3)
const REPO = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '')
export const FS_ALLOW: readonly string[] = [
  join(REPO, 'docs'), // 글
  join(REPO, 'apps/docs-server/.vitepress-react'), // 테마 · 미리 묶기 자리
  join(REPO, 'apps/docs-server/cover.ts'),
  join(REPO, 'apps/docs-server/sites.ts'),
  join(REPO, 'apps/docs-server/place.ts'),
  join(REPO, 'packages'), // 셸 · 리간드
  join(REPO, 'node_modules'), // 프로그램의 런타임 · react
]
export const fsAllowed = (file: string) => FS_ALLOW.some((p) => file === p || file.startsWith(`${p}${sep}`))

// 글은 코드가 되지 않는다 (docs/security/security-docs-on-site.md DS1 · DS2).
// 이 프로그램은 html: false여도 줄 맨 앞의 <script> 덩이와 `::: react` 상자를 쪽의 코드로 만들고, 그 코드는 짓는 동안 이 컴퓨터에서도 돈다.
// 규칙을 이름으로 끄는 방법은 쓰지 않는다: 해석기 하나가 두 곳에서 동시에 차려져 같은 규칙이 두 벌 걸리고, 하나만 꺼진다.
// → 그린 뒤에 코드가 된 덩이가 하나라도 있으면 파일 이름을 알리고 멈춘다

const refuse = () => {
  throw new Error('글 머리의 코드(---js)는 돌리지 않는다')
}
// 글 머리 읽개(gray-matter)의 코드 엔진을 던지는 것으로. 대문자로 적어도 이 둘로 온다
export const FRONTMATTER = { grayMatterOptions: { engines: { js: { parse: refuse }, javascript: { parse: refuse } } } }

type Blocks = { scripts?: unknown[]; script?: unknown; scriptSetup?: unknown; styles?: unknown[]; customBlocks?: unknown[] }
type Env = { path?: string; relativePath?: string; sfcBlocks?: Blocks; jsxStore?: unknown[] }

// 그린 결과에 코드가 된 덩이의 이름. 없으면 null
export function codeIn(env: Env): string | null {
  const s = env.sfcBlocks ?? {}
  if (s.scripts?.length || s.script || s.scriptSetup) return '<script> 덩이'
  if (s.styles?.length || s.customBlocks?.length) return '<style> 같은 덩이'
  return env.jsxStore?.length ? '코드로 읽힌 꺾쇠나 상자' : null
}

type Render = (src: string, env?: Env) => unknown
export function textOnly(md: MarkdownRenderer) {
  const target = md as unknown as { render: Render; renderAsync: Render }
  const check = (env: Env) => {
    const found = codeIn(env)
    if (found) throw new Error(`${env.relativePath ?? env.path ?? '글'}: ${found}가 있다 — 글은 코드가 되지 않는다 (백틱이나 코드 상자로 감싼다)`)
  }
  const { render, renderAsync } = { render: target.render.bind(md), renderAsync: target.renderAsync.bind(md) }
  target.render = (src, env = {}) => {
    const html = render(src, env)
    check(env)
    return html
  }
  target.renderAsync = async (src, env = {}) => {
    const html = await renderAsync(src, env)
    check(env)
    return html
  }
}

const IMAGE = /^\.(svg|png|jpe?g|webp|gif|ico)$/i
const inside = (dir: string, file: string) => {
  const rel = relative(dir, file)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

// 글이 부르는 파일은 글 폴더 안의 그림뿐 (DS7 ⑤). 고리(심볼릭 링크)를 푼 실제 자리로 본다. allowed = 커밋된 글과 그림 (없으면 자리만 본다 — 개발 서버)
export function imagesInside(srcDir: string, allowed?: ReadonlySet<string>): Plugin {
  const root = realpathSync(srcDir)
  return {
    name: 'docs-server:images-inside',
    enforce: 'pre',
    apply: 'build',
    async resolveId(id, importer, options) {
      const from = importer?.replace(/[?#].*$/, '')
      if (!from?.endsWith('.md') || !inside(srcDir, from) || /^(react|react-dom)(\/|$)/.test(id) || id.startsWith('\0')) return null
      const found = await this.resolve(id, importer, { ...options, skipSelf: true })
      const file = found?.id.replace(/[?#].*$/, '')
      if (!file || !isAbsolute(file)) return found // 프로그램의 가상 조각
      let real: string
      try {
        real = realpathSync(file)
      } catch {
        return found
      }
      const at = relative(srcDir, from)
      if (!inside(root, real) || !IMAGE.test(extname(real))) throw new Error(`${at}: 글 폴더 밖의 파일이나 그림이 아닌 것을 부른다`)
      // 커밋 목록은 git의 꼴(/)이다. Windows의 relative는 \로 나눈다
      if (allowed && !allowed.has(relative(root, real).split(sep).join('/'))) throw new Error(`${at}: 커밋하지 않은 그림을 부른다`)
      return found
    },
  }
}
