// 문서 사이트 하나를 짓는 자식 프로세스. 부르는 것은 scripts/site-docs.mjs뿐이고, 부모가 만든 새 폴더에만 쓴다 — 갈아 끼우기는 부모가 한다 (docs/security/security-docs-on-site.md DS9).
// 사이트마다 프로세스가 따로인 까닭: 프로그램의 마크다운 해석기 · 쪽 목록이 프로세스에 하나라 둘째 사이트가 첫 사이트의 규칙으로 그려진다 (docs/plan/plan-one-docs.md 4-2절)
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 새 폴더의 order.json: 글의 자리 · 뺄 글 · 커밋된 파일의 목록 (명령 줄에 파일 이름을 늘어놓지 않는다)
const next = process.argv[2]
if (!next) throw new Error('쓰는 법: node build.ts <새 폴더>')
globalThis.__DOCS_BUILD__ = JSON.parse(readFileSync(join(next, 'order.json'), 'utf8'))

const { build } = await import('vitepress-react')
await build(fileURLToPath(new URL('.', import.meta.url)), {
  // 임시 자리까지 이 빌드의 폴더 안에: 함께 도는 빌드와 섞이지 않는다 (이 앱 폴더 아래라 react를 그대로 찾는다)
  onAfterConfigResolve: (config) => {
    Object.assign(config, { outDir: join(next, 'out'), tempDir: join(next, 'temp'), cacheDir: join(next, 'cache') })
  },
})
