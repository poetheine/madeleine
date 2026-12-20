// 내장 DB의 끄기 · 마이그레이션과 백업 · 명령 (embedded-db.test.ts의 짝). 임시 폴더에서만 돈다. 자료는 모두 지어낸 것
import { request } from 'node:http'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { PGlite } from '../../../packages/db/node_modules/@electric-sql/pglite/dist/index.js'
import { sql } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import { errorDetail, errorLog } from '../../core-api/src/error-detail.ts'
import { DbStop } from '../../../packages/db/src/db-stop.ts'
import { openEmbedded } from '../../../packages/db/src/embedded.ts'
import { backupsOf, restoreBackup } from '../../../packages/db/src/restore.ts'
import { PUBLIC } from '../../../packages/db/src/user-folder.ts'
import { labels } from '../../../packages/db/src/tables/index'
import { ROOT, MIGRATIONS, TMP, SECRET, posix, modeOf, quiet, thrown, names, add, made, copy, child } from './embedded-lab'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 }) // 다른 시험과 함께 돌면 몇 배로 걸린다

beforeAll(async () => {
  const { db, close } = await openEmbedded(made, quiet)
  await add(db, SECRET)
  await close()
})

describe('API를 끌 때 (apps/core-api/src/db-close.ts)', () => {
  const stored = async (dir: string) => {
    expect(existsSync(`${dir}.lock.pid`)).toBe(false) // 닫고 풀었다
    const { db, close } = await openEmbedded(dir, quiet)
    const got = await names(db)
    await close()
    return got
  }
  it('종료 신호면 닫고 0으로 끝난다. 끝나지 않는 연결이 있어도', async () => {
    for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
      const dir = copy()
      const c = child('serve', dir, '0')
      await c.line('하는 중')
      const req = request({ socketPath: `${dir}.sock` })
      req.on('error', () => undefined)
      await new Promise((r) => req.on('response', (res) => (res.on('error', () => undefined), r(res))).end())
      c.signal(signal)
      expect([signal, await c.done, c.err()]).toEqual([signal, 0, ''])
      expect(await stored(dir)).toEqual([SECRET])
    }
  })
  it('하던 트랜잭션은 마치고 닫는다. 신호를 거듭 보내도 한 번만 닫는다', async () => {
    const dir = copy()
    const c = child('serve', dir, '700')
    await c.line('하는 중')
    for (const signal of ['SIGTERM', 'SIGINT', 'SIGTERM'] as const) {
      c.signal(signal)
      await new Promise((r) => setTimeout(r, 50))
    }
    expect([await c.done, c.lines.at(-1), c.err()]).toEqual([0, '마침', ''])
    expect(await stored(dir)).toEqual([SECRET, '하나', '둘'])
  })
  it('한도를 넘는 트랜잭션은 기다리지 않고 1로 끝나며, 통째로 되돌아간다', async () => {
    const dir = copy()
    const c = child('serve', dir, '60000')
    await c.line('하는 중')
    c.signal('SIGTERM')
    expect([await c.done, c.lines.includes('마침')]).toEqual([1, false])
    const { db, close } = await openEmbedded(dir, quiet)
    expect(await names(db)).toEqual([SECRET])
    await close()
  })
  it('E8 잡지 않은 DB 오류는 낱말만 찍고 끝난다 — 쓴 값이 없다', async () => {
    const c = child('serve', copy(), 'boom')
    expect(await c.done).toBe(1)
    expect([c.err().includes('(23505)'), c.err().includes(SECRET)]).toEqual([true, false])
  })
})

// 우리 마이그레이션 + 지어낸 것
let m = 0
const withMore = (...texts: string[]) => {
  const dir = join(TMP, `migrations-${++m}`)
  cpSync(MIGRATIONS, dir, { recursive: true })
  const at = join(dir, 'meta/_journal.json')
  const journal = JSON.parse(readFileSync(at, 'utf8')) as { entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[] }
  const last = journal.entries.at(-1)!
  for (const [i, text] of texts.entries()) {
    journal.entries.push({ ...last, idx: last.idx + i + 1, when: last.when + i + 1, tag: `9${i}_made_up` })
    writeFileSync(join(dir, `9${i}_made_up.sql`), text)
  }
  writeFileSync(at, JSON.stringify(journal))
  return dir
}
const GOOD = 'CREATE TABLE "portal"."made_up" ("id" integer);'
const BAD = `${GOOD}\n--> statement-breakpoint\nDELETE FROM "portal"."edits";\n--> statement-breakpoint\nALTER TABLE "portal"."labels" ADD CONSTRAINT "made_up_check" CHECK ("name" = 'x');`
const backups = (dir: string) => (existsSync(`${dir}-backups`) ? readdirSync(`${dir}-backups`).sort() : [])

describe('새 마이그레이션 (E8 · E9)', () => {
  it('중간에 실패하면 켜지지 않고 앞 모습 그대로다. 오류 글에 자료가 없다. 거듭 실패해도 다른 백업이 밀려나지 않는다', async () => {
    const dir = copy()
    mkdirSync(`${dir}-backups`)
    const before = ['2026-01-01T00-00-00-000Z-before-0001_a.tar.gz', '2026-01-02T00-00-00-000Z-before-0002_b.tar.gz', 'memo.tar.gz']
    for (const f of before) writeFileSync(join(`${dir}-backups`, f), 'x')
    const migrations = withMore(GOOD.replace('made_up', 'made_up_first'), BAD)
    for (let i = 0; i < 3; i++) {
      const e = await thrown(() => openEmbedded(dir, { ...quiet, migrations }))
      expect([e instanceof DbStop, e.message, e.cause]).toEqual([true, '내장 DB의 마이그레이션이 실패해 켜지 않는다. 자료는 앞 모습 그대로다 (23514)', undefined])
      expect([e.stack, errorLog(e), errorDetail(e)].join().includes(SECRET)).toBe(false)
    }
    expect([backups(dir).length, before.every((f) => backups(dir).includes(f))]).toEqual([5, true]) // 세 번 실패해도 맨 처음 것과 마지막 것 둘
    if (posix) expect([modeOf(`${dir}-backups`), modeOf(join(`${dir}-backups`, backups(dir).find((f) => f.includes('90_made_up'))!))]).toEqual(['700', '600'])
    const { db, close } = await openEmbedded(dir, quiet)
    const [r] = (await db.execute(sql`select to_regclass('portal.made_up')::text as a, to_regclass('portal.made_up_first')::text as b`)) as unknown as { a: null; b: null }[]
    expect([r, await names(db)]).toEqual([{ a: null, b: null }, [SECRET]])
    await close()
  })

  it('되는 것이면 먼저 백업하고 돌린다. 백업은 마이그레이션 셋의 것까지, 우리 이름의 파일만 지운다. 백업을 되살리면 앞 모습이다', async () => {
    const dir = copy()
    mkdirSync(`${dir}-backups`)
    const old = [1, 2, 3].map((i) => `2026-01-0${i}T00-00-00-000Z-before-000${i}_a.tar.gz`)
    for (const f of [...old, 'memo.tar.gz']) writeFileSync(join(`${dir}-backups`, f), 'x')
    const lines: string[] = []
    const { db, close } = await openEmbedded(dir, { migrations: withMore(GOOD), say: (l) => lines.push(l) })
    await add(db, '뒤에 쓴 것')
    expect(await db.execute(sql`select * from portal.made_up`)).toHaveLength(0)
    await close()
    const now = backups(dir)
    const mine = now.find((f) => f.endsWith('-before-90_made_up.tar.gz'))!
    expect(now).toEqual([old[1], old[2], mine, 'memo.tar.gz'].sort())
    expect(lines).toEqual([`내장 DB에 새 마이그레이션이 있어 먼저 백업했다: ${join(`${dir}-backups`, mine)}`])
    const back = join(TMP, 'restored', 'db')
    mkdirSync(back, { recursive: true })
    const pg = await PGlite.create({ dataDir: back, loadDataDir: new File([readFileSync(join(`${dir}-backups`, mine))], mine, { type: 'application/gzip' }) })
    await pg.close()
    const again = await openEmbedded(back, quiet)
    const [r] = (await again.db.execute(sql`select to_regclass('portal.made_up')::text as a`)) as unknown as { a: null }[]
    expect([again.made, await names(again.db), r.a]).toEqual([false, [SECRET], null])
    await again.close()
  })

  it('같은 마이그레이션 앞에서 자료가 바뀐 채 다시 지나가도 맨 처음 백업이 남는다 (빈 DB의 백업이 진짜 백업을 지우지 않는다)', async () => {
    const dir = copy()
    const migrations = withMore(GOOD)
    await (await openEmbedded(dir, { ...quiet, migrations })).close()
    const [real] = backups(dir)
    const bytes = readFileSync(join(`${dir}-backups`, real))
    for (let i = 0; i < 2; i++) {
      rmSync(dir, { recursive: true })
      cpSync(made, dir, { recursive: true }) // 옛 판의 DB가 다시 놓였다
      await (await openEmbedded(dir, { ...quiet, migrations })).close()
    }
    expect([backups(dir).length, backups(dir)[0] === real, readFileSync(join(`${dir}-backups`, real)).equals(bytes)]).toEqual([2, true, true])
  })

  it('자료는 없고 백업만 있으면 새로 만들지 않고 멈춘다. 되돌리는 명령을 알려 주고, 백업 폴더의 이름을 바꾸면 새로 시작한다', async () => {
    const dir = copy()
    await (await openEmbedded(dir, { ...quiet, migrations: withMore(GOOD) })).close()
    rmSync(dir, { recursive: true })
    for (const empty of [false, true]) {
      if (empty) mkdirSync(dir)
      const e = await thrown(() => openEmbedded(dir, quiet))
      expect([e instanceof DbStop, e.message.includes(`${dir}-backups`), e.message.includes('백업에서 되돌리려면: pnpm restore\n'), e.message.includes('백업 폴더의 이름을 바꾼 뒤')]).toEqual([true, true, true, true])
      expect([existsSync(dir), existsSync(`${dir}.unfinished`)]).toEqual([empty, false])
    }
    await restoreBackup(dir, backups(dir)[0])
    const back = await openEmbedded(dir, quiet)
    expect([back.made, await names(back.db), posix ? modeOf(dir) : '700']).toEqual([false, [SECRET], '700'])
    await back.close()
    rmSync(dir, { recursive: true })
    renameSync(`${dir}-backups`, `${dir}-backups-old`)
    const fresh = await openEmbedded(dir, quiet)
    expect([fresh.made, await names(fresh.db)]).toEqual([true, []])
    await fresh.close()
  })

  it('백업을 쓰지 못하면 마이그레이션을 시작하지 않고, 있던 백업은 그대로다', async () => {
    const dir = copy()
    mkdirSync(join(`${dir}-backups`, 'writing.part'), { recursive: true }) // 쓸 자리를 폴더가 막고 있다
    const old = [1, 2, 3].map((i) => `2026-01-0${i}T00-00-00-000Z-before-000${i}_a.tar.gz`)
    for (const f of old) writeFileSync(join(`${dir}-backups`, f), 'x')
    const e = await thrown(() => openEmbedded(dir, { ...quiet, migrations: withMore(GOOD) }))
    expect(e.message).toContain('백업하지 못해 마이그레이션을 시작하지 않았다')
    expect(backups(dir)).toEqual([...old, 'writing.part'])
    const { db, close } = await openEmbedded(dir, quiet)
    const [r] = (await db.execute(sql`select to_regclass('portal.made_up')::text as a`)) as unknown as { a: null }[]
    expect(r.a).toBe(null)
    await close()
  })
})

const run = (script: string, env: Record<string, string>, ...args: string[]) => spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'packages/db/scripts', script), ...args], { env: { PATH: process.env.PATH, HOME: join(TMP, 'no-home'), ...env }, encoding: 'utf8' })
describe('되돌리기 (docs/security/security-public-start.md ST9 ~ ST11)', () => {
  // 백업 하나와 그 뒤에 쓴 자료가 든 폴더. 백업에는 SECRET만, 지금 자료에는 '지금'도 있다
  const world = async (bytes?: (good: Buffer) => Buffer) => {
    const dir = copy()
    const { db, close } = await openEmbedded(dir, quiet)
    await add(db, '지금')
    await close()
    const name = '2026-01-02T03-04-05-000Z-before-0001_a.tar.gz'
    mkdirSync(`${dir}-backups`)
    good ??= await (async () => {
      const pg = await PGlite.create(copy())
      const b = Buffer.from(await (await pg.dumpDataDir('gzip')).arrayBuffer())
      await pg.close()
      return b
    })()
    writeFileSync(join(`${dir}-backups`, name), bytes ? bytes(good) : good)
    return { dir, name, up: join(dir, '..') }
  }
  let good: Buffer | undefined
  const inside = async (dir: string) => {
    const { db, close } = await openEmbedded(dir, quiet)
    const got = await names(db)
    await close()
    return got
  }
  // ustar 묶음에 줄을 더한다: 파일이거나 심볼릭 링크
  const entry = (name: string, body: string, link?: string) => {
    const h = Buffer.alloc(512)
    h.write(name, 0)
    for (const [at, v, n] of [[100, 0o644, 8], [108, 0, 8], [116, 0, 8], [124, link ? 0 : body.length, 12], [136, 0, 12]] as const) h.write(`${v.toString(8).padStart(n - 1, '0')}\0`, at)
    h.write('        ', 148)
    h.write(link ? '2' : '0', 156)
    if (link) h.write(link, 157)
    h.write('ustar\x0000', 257)
    h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148)
    if (link) return h
    const b = Buffer.alloc(Math.ceil(body.length / 512) * 512)
    b.write(body)
    return Buffer.concat([h, b])
  }

  it('그때의 자료가 보이고, 앞의 자료는 0700인 폴더로 남는다. 백업은 새것부터 때와 함께', async () => {
    const { dir, name, up } = await world()
    writeFileSync(join(`${dir}-backups`, '2026-02-03T04-05-06-007Z-before-0002_b.tar.gz'), 'x')
    expect(backupsOf(dir).map((b) => [b.at.toISOString(), b.before])).toEqual([['2026-02-03T04:05:06.007Z', '0002_b'], ['2026-01-02T03:04:05.000Z', '0001_a']])
    const kept = (await restoreBackup(dir, name))!
    expect([await inside(dir), await inside(kept)]).toEqual([[SECRET], [SECRET, '지금']])
    if (posix) expect([modeOf(dir), modeOf(kept)]).toEqual(['700', '700'])
    expect(readdirSync(up).some((f) => f.includes('restoring'))).toBe(false)
  })
  it('켜져 있으면 하지 않는다. 목록에 없는 이름 · 경로는 받지 않는다', async () => {
    const { dir, name } = await world()
    const open = await openEmbedded(dir, quiet)
    expect((await thrown(() => restoreBackup(dir, name))).message).toContain('이미 켜져 있다')
    await open.close()
    writeFileSync(join(dir, '..', name), readFileSync(join(`${dir}-backups`, name)))
    for (const bad of [`../${name}`, join(dir, '..', name), 'memo.tar.gz', '']) expect([bad, (await thrown(() => restoreBackup(dir, bad))).message]).toEqual([bad, '목록에 없는 백업이다'])
    expect(await inside(dir)).toEqual([SECRET, '지금'])
  })
  it('깨진 백업 · 자료가 없는 백업이면 멈추고, 지금 자료와 폴더의 모습이 그대로다', async () => {
    for (const bytes of [(g: Buffer) => g.subarray(0, g.length / 2), () => Buffer.from('not a backup'), () => gzipSync(Buffer.alloc(1024))]) {
      const { dir, name, up } = await world(bytes)
      const e = await thrown(() => restoreBackup(dir, name))
      expect([e instanceof DbStop, e.cause]).toEqual([true, undefined])
      expect([await inside(dir), readdirSync(up).sort()]).toEqual([[SECRET, '지금'], ['db', 'db-backups', 'db.lock']])
    }
  })
  it('폴더 밖을 가리키는 이름과 링크가 든 백업: 밖에 아무것도 생기지 않고 링크를 만들지 않는다', async () => {
    const { dir, name, up } = await world((g) => {
      const tar = gunzipSync(g)
      let end = tar.length
      while (end >= 512 && tar.subarray(end - 512, end).every((b) => b === 0)) end -= 512
      return gzipSync(Buffer.concat([tar.subarray(0, end), entry('../evil-up.txt', 'x'), entry('/../../evil-far.txt', 'x'), entry('/evil-link', '', join(TMP, 'target')), Buffer.alloc(1024)]))
    })
    writeFileSync(join(TMP, 'target'), '그대로')
    const kept = await restoreBackup(dir, name) // 이상한 줄이 들어도 우리 자료는 풀린다 — 멈춘 채 통과하지 않게 되돌린 것까지 본다
    expect(readdirSync(up).filter((f) => f.startsWith('evil'))).toEqual([])
    expect([existsSync(join(TMP, 'evil-far.txt')), readFileSync(join(TMP, 'target'), 'utf8')]).toEqual([false, '그대로'])
    expect(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isSymbolicLink())).toEqual([])
    expect([await inside(dir), await inside(kept!)]).toEqual([[SECRET], [SECRET, '지금']])
  })
  it('곁의 .restoring이 남의 것이면 멈추고 그대로 둔다', async () => {
    const { dir, name } = await world()
    const theirs = `${dir}.restoring`
    mkdirSync(join(theirs, 'photos'), { recursive: true })
    for (const f of ['theirs.txt', 'photos/a']) writeFileSync(join(theirs, f), '소중한 것')
    expect((await thrown(() => restoreBackup(dir, name))).message).toContain(`다른 자료가 있다: ${theirs}. 건드리지 않았다`)
    expect(['theirs.txt', 'photos/a'].map((f) => existsSync(join(theirs, f)) && readFileSync(join(theirs, f), 'utf8'))).toEqual(['소중한 것', '소중한 것'])
    expect(await inside(dir)).toEqual([SECRET, '지금'])
  })
  it('되돌리다 끊긴 뒤 명령을 다시 치면, 고르기 전에 남은 자료의 자리와 되살리는 법을 말한다. 자료가 있으면 말하지 않는다', async () => {
    const { dir, name, up } = await world()
    const restore = () => run('restore.ts', { MADELEINE_DB: 'embedded', MADELEINE_DB_DIR: dir }, ...(PUBLIC ? [] : ['--dev'])) // 이 저장소에서는 개발 사이트만 내장 DB를 연다
    expect(restore().stdout).not.toContain('되돌리기 앞의 자료')
    const c = child('restore', dir, name)
    c.first.catch(() => undefined)
    await c.done
    const { stdout, stderr } = restore()
    const kept = readdirSync(up).find((f) => f.includes('before-restore'))!
    expect([stdout.split('\n')[1], stdout.indexOf(kept) < stdout.indexOf('백업 1개'), stderr.includes('번호를 물을 수 없는')]).toEqual([`되돌리기 앞의 자료: ${join(up, kept)} → 이 폴더의 이름을 db로 바꾸면 돌아온다`, true, true])
  })
  it('이름을 바꾸는 둘 사이에 강제로 끊겨도 앞의 자료를 찾을 수 있다: 켜면 멈춰 자리를 알려 주고, 다시 되돌리면 된다', async () => {
    const { dir, name, up } = await world()
    const c = child('restore', dir, name)
    c.first.catch(() => undefined)
    await c.done
    const kept = readdirSync(up).find((f) => f.includes('before-restore'))!
    expect([existsSync(dir), kept !== undefined]).toEqual([false, true])
    expect((await thrown(() => openEmbedded(dir, quiet))).message).toContain(`되돌리기 앞의 자료: ${join(up, kept)} → 이 폴더의 이름을 db로`)
    expect(await restoreBackup(dir, name)).toBe(null)
    expect([await inside(dir), await inside(join(up, kept)), readdirSync(up).some((f) => f.includes('restoring'))]).toEqual([[SECRET], [SECRET, '지금'], false])
  })
  it('제자리로 옮기지 못하면 앞의 자료를 되돌려 놓는다', async () => {
    const { dir, name, up } = await world()
    const e = await thrown(() => restoreBackup(dir, name, { between: () => writeFileSync(join(dir), '막음') })) // 그 사이에 생긴 파일
    expect(e.message).toContain('앞의 자료는 온전하다')
    rmSync(dir)
    expect(await inside(join(up, readdirSync(up).find((f) => f.includes('before-restore'))!))).toEqual([SECRET, '지금'])
  })
  it('ST11 더 새 판이 만든 자료: 켜지 않고 자료 · 백업 수가 그대로다. 그런 백업으로 되돌리지도 않는다', async () => {
    const { dir, name } = await world()
    const migrations = withMore(GOOD)
    await (await openEmbedded(dir, { ...quiet, migrations })).close()
    const before = backups(dir)
    for (let i = 0; i < 2; i++) expect((await thrown(() => openEmbedded(dir, quiet))).message).toContain('더 새 판이 만들었다')
    expect(backups(dir)).toEqual(before)
    const again = await openEmbedded(dir, { ...quiet, migrations })
    expect(await names(again.db)).toEqual([SECRET, '지금'])
    const pg = await PGlite.create({ loadDataDir: new File([readFileSync(join(`${dir}-backups`, name))], name) })
    await pg.exec("insert into drizzle.__drizzle_migrations (hash, created_at) values ('x', 99999999999999)")
    writeFileSync(join(`${dir}-backups`, name), Buffer.from(await (await pg.dumpDataDir('gzip')).arrayBuffer()))
    await pg.close()
    await again.close()
    expect((await thrown(() => restoreBackup(dir, name, { migrations }))).message).toContain('더 새 판이 만들었다')
    const last = await openEmbedded(dir, { ...quiet, migrations })
    expect(await names(last.db)).toEqual([SECRET, '지금'])
    await last.close()
  })
})

describe('DB를 여는 길은 하나 (E10)', () => {
  it('db:migrate · db:backup은 내장 DB일 때 멈춘다', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'packages/db/package.json'), 'utf8')) as { scripts: Record<string, string>; dependencies: Record<string, string>; devDependencies: Record<string, string> }
    expect(pkg.scripts.migrate).toMatch(/scripts\/only-postgres\.ts && .*drizzle-kit/)
    for (const script of ['only-postgres.ts', 'backup.ts']) {
      const r = run(script, { MADELEINE_DB: 'embedded' })
      expect([script, r.status, r.stderr.trim()]).toEqual([script, 1, '내장 DB에서는 쓰지 않는 명령이다: 마이그레이션과 그 앞의 백업은 앱을 켤 때 저절로 한다'])
    }
    expect([run('only-postgres.ts', { MADELEINE_DB: 'postgres' }).status, run('only-postgres.ts', { MADELEINE_DB: '' }).status]).toEqual([0, 1])
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((d) => d.includes('socket'))).toEqual([])
  })
  // 공개판에는 이 명령 셋이 없다 (release/list.json)
  it.runIf(existsSync(join(ROOT, 'packages/db/scripts/import.ts')))('켜 둔 동안 import · export · roundtrip은 거절된다', async () => {
    const dir = copy()
    const { close } = await openEmbedded(dir, quiet)
    for (const script of ['import.ts', 'export.ts', 'roundtrip.ts']) {
      const r = run(script, { MADELEINE_DB: 'embedded', MADELEINE_DB_DIR: dir }, 'mock-book')
      expect([script, r.status, r.stdout, r.stderr.includes('이미 켜져 있다')]).toEqual([script, 1, '', true])
    }
    await close()
    const env = { MADELEINE_DB: 'embedded', MADELEINE_DB_DIR: dir }
    const open = run('export.ts', env, 'mock-book') // 어느 DB인지는 stderr에만 — stdout은 매니페스트의 것
    expect([open.status, open.stdout, open.stderr.split('\n')[0]]).toEqual([1, '', `DB: 내장 DB (${dir})`])
    for (const site of ['', 'mine']) expect([run('export.ts', { ...env, MADELEINE_SITE: site }, 'mock-book')].map((r) => [r.status, r.stderr.includes('MADELEINE_SITE는 author · team')])).toEqual([[1, true]])
  })
})
