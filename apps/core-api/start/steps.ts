// 켤 때의 짓기 두 차례: 화면 → 문서. pnpm start와, 하나씩 짓는 pnpm build:screens · pnpm build:docs가 같은 함수와 같은 지문을 쓴다 — 하나씩 지은 것은 다음 켜기가 건너뛴다.
// 화면을 못 지으면 멈추고, 문서를 못 지으면 앱은 그대로 켠다 (앞의 문서가 있으면 그것을, 없으면 문서 없이)
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DbStop } from '@madeleine/db/db-stop'
import { tilde } from '@madeleine/db/tilde'
import type { startChild } from './child.ts'
import { buildScreen, needOf, printOf } from './screen.ts'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
type Say = (line: string) => void
const CHILD_LIMIT = 3 * 60 * 1000 // 켜기가 화면 다음 차례로 기다리므로 작업실(8분)보다 짧게
const seconds = (t0: number) => `${Math.max(1, Math.round((performance.now() - t0) / 1000))}초`

// 화면. 돌려주는 것: 지었나. 못 지으면 DbStop
export async function screenStep({ port, say, onChild, stopping }: { port: number; say: Say; onChild: (c: ReturnType<typeof startChild> | null) => void; stopping: () => boolean }): Promise<boolean> {
  const print = printOf(ROOT, port)
  const need = needOf(print)
  if (!need) {
    say('  화면: 바뀐 것이 없어 그대로 둔다')
    return false
  }
  say(need === 'first' ? '  화면을 짓는다 (처음 한 번)' : '  화면을 다시 짓는다 (소스가 바뀌었다)')
  const t0 = performance.now()
  try {
    await buildScreen(print, onChild)
  } catch (e) {
    if (stopping()) return false
    throw new DbStop(`화면을 짓지 못했다${need === 'changed' ? '. 앞의 화면은 그대로 두었다' : ''}\n${(e as Error).message}`)
  } finally {
    onChild(null)
  }
  say(`  화면을 지었다 (${seconds(t0)})`)
  return true
}

// 문서가 이 판에 있나: 짓는 프로그램과 안내 글이 둘 다 있을 때만
export const hasDocs = (root = ROOT) => existsSync(join(root, 'apps/docs-server/build.ts')) && existsSync(join(root, 'docs'))

export type DocsResult = 'none' | 'same' | 'built' | 'failed'

// 문서. 짓지 못해도 던지지 않는다 — 까닭은 say로 알린다
export async function docsStep({ say, stopping, root = ROOT }: { say: Say; stopping: () => boolean; root?: string }): Promise<DocsResult> {
  if (!hasDocs(root)) return 'none'
  const { builtKey, filePrint, folderState, liveOf, makeDocs, DIST } = await import('../../docs-server/make.ts')
  const { SITES } = await import('../../docs-server/sites.ts')
  const site = SITES[0]
  if (!existsSync(join(root, site.src))) return 'none' // 안내 글을 지운 판
  const dist = join(root, DIST)
  const had = existsSync(join(liveOf(dist, site), 'index.html'))
  const print = filePrint(root, site)
  if (had && builtKey(dist, site) === print) {
    say('  문서: 바뀐 것이 없어 그대로 둔다')
    return 'same'
  }
  say(had ? '  문서를 다시 짓는다 (글이나 문서 화면이 바뀌었다)' : '  문서를 짓는다 (처음 한 번)')
  const lines: string[] = []
  const t0 = performance.now()
  try {
    const r = await makeDocs({
      mode: 'folder', // 받은 사람의 글은 그 사람의 것 — 커밋과 상관없이 폴더 그대로
      root,
      site,
      dist,
      look: () => {
        const { committed, skip, skipDirs, links, brackets } = folderState(join(root, site.src))
        if (links || brackets) say(`  ${site.src} 안의 ${[links && `고리 ${links}개`, brackets && `대괄호 이름의 글 ${brackets}개`].filter(Boolean).join(' · ')}는 싣지 않는다`)
        return { committed, skip, skipDirs, note: { key: print } }
      },
      // 짓는 사이에 글을 고쳤으면 지은 것은 싣되, 다음 켜기가 다시 짓게 지문을 비운다
      recheck: (plan) => {
        if (filePrint(root, site) !== print) plan.note.key = null
      },
      child: { say: (line, bad) => void (bad && lines.push(tilde(line))), limit: CHILD_LIMIT },
    })
    say(`  문서를 지었다 (글 ${r.pages}편 · ${seconds(t0)})`)
    return 'built'
  } catch (e) {
    if (stopping()) return 'failed'
    // 호출 차례(at …)와 빈 줄 · 색 글자는 걷는다 — 까닭이 든 줄만 30줄까지
    const told = lines.map((l) => l.replace(/\x1b\[\d+m/g, '')).filter((l) => l.trim() && !/^\s+at /.test(l) && !/^\s*(\^|node:internal|triggerUncaughtException)/.test(l))
    const why = [(e as Error).message, ...told].slice(0, 30)
    say(had ? '  문서를 짓지 못했다. 앞의 문서로 켠다' : '  문서를 짓지 못했다. 문서 없이 켠다')
    for (const l of why) say(`    ${tilde(l).slice(0, 200)}`)
    return 'failed'
  }
}

// 지은 문서가 있으면 그 주소 (처음 켠 때의 글이 파일 자리 대신 보인다)
export async function docsAddress(address: string, root = ROOT): Promise<string | undefined> {
  if (!hasDocs(root)) return undefined
  const { liveOf, DIST } = await import('../../docs-server/make.ts')
  const { SITES } = await import('../../docs-server/sites.ts')
  return existsSync(join(liveOf(join(root, DIST), SITES[0]), 'index.html')) ? `${address}${SITES[0].prefix}` : undefined
}
