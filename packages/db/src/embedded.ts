// 내장 DB: 앱 안에서 도는 PostgreSQL (PGlite). 명세: docs/spec/spec-embedded-db.md · 지킬 것: docs/security/security-embedded-db.md
// 자리는 폴더 하나이고 곁에 생기는 것: <폴더>.lock · .lock.pid(한 번에 한 프로그램) · <폴더>-backups(마이그레이션 앞의 백업) · <폴더>.unfinished(처음 만드는 동안만) · 되돌리기가 만드는 것은 restore.ts
// 접속이 하나다 — 트랜잭션 안에서 바깥의 db를 부르면 영영 기다린다 (tx만 쓴다)
import { PGlite, type PGliteInterface, type Transaction } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { spawn } from 'node:child_process'
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lockBackupFile, prepareBackupDir } from '../scripts/backup-perms.ts'
import type { Db } from './client.ts'
import { DbStop, stopOf } from './db-stop.ts'
import { lockDir, lockFiles } from './dir-lock.ts'
import { moveDir, removeAll } from './file-moves.ts'
import * as schema from './schema.ts'
import { tilde } from './tilde.ts'

export const MIGRATIONS = fileURLToPath(new URL('../migrations', import.meta.url))
const PG_MAJOR = '19' // PGlite 0.6의 PostgreSQL. 판을 올리면 함께 고친다 (embedded-db.test.ts가 견준다)
const BACKUPS = 3 // 마이그레이션 셋의 앞 모습까지
// 우리가 만든 폴더라는 표지. 이것이 없으면 PG_VERSION이 있어도 열지 않는다 — 진짜 PostgreSQL의 자료일 수 있다
export const MARK = 'embedded-db.txt'
export const MARK_TEXT = '앱의 내장 DB가 든 폴더다. 앱이 켜져 있을 때 열거나 복사하지 않고, 안의 파일을 고치지 않는다.\n'

export const kindAt = (p: string) => lstatSync(p, { throwIfNoEntry: false })

// 마이그레이션이 이름으로 부르는 계정 둘 (들어올 수는 없다). 표의 주인도 PostgreSQL에서와 같게 neurolens로 만든다
const ROLES = `create role neurolens nologin; create role code nologin;
  grant create on database postgres to neurolens;
  create schema writer authorization neurolens; grant usage on schema writer to code`
// PGlite의 기본은 슈퍼유저다. 내려오면 파일을 읽고 쓰는 SQL이 막힌다 — 되돌아갈 수 있어 문은 아니고 실수를 막는 것이다
const STEP_DOWN = 'set role neurolens'

// 빈 DB에 계정 · 이름 공간까지. 표는 마이그레이션이 만든다 (시험도 이것으로 시작한다)
export async function addRoles(pg: PGliteInterface) {
  await pg.exec(ROLES)
  await pg.exec(STEP_DOWN)
}

// drizzle의 execute()는 PostgreSQL에서 줄의 배열을, PGlite에서 { rows }를 준다. 줄의 배열에 나머지를 숨겨 달아 둘 다로 읽히게 한다
type Client = Pick<Transaction, 'query'> & Partial<Pick<PGliteInterface, 'transaction'>>
const sameShape = (c: Client): PGlite =>
  ({
    query: async (...args: Parameters<Transaction['query']>) => {
      const { rows, fields, affectedRows } = await c.query(...args)
      return Object.defineProperties(rows, { rows: { value: rows }, fields: { value: fields }, affectedRows: { value: affectedRows } })
    },
    transaction: (run: (tx: PGlite) => Promise<unknown>) => c.transaction!((tx) => run(sameShape(tx))),
  }) as unknown as PGlite

const drizzleOf = (pg: PGliteInterface) => drizzle({ client: sameShape(pg), schema })
// 부르는 쪽은 어느 DB인지 모른다 — 형도 PostgreSQL의 것으로 준다
export const dbOf = (pg: PGliteInterface) => drizzleOf(pg) as unknown as Db

// ── 마이그레이션 ── 무엇이 새것인지는 drizzle과 같은 규칙으로 본다: 마지막에 돌린 것의 때보다 뒤의 것
export async function nextOf(pg: PGliteInterface, migrations: string): Promise<string | undefined> {
  const { entries } = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as { entries: { tag: string; when: number }[] }
  const { rows } = await pg.query<{ at: string }>('select created_at::text as at from drizzle.__drizzle_migrations order by created_at desc limit 1')
  const last = rows.length ? Number(rows[0].at) : -1
  // 우리가 모르는 마이그레이션까지 돌린 자료다. 그대로 열면 없는 표 · 칸을 모르는 채 쓴다 (docs/security/security-public-start.md ST11)
  if (last > Math.max(...entries.map((e) => e.when))) throw new DbStop('내장 DB의 자료를 더 새 판이 만들었다. 이 판으로는 켜지 않는다 → 새 판을 받아 켠다. 자료는 그대로다')
  return entries.find((e) => e.when > last)?.tag
}
// drizzle이 한 트랜잭션으로 묶어, 중간에 실패하면 모두 되돌아간다
const runMigrations = (pg: PGliteInterface, migrations: string) => migrate(drizzleOf(pg), { migrationsFolder: migrations })

// 우리가 지은 이름의 백업. 오래된 것부터 (이름이 때로 시작한다)
export const BACKUP_NAME = /^\d{4}-\d\d-\d\dT[\d-]+Z-before-(.+)\.tar\.gz$/
export const backupsIn = (to: string) =>
  kindAt(to)?.isDirectory()
    ? readdirSync(to, { withFileTypes: true })
        .filter((f) => f.isFile() && BACKUP_NAME.test(f.name))
        .map((f) => f.name)
        .sort()
    : []

// 남길 것: 마이그레이션 셋의 것만, 마이그레이션마다 맨 처음 것과 마지막 것. 같은 마이그레이션 앞에서 여러 번 백업하는 때는 둘이다 —
// 거듭 실패해 다시 켤 때(다른 백업이 밀려나지 않게 한다), 자료가 바뀌거나 사라진 채 다시 지나갈 때(맨 처음 것이 진짜 자료일 수 있다)
function extraOf(names: string[]): string[] {
  const groups = new Map<string, string[]>()
  for (const name of names) {
    const tag = BACKUP_NAME.exec(name)![1]
    groups.set(tag, [...(groups.get(tag) ?? []), name])
  }
  const kept = [...groups.values()].sort((a, b) => (a.at(-1)! < b.at(-1)! ? 1 : -1)).slice(0, BACKUPS)
  const keep = new Set(kept.flatMap((g) => [g[0], g.at(-1)!]))
  return names.filter((name) => !keep.has(name))
}

// 앞 모습을 파일 하나로 (E9). 다 쓴 뒤에 이름을 주고, 오래된 것은 그 뒤에 지운다
async function backup(pg: PGliteInterface, dir: string, next: string): Promise<string> {
  const to = `${dir}-backups`
  prepareBackupDir(to)
  const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-before-${next}.tar.gz`
  const part = join(to, 'writing.part')
  rmSync(part, { force: true })
  const bytes = new Uint8Array(await (await pg.dumpDataDir('gzip')).arrayBuffer())
  if (!bytes.length) throw new DbStop('내장 DB의 백업이 비어 있어 켜지 않는다')
  writeFileSync(part, bytes, { mode: 0o600, flag: 'wx', flush: true })
  lockBackupFile(part)
  renameSync(part, join(to, name))
  for (const f of extraOf(backupsIn(to))) rmSync(join(to, f), { force: true })
  return join(to, name)
}

// ── 열기 ──
const isFile = (p: string) => kindAt(p)?.isFile() ?? false

// 열기 전에 알아본다: 비었나 · 우리가 만들었고 열 수 있는 자료인가. 아니면 권한도 바꾸지 않고 멈춘다
export function lookAt(dir: string): 'empty' | 'ours' {
  const there = kindAt(dir)
  if (!there) return 'empty'
  if (!there.isDirectory()) throw new DbStop(`내장 DB의 자리가 폴더가 아니다: ${dir}`)
  if (!readdirSync(dir).length) return 'empty'
  if (!isFile(join(dir, MARK)) || !isFile(join(dir, 'PG_VERSION'))) throw new DbStop(`내장 DB의 자리에 다른 자료가 있다: ${dir} → 없는 폴더나 빈 폴더를 준다. 건드리지 않았다`)
  const major = readFileSync(join(dir, 'PG_VERSION'), 'utf8').trim()
  if (major !== PG_MAJOR) throw new DbStop(`내장 DB의 자료가 다른 판의 것이다 (자료는 PostgreSQL ${major.slice(0, 10)}, 이 프로그램은 ${PG_MAJOR}): ${dir} → 이 자료를 만든 판으로 켠다. 건드리지 않았다`)
  return 'ours'
}

// 되돌리기 앞의 자료. restore.ts가 지우지 않고 이 이름으로 남긴다
export const KEPT = '.before-restore-'
// 자료가 제자리에 없을 때 알려 줄 한 줄. 남은 것이 없으면 null
export function keptNote(dir: string): string | null {
  const up = dirname(dir)
  if (!kindAt(up) || (kindAt(dir) && readdirSync(dir).length)) return null
  const last = readdirSync(up, { withFileTypes: true })
    .filter((f) => f.isDirectory() && f.name.startsWith(basename(dir) + KEPT))
    .map((f) => f.name)
    .sort()
    .at(-1)
  return last ? `되돌리기 앞의 자료: ${join(up, last)} → 이 폴더의 이름을 ${basename(dir)}로 바꾸면 돌아온다` : null
}

// 자료는 없는데 백업이 있다 = 자료가 사라졌거나 옮겨졌거나, 되돌리다 끊겼다. 빈 DB로 켜면 사라진 것을 모른 채 새로 쌓인다
function stopIfLost(dir: string, restore: string) {
  const to = `${dir}-backups`
  if (!backupsIn(to).length) return
  const kept = keptNote(dir)
  throw new DbStop(`내장 DB의 자료가 없는데 백업은 있다. 새로 만들지 않고 멈췄다.
  자료가 있던 자리: ${dir}
  백업: ${to}${kept ? `\n  ${kept}` : ''}
  자료 폴더를 옮겼으면: 제자리로 되돌린다
  백업에서 되돌리려면: ${restore}
  처음부터 시작하려면: 백업 폴더의 이름을 바꾼 뒤 다시 켠다`)
}

// 만들다 만 폴더 지우기. 표지는 맨 나중에 — 지우다 끊겨도 다음에 우리 것으로 알아본다
export function removeHalf(half: string) {
  if (!kindAt(half)) return
  for (const f of readdirSync(half)) if (f !== MARK) removeAll(join(half, f))
  rmSync(join(half, MARK), { force: true })
  rmdirSync(half)
}

// 곁의 폴더를 표지와 함께 새로 연다 (처음 만들 때 · 되돌릴 때). 남의 것이 있으면 멈춘다
export function freshBeside(half: string) {
  if (kindAt(half) && readdirSync(half).length && !isFile(join(half, MARK))) throw new DbStop(`잠깐 쓸 자리에 다른 자료가 있다: ${half}. 건드리지 않았다`)
  removeHalf(half)
  prepareBackupDir(half)
  writeFileSync(join(half, MARK), MARK_TEXT, { mode: 0o600 })
}

// 곁의 폴더에서 다 만든 뒤 이름을 바꾼다 — 만들다 끊기면 반쯤 된 DB가 남지 않고, 다음에 처음부터 다시 만든다
async function create(dir: string, migrations: string) {
  const half = `${dir}.unfinished`
  freshBeside(half)
  try {
    const pg = await PGlite.create(half)
    try {
      await addRoles(pg)
      await runMigrations(pg, migrations)
    } finally {
      await pg.close()
    }
    if (kindAt(dir)) rmdirSync(dir) // 빈 폴더다
    await moveDir(half, dir)
  } catch (e) {
    removeHalf(half)
    throw e
  }
}

// 이 프로세스에서 만든다 (embedded-make.ts). 자물쇠를 새로 쥐므로 그 사이에 누가 만들었으면 그것을 둔다
export async function makeHere(dir: string, migrations: string) {
  let unlock: (() => void) | undefined
  try {
    unlock = lockDir(dir)
    if (lookAt(dir) === 'empty') await create(dir, migrations)
  } catch (e) {
    throw stopOf('내장 DB를 만들지 못했다', e)
  } finally {
    unlock?.()
  }
}

// 다른 프로세스에서 만들고 기다린다. 실패하면 여기서 대신 만들지 않는다
const MAKER = fileURLToPath(new URL('./embedded-make.ts', import.meta.url))
const makeApart = (dir: string, migrations: string) =>
  new Promise<void>((done, fail) => {
    const maker = spawn(process.execPath, ['--disable-sigusr1', '--disable-warning=ExperimentalWarning', MAKER, dir, migrations], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true })
    let stop: string | null = '내장 DB를 만들던 프로그램이 멈췄다'
    // 우리 답만 받는다: node --watch로 켜면 Node가 같은 길로 제 메시지(읽은 파일의 목록)를 보낸다
    maker.on('message', (m) => {
      if (typeof m === 'object' && m !== null && 'stop' in m && (m.stop === null || typeof m.stop === 'string')) stop = m.stop
    })
    maker.on('error', (e) => fail(stopOf('내장 DB를 만들 프로그램을 띄우지 못했다', e)))
    maker.on('close', () => (stop === null ? done() : fail(new DbStop(stop))))
  })

// 같은 폴더를 다른 길로 적어도 자물쇠는 하나 (E2). 링크면 멈춘다
export function settle(where: string): string {
  const dir = join(realpathSync.native(dirname(where)), basename(where))
  const { lock, pid } = lockFiles(dir)
  for (const p of [dir, lock, pid, `${dir}-backups`, `${dir}.unfinished`, `${dir}.restoring`]) if (kindAt(p)?.isSymbolicLink()) throw new DbStop(`내장 DB의 자리가 심볼릭 링크다: ${p} → 진짜 폴더의 경로를 준다`)
  return dir
}

export type Embedded = { db: Db; dir: string; made: boolean; close: () => Promise<void> }

// restore = 자료가 사라졌을 때 알려 줄 명령. migrations · say는 시험이 바꿔 끼운다
export async function openEmbedded(where: string, { readOnly = false, migrations = MIGRATIONS, restore = 'pnpm restore', say = (line: string) => console.log(line) } = {}): Promise<Embedded> {
  let unlock: (() => void) | undefined
  let pg: PGlite | undefined
  try {
    mkdirSync(dirname(where), { recursive: true, mode: 0o700 })
    const dir = settle(where)
    unlock = lockDir(dir)
    const made = lookAt(dir) === 'empty'
    if (made) {
      stopIfLost(dir, restore)
      say('내장 DB를 처음 만든다 (몇 초 걸린다)')
      unlock() // 만드는 프로세스가 쥔다
      unlock = undefined
      await makeApart(dir, migrations)
      unlock = lockDir(dir)
      if (lookAt(dir) === 'empty') throw new DbStop(`내장 DB를 만들었는데 자리가 비어 있다: ${dir}`)
    }
    prepareBackupDir(dir) // 폴더의 0700이 남을 막는 전부다 (PGlite가 만드는 파일은 남도 읽을 수 있는 권한이다)
    pg = await PGlite.create(dir)
    await pg.exec(STEP_DOWN)
    const next = await nextOf(pg, migrations)
    if (next) {
      const file = await backup(pg, dir, next).catch((e) => {
        throw stopOf('내장 DB를 백업하지 못해 마이그레이션을 시작하지 않았다. 자료는 앞 모습 그대로다', e)
      })
      say(`내장 DB에 새 마이그레이션이 있어 먼저 백업했다: ${tilde(file)}`)
      await runMigrations(pg, migrations).catch((e) => {
        throw stopOf('내장 DB의 마이그레이션이 실패해 켜지 않는다. 자료는 앞 모습 그대로다', e)
      })
    }
    if (readOnly) await pg.exec('set default_transaction_read_only = on') // client.ts의 readOnly와 같은 뜻. 접속이 하나라 한 번이면 된다
    const [open, free] = [pg, unlock]
    let closing: Promise<void> | undefined
    // 하던 문장 · 트랜잭션을 마친 뒤에 닫히고(PGlite가 줄을 세운다), 다 닫힌 다음에 푼다
    const close = () =>
      (closing ??= open
        .close()
        .catch((e) => {
          throw stopOf('내장 DB를 닫다가 오류가 났다', e)
        })
        .finally(free))
    return { db: dbOf(open), dir, made, close }
  } catch (e) {
    await pg?.close().catch(() => undefined)
    unlock?.()
    throw stopOf('내장 DB를 열지 못했다', e)
  }
}
