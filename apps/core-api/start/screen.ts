// 내줄 화면을 지어 둔다: 없거나 소스가 바뀌었으면 다른 폴더에 다 지은 뒤 폴더째 갈아 끼운다. 실패하면 앞의 것이 그대로다
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { moveDir, removeAll } from '@madeleine/db/file-moves'
import { markBuild } from '../src/api-behind.ts'
import { startChild } from './child.ts'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const DIST = join(ROOT, 'apps/core/dist')
export const SCREEN = join(DIST, 'start')
const PRINT = 'source-print.txt' // 지은 폴더 안에 둔다 — 화면과 지문이 함께 바뀐다
const BUILD = fileURLToPath(new URL('./build.ts', import.meta.url))

// 소스의 지문. 화면에 드는 것만 고르지 않고 시험 · 지은 것 말고는 다 본다 — 빠뜨려 낡은 화면을 내주는 것보다 한 번 더 짓는 것이 낫다.
// git은 쓰지 않는다: 압축으로 받은 사람에게는 없다
const SKIP = new Set(['node_modules', 'dist', 'out', 'test', 'tests'])
export function printOf(root: string, port: number): string {
  const h = createHash('sha256').update(`${port}\0`)
  const walk = (at: string) => {
    for (const e of readdirSync(join(root, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (SKIP.has(e.name) || e.name.startsWith('.') || e.name.endsWith('.tsbuildinfo')) continue
      const p = `${at}/${e.name}`
      if (e.isDirectory()) walk(p)
      else if (e.isFile()) h.update(`${p}\0`).update(readFileSync(join(root, p))).update('\0')
    }
  }
  for (const top of ['apps', 'packages', 'schemas']) walk(top)
  if (existsSync(join(root, 'pnpm-lock.yaml'))) h.update(readFileSync(join(root, 'pnpm-lock.yaml')))
  return h.digest('hex')
}

// first = 처음 · changed = 소스가 바뀜 · null = 지을 것이 없다
export function needOf(print: string, screen = SCREEN): 'first' | 'changed' | null {
  if (!existsSync(join(screen, 'index.html'))) return 'first'
  try {
    return readFileSync(join(screen, PRINT), 'utf8') === print ? null : 'changed'
  } catch {
    return 'changed'
  }
}

// 다 지은 next를 제자리로. 이름을 두 번 바꾸는 사이에는 화면이 제자리에 없으므로, 끄는 쪽은 whenSwapped를 기다린다 (Windows에서는 몇 초 걸릴 수 있다)
let swapping: Promise<void> = Promise.resolve()
export const whenSwapped = () => swapping.catch(() => undefined) // 실패는 부른 쪽이 받는다
export const swapIn = (next: string, screen: string, print: string, move: (from: string, to: string) => Promise<void> = moveDir) => (swapping = swapAll(next, screen, print, move)) // move는 시험이 바꿔 끼운다

async function swapAll(next: string, screen: string, print: string, move: (from: string, to: string) => Promise<void>) {
  if (!existsSync(join(next, 'index.html'))) throw new Error('지은 화면에 index.html이 없다')
  writeFileSync(join(next, PRINT), print)
  const old = `${next}-old`
  const had = lstatSync(screen, { throwIfNoEntry: false }) !== undefined
  if (had) await move(screen, old)
  try {
    await move(next, screen)
  } catch (e) {
    if (had) await move(old, screen)
    throw e
  }
  if (had) removeAll(old)
}

// onChild = 도는 자식을 부르는 쪽이 쥔다 (끄라는 말을 받으면 끝내게)
export async function buildScreen(print: string, onChild: (c: ReturnType<typeof startChild>) => void): Promise<void> {
  mkdirSync(DIST, { recursive: true })
  for (const d of readdirSync(DIST)) if (d.startsWith('start-next-') && Date.now() - statSync(join(DIST, d)).mtimeMs > 3_600_000) removeAll(join(DIST, d)) // 중간에 끊긴 것
  const next = join(DIST, `start-next-${randomBytes(6).toString('hex')}`)
  const clean = () => removeAll(next)
  process.once('exit', clean) // 짓는 중에 끄면 아래의 finally까지 가지 못한다
  const lines: string[] = []
  const marked = markBuild(SCREEN) // API가 뒤처졌는지 견줄 표시 (docs/spec/spec-api-behind.md)
  try {
    const child = startChild(BUILD, [next], { env: { NODE_ENV: 'production' }, say: (line) => void lines.push(line) }) // 개발 값이 남아 있으면 개발 화면이 묶음에 든다
    onChild(child)
    const code = await new Promise((done) => child.once('close', done))
    if (code !== 0) throw new Error(lines.slice(0, 30).join('\n') || '까닭 모름')
    await swapIn(next, SCREEN, print)
    marked()
  } finally {
    clean()
    process.off('exit', clean)
  }
}
