// embedded-db.test.ts · embedded-db-change.test.ts가 함께 쓰는 자리: 임시 폴더 · 처음 만든 DB와 그 사본 · 다른 프로그램. 파일마다 제 임시 폴더를 쓴다
import { spawn, type ChildProcess } from 'node:child_process'
import { cpSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll } from 'vitest'
import { lockDir } from '../../../packages/db/src/dir-lock.ts'
import { openEmbedded } from '../../../packages/db/src/embedded.ts'
import { labels } from '../../../packages/db/src/tables/index'

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
export const MIGRATIONS = join(ROOT, 'packages/db/migrations')
export const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'embedded-db-')))
export const SECRET = 'canary-q7z'
export const posix = process.platform !== 'win32'
export const modeOf = (p: string) => (statSync(p).mode & 0o777).toString(8)
export const quiet = { say: () => undefined }
export const children = new Set<ChildProcess>()
afterAll(() => {
  for (const c of children) c.kill('SIGKILL')
  rmSync(TMP, { recursive: true, force: true })
}, 60_000) // 폴더가 많아, 다른 시험과 함께 돌면 지우는 데 10초를 넘긴다

// 던진 것을 돌려준다. 안 던지면 실패
export const thrown = async (go: () => unknown): Promise<Error> => {
  try {
    await go()
  } catch (e) {
    return e as Error
  }
  throw new Error('던지지 않았다')
}
export const names = async (db: Awaited<ReturnType<typeof openEmbedded>>['db']) => (await db.select({ name: labels.name }).from(labels)).map((r) => r.name)
export const add = (db: Awaited<ReturnType<typeof openEmbedded>>['db'], name: string) => db.insert(labels).values({ name, nameKey: name })

// 만들기는 몇 초라 하나만 만들고 나머지는 그 사본으로
export const made = join(TMP, 'made', 'db')
let n = 0
export const copy = () => {
  const dir = join(TMP, `copy-${++n}`, 'db')
  cpSync(made, dir, { recursive: true })
  return dir
}

// 잠금이 풀릴 때까지 (길어도 10초)
export async function free(dir: string) {
  for (let i = 0; ; i++) {
    try {
      return lockDir(dir)()
    } catch (e) {
      if (i > 500) throw e
      await new Promise((r) => setTimeout(r, 20))
    }
  }
}

// 다른 프로그램을 띄우고 첫 줄을 기다린다
export function child(job: string, dir: string, ...more: string[]) {
  const c = spawn(process.execPath, ['--no-warnings', join(ROOT, 'apps/core/test/embedded-child.mjs'), job, dir, ...more], { stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(c)
  const lines: string[] = []
  let rest = ''
  let err = ''
  c.stderr.on('data', (d: Buffer) => void (err += d))
  const first = new Promise<string>((done, fail) => {
    c.stdout.on('data', (d: Buffer) => {
      const parts = (rest + d).split('\n')
      rest = parts.pop()!
      lines.push(...parts)
      if (lines.length) done(lines[0])
    })
    c.on('close', () => fail(new Error(`첫 줄 없이 끝났다 ${err}`)))
  })
  const kill = () =>
    new Promise<void>((done) => {
      if (c.exitCode !== null || c.signalCode !== null) return done()
      c.once('close', () => done())
      c.kill('SIGKILL')
    })
  const done = new Promise<number | string | null>((ok) => c.once('close', (code, signal) => ok(code ?? signal)))
  const line = async (text: string) => {
    while (!lines.includes(text)) {
      if (c.exitCode !== null) throw new Error(`"${text}" 없이 끝났다 ${err}`)
      await new Promise((r) => setTimeout(r, 5))
    }
  }
  return { pid: c.pid!, lines, first, kill, done, line, signal: (s: NodeJS.Signals) => c.kill(s), err: () => err }
}
