// 내장 DB의 열기 · 잠금 · 마이그레이션 · 백업 · 닫기 (docs/spec/spec-embedded-db.md 받아들이는 조건, docs/security/security-embedded-db.md E1 ~ E10).
// 임시 폴더에서만 돈다. 집 폴더를 쓰는 검사는 지어낸 집이다. 자료는 모두 지어낸 것. 자료 길이 두 DB에서 같은지는 db-lab.ts를 쓰는 시험들이 본다
// 끄기 · 마이그레이션과 백업 · 명령은 embedded-db-change.test.ts (함께 돌아 덜 기다리게 나눴다)
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { sql } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import { COMMON_ENV } from '../../core-api/src/env-check.ts'
import { isReadOnlyError } from '../../../packages/db/src/client'
import { DbStop } from '../../../packages/db/src/db-stop.ts'
import { MARK, openEmbedded } from '../../../packages/db/src/embedded.ts'
import { DEFAULT_DB } from '../../../packages/db/src/db-kind.ts'
import { dbKindOf } from '../../../packages/db/src/db-choice.ts'
import { dbPlaceOf } from '../../../packages/db/src/open.ts'
import { lockDir } from '../../../packages/db/src/dir-lock.ts'
import { labels } from '../../../packages/db/src/tables/index'
import { USER_FOLDER } from '../../../packages/db/src/user-folder.ts'
import { ROOT, MIGRATIONS, TMP, SECRET, posix, modeOf, quiet, thrown, names, add, made, copy, child, free } from './embedded-lab'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 }) // 다른 시험과 함께 돌면 몇 배로 걸린다

let said: string[] = []

describe('어느 DB인가 (E3 · E4 · E5 · E7, 파일을 만들지 않는다)', () => {
  const home = join(TMP, 'home')
  mkdirSync(join(home, 'Documents'), { recursive: true })
  const at = (env: Record<string, string>, site: 'author' | 'team' = 'team', fallback: 'postgres' | 'embedded' = 'postgres') => dbPlaceOf(env, site, { home, fallback, platform: 'darwin' })
  const on = (dir?: string) => ({ MADELEINE_DB: 'embedded', ...(dir !== undefined && { MADELEINE_DB_DIR: dir }) })
  it('적지 않으면 그 판의 기본값, 모르는 값 · 빈 값이면 멈춘다', () => {
    expect([dbKindOf(undefined, 'postgres'), dbKindOf(undefined, 'embedded'), dbKindOf('postgres', 'embedded'), dbKindOf('embedded', 'postgres')]).toEqual(['postgres', 'embedded', 'postgres', 'embedded'])
    for (const bad of ['', 'pglite', 'Embedded', ' embedded']) expect(() => dbKindOf(bad)).toThrow('MADELEINE_DB는')
    expect([...COMMON_ENV]).toEqual(expect.arrayContaining(['DB', 'DB_DIR']))
  })
  // 공개판에서는 이 파일을 덮는다 (release/files/first)
  it.runIf(existsSync(join(ROOT, 'release/list.json')))('이 저장소의 기본값은 postgres, 공개판의 기본값은 embedded', () => {
    expect(DEFAULT_DB).toBe('postgres')
    expect(readFileSync(join(ROOT, 'release/files/first/packages/db/src/db-kind.ts'), 'utf8')).toContain("DEFAULT_DB: DbKind = 'embedded'")
  })
  it('E3 기본값이 postgres인 저장소: 쓰는 사이트 · 자리 없음 · 내 자료 폴더 안은 멈추고 폴더가 생기지 않는다', () => {
    const out = join(TMP, 'out', 'db')
    expect(() => at(on(out), 'author')).toThrow('쓰는 사이트')
    expect(() => at(on())).toThrow('MADELEINE_DB_DIR도')
    for (const dir of [`${home}/${USER_FOLDER}/db-dev`, `${home}/.madeleine/x`, `${home}/${USER_FOLDER.toUpperCase()}/db`]) expect(() => at(on(dir))).toThrow('내 자료 폴더 안')
    expect(at(on(out))).toEqual({ kind: 'embedded', dir: out, notice: null })
    expect([at({}), at({ MADELEINE_DB_DIR: out }, 'author')]).toEqual([{ kind: 'postgres' }, { kind: 'postgres' }])
    expect([existsSync(out), existsSync(join(home, USER_FOLDER))]).toEqual([false, false])
  })
  it('기본값이 embedded인 판: 자리는 내 자료 폴더의 db · db-dev', () => {
    expect((['author', 'team'] as const).map((s) => at({}, s, 'embedded'))).toEqual(['db', 'db-dev'].map((f) => ({ kind: 'embedded', dir: join(home, USER_FOLDER, f), notice: null })))
  })
  it('공개판에 자리를 하나 주면 개발 사이트는 그 옆의 -dev다. 준 자리와 붙인 자리를 모두 본다. 이 저장소에서는 준 자리 그대로다', () => {
    const out = join(TMP, 'out', 'db')
    const dirOf = (raw: string, site: 'author' | 'team', fallback: 'postgres' | 'embedded') => (at(on(raw), site, fallback) as { dir: string }).dir
    expect([dirOf(out, 'author', 'embedded'), dirOf(out, 'team', 'embedded'), dirOf(`${out}/`, 'team', 'embedded'), dirOf(out, 'team', 'postgres')]).toEqual([out, `${out}-dev`, `${out}-dev`, out])
    expect(dirOf(join(home, USER_FOLDER, 'db'), 'team', 'embedded')).toBe(join(home, USER_FOLDER, 'db-dev')) // 쓰는 사이트의 자리를 주어도
    mkdirSync(join(TMP, 'real-repo'), { recursive: true })
    symlinkSync(join(TMP, 'real-repo'), join(TMP, 'pub-dev')) // 붙인 자리가 저장소를 가리킨다
    expect(() => dbPlaceOf(on(join(TMP, 'pub')), 'team', { home, fallback: 'embedded', platform: 'darwin', root: join(TMP, 'real-repo') })).toThrow('저장소 안')
    expect(dbPlaceOf(on(join(TMP, 'pub')), 'author', { home, fallback: 'embedded', platform: 'darwin', root: join(TMP, 'real-repo') })).toMatchObject({ dir: join(TMP, 'pub') })
  })
  it('E5 · E7 두 판 모두: 상대 경로 · 빈 값 · 맨 위 · 홈 · 자료 폴더 자체 · 저장소 안 · 동기화 폴더는 멈춘다', () => {
    for (const fallback of ['postgres', 'embedded'] as const) {
      for (const bad of ['', 'db', './db', '/', home, `${home}/`, join(home, USER_FOLDER), ROOT, join(ROOT, 'out/db')]) expect([fallback, bad, (() => { try { return at(on(bad), 'team', fallback) } catch (e) { return e instanceof DbStop } })()]).toEqual([fallback, bad, true])
      for (const cloud of ['Library/Mobile Documents/x/db', 'Library/CloudStorage/GoogleDrive-x/db', 'Dropbox/db', 'Dropbox (일)/db', 'OneDrive - x/db', 'Google Drive/db']) expect(() => at(on(join(home, cloud)), 'team', fallback)).toThrow('올라가는 폴더')
    }
    symlinkSync(join(home, 'Library'), join(home, 'alias')) // 링크로 돌아가도 — 아직 없는 폴더까지
    mkdirSync(join(home, 'Library/CloudStorage'), { recursive: true })
    expect(() => at(on(join(home, 'alias/CloudStorage/db')))).toThrow('올라가는 폴더')
    expect((at(on(join(home, 'Documents/db'))) as { notice: string }).notice).toContain('iCloud')
  })
  it('E4 · E8 접속 정보가 없으면 전과 같은 글로 멈추고, 내장 DB의 까닭은 한 줄이다 — 어느 쪽도 폴더를 만들지 않는다', () => {
    const HOME = join(TMP, 'empty-home')
    mkdirSync(HOME)
    const go = (env: Record<string, string>) =>
      spawnSync(process.execPath, ['--input-type=module', '-e', `const { openDb } = await import(${JSON.stringify(join(ROOT, 'packages/db/src/index.ts'))}); await openDb(process.env.MADELEINE_SITE ?? 'team'); console.log('열림')`], { env: { PATH: process.env.PATH, HOME, ...env }, encoding: 'utf8' })
    const none = go({ MADELEINE_DB: 'postgres' })
    expect([none.status, none.stdout, none.stderr.includes('PGPASSWORD가 없음 → 저장소 맨 위의 .env.local에')]).toEqual([1, '', true])
    // 모르는 값은 어느 판에서나 포트를 열기 전에 멈춘다
    const api = spawnSync(process.execPath, ['src/server.ts'], { cwd: join(ROOT, 'apps/core-api'), env: { PATH: process.env.PATH, HOME, MADELEINE_DB: 'x' }, encoding: 'utf8', timeout: 30_000 })
    expect([api.status, api.stderr]).toEqual([1, 'MADELEINE_DB는 postgres · embedded 가운데 하나여야 한다 (지금: x)\n'])
    expect(readdirSync(HOME)).toEqual([])
  })
})

describe('열기 · 닫기', () => {
  beforeAll(async () => {
    const mask = posix ? process.umask(0o022) : 0
    try {
      const { db, made: fresh, close } = await openEmbedded(made, { say: (l) => said.push(l) })
      expect(fresh).toBe(true)
      await add(db, SECRET)
      // 두 드라이버의 다른 꼴을 한 곳에서 맞춘다: 줄의 배열, 트랜잭션 안에서도
      const rows = await db.execute(sql`select 1 as one union all select 2 order by 1`)
      expect([Array.isArray(rows), [...rows]]).toEqual([true, [{ one: 1 }, { one: 2 }]])
      expect(await db.transaction(async (tx) => [...(await tx.execute(sql`select current_user::text as me`))])).toEqual([{ me: 'neurolens' }])
      await close()
      await close() // 두 번 닫아도 된다
    } finally {
      if (posix) process.umask(mask)
    }
  })

  it('처음 켜면 표가 모두 생기고(마이그레이션 수 = 기록 수), 다시 켜면 넣은 것이 그대로다', async () => {
    expect(said).toEqual(['내장 DB를 처음 만든다 (몇 초 걸린다)'])
    expect(readFileSync(join(made, 'PG_VERSION'), 'utf8').trim()).toBe('19') // embedded.ts의 PG_MAJOR — PGlite를 올리면 여기서 걸린다
    const again: string[] = []
    const { db, made: fresh, close } = await openEmbedded(made, { say: (l) => again.push(l) })
    const entries = (JSON.parse(readFileSync(join(MIGRATIONS, 'meta/_journal.json'), 'utf8')) as { entries: unknown[] }).entries
    const [{ n }] = (await db.execute(sql`select count(*)::int as n from drizzle.__drizzle_migrations`)) as unknown as { n: number }[]
    expect([fresh, again, n, await names(db)]).toEqual([false, [], entries.length, [SECRET]])
    await close()
    expect(readdirSync(join(TMP, 'made')).sort()).toEqual(['db', 'db.lock']) // 번호 파일 · 만들던 폴더가 남지 않는다
  })

  it.runIf(posix)('E6 폴더 0700 · 잠금 · 번호 · 백업 0600. 느슨해진 폴더도 다시 맞춘다', async () => {
    expect([modeOf(made), modeOf(`${made}.lock`)]).toEqual(['700', '600'])
    const old = join(TMP, 'old-lock') // 앞의 판이 0644로 만든 잠금과 그 곁의 파일
    for (const f of ['', '-journal']) writeFileSync(`${old}.lock${f}`, '', { mode: 0o644 })
    const unlock = lockDir(old)
    expect(readdirSync(TMP).filter((f) => f.startsWith('old-lock')).map((f) => modeOf(join(TMP, f)))).toEqual(expect.arrayContaining(['600']))
    expect(readdirSync(TMP).filter((f) => f.startsWith('old-lock') && modeOf(join(TMP, f)) !== '600')).toEqual([])
    unlock()
    const dir = copy()
    chmodSync(dir, 0o755)
    const { close } = await openEmbedded(dir, quiet)
    expect([modeOf(dir), modeOf(`${dir}.lock`), modeOf(`${dir}.lock.pid`)]).toEqual(['700', '600', '600'])
    await close()
  })

  it('슈퍼유저에서 내려와 있다: 파일을 읽고 쓰는 SQL이 막힌다', async () => {
    const { db, close } = await openEmbedded(copy(), quiet)
    for (const q of ["select pg_read_file('PG_VERSION')", "copy portal.labels to '/tmp/x'"]) expect(((await thrown(() => db.execute(sql.raw(q)))).cause as { code: string }).code).toBe('42501')
    await close()
  })

  it('읽기 전용이면 쓰기를 DB가 거절한다 (25006 — PostgreSQL 접속과 같은 낱말)', async () => {
    const { db, close } = await openEmbedded(copy(), { ...quiet, readOnly: true })
    expect(isReadOnlyError(await thrown(() => add(db, 'x')))).toBe(true)
    expect(isReadOnlyError(await thrown(() => db.transaction((tx) => tx.insert(labels).values({ name: 'x', nameKey: 'x' }))))).toBe(true)
    expect(await names(db)).toEqual([SECRET])
    await close()
  })

  it('하던 트랜잭션을 마치고 닫는다', async () => {
    const dir = copy()
    const a = await openEmbedded(dir, quiet)
    const slow = a.db.transaction(async (tx) => {
      await tx.insert(labels).values({ name: '하나', nameKey: '하나' })
      await new Promise((r) => setTimeout(r, 100))
      await tx.insert(labels).values({ name: '둘', nameKey: '둘' })
    })
    await new Promise((r) => setTimeout(r, 20))
    await Promise.all([a.close(), slow])
    const b = await openEmbedded(dir, quiet)
    expect(await names(b.db)).toEqual([SECRET, '하나', '둘'])
    await b.close()
  })
})

describe('한 번에 하나만 (E1 · E2)', () => {
  it('여덟을 한꺼번에 켜면 하나만 쥐고, 나머지는 까닭을 말한다. 강제로 끝내면 바로 다시 쥔다', async () => {
    const dir = join(TMP, 'lock-only')
    for (let round = 0; round < 3; round++) {
      const all = Array.from({ length: 8 }, () => child('lock', dir))
      const got = await Promise.all(all.map((c) => c.first))
      expect([round, got.filter((l) => l === '쥠').length, got.filter((l) => l.includes('이미 켜져 있다')).length]).toEqual([round, 1, 7])
      await Promise.all(all.map((c) => c.kill()))
    }
  })

  it('둘째는 번호와 함께 거절되고 첫째의 자료는 그대로다. 번호 파일에 살아 있는 남의 번호가 있어도 켜진다', async () => {
    const dir = copy()
    const c = child('open', dir)
    expect(await c.first).toBe('쥠')
    const e = await thrown(() => openEmbedded(dir, quiet))
    expect([e instanceof DbStop, e.message.includes(`(프로세스 ${c.pid})`), e.message.includes('방금 껐으면 몇 초 뒤')]).toEqual([true, true, true])
    expect(e.message).toContain(`${dir}.lock 파일은 지우지 않는다`)
    await c.kill()
    expect(existsSync(`${dir}.lock.pid`)).toBe(true) // 남은 것
    writeFileSync(`${dir}.lock.pid`, `${process.pid}\n`)
    const a = await openEmbedded(dir, quiet)
    for (let i = 0; i < 2; i++) expect((await thrown(() => openEmbedded(dir, quiet))).message).toContain('이미 켜져 있다') // 같은 프로세스에서도, 거절한 뒤에도 잠금이 풀리지 않는다
    const other = child('open', dir)
    expect(await other.first).toContain('이미 켜져 있다')
    expect(await names(a.db)).toEqual([SECRET])
    await a.close()
  })

  it.runIf(posix)('윗폴더를 링크로 둔 다른 길도 같은 잠금이고, 자리 자체가 링크면 멈춘다', async () => {
    const dir = copy()
    const up = join(TMP, 'link-up')
    symlinkSync(join(dir, '..'), up)
    const a = await openEmbedded(dir, quiet)
    expect((await thrown(() => openEmbedded(join(up, 'db'), quiet))).message).toContain('이미 켜져 있다')
    await a.close()
    for (const name of ['as-dir', 'as-lock.lock', 'as-backups-backups']) symlinkSync(dir, join(TMP, name))
    for (const name of ['as-dir', 'as-lock', 'as-backups']) expect((await thrown(() => openEmbedded(join(TMP, name), quiet))).message).toContain('심볼릭 링크')
  })

  it('쓰는 중에 강제로 끝내도 다시 열리고, 답을 받은 쓰기는 모두 있다 — 트랜잭션은 통째로', async () => {
    const dir = copy()
    const want: string[] = []
    for (let round = 0; round < 5; round++) {
      const c = child('write', dir)
      expect(await c.first).toBe('쥠')
      while (c.lines.length < 30 + round * 17) await new Promise((r) => setTimeout(r, 2))
      await c.kill()
      want.push(...c.lines.slice(1))
      const { db, close } = await openEmbedded(dir, quiet)
      const got = new Set(await names(db))
      expect([round, want.filter((x) => !got.has(x) || !got.has(`${x}+`))]).toEqual([round, []])
      expect((got.size - 1) % 2).toBe(0)
      await close()
    }
  })
})

describe('남의 폴더를 건드리지 않는다 (E5)', () => {
  it('다른 파일이 있거나 · 표지 없는 PG_VERSION이거나 · 다른 판이면 멈추고, 내용과 권한이 그대로다', async () => {
    const cases: [string, Record<string, string>, string][] = [
      ['파일 하나', { 'memo.txt': 'x' }, '다른 자료가 있다'],
      ['진짜 PostgreSQL', { PG_VERSION: '18\n', 'postgresql.conf': '' }, '다른 자료가 있다'],
      ['다른 판', { PG_VERSION: '18\n', [MARK]: '' }, '다른 판의 것'],
    ]
    for (const [name, files, why] of cases) {
      const dir = join(TMP, 'foreign', name)
      mkdirSync(dir, { recursive: true })
      chmodSync(dir, 0o755)
      for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text)
      expect([name, (await thrown(() => openEmbedded(dir, quiet))).message.includes(why)]).toEqual([name, true])
      expect([name, readdirSync(dir).sort(), Object.keys(files).map((f) => readFileSync(join(dir, f), 'utf8')), posix ? modeOf(dir) : '755']).toEqual([name, Object.keys(files).sort(), Object.values(files), '755'])
    }
  })
  it('node --watch로 켠 때처럼 Node의 제 메시지가 오가도, 만드는 프로세스가 죽으면 까닭 한 줄이다', async () => {
    const dir = join(TMP, 'watched', 'db')
    vi.stubEnv('WATCH_REPORT_DEPENDENCIES', '1') // node --watch가 자식에게 주는 것. 만드는 프로세스까지 물려 든다
    const c = child('open', dir)
    vi.unstubAllEnvs()
    while (!existsSync(join(`${dir}.unfinished`, 'base'))) await new Promise((r) => setTimeout(r, 2))
    process.kill(Number(readFileSync(`${dir}.lock.pid`, 'utf8')), 'SIGKILL')
    expect([await c.first, c.err()]).toEqual(['멈춤: 내장 DB를 만들던 프로그램이 멈췄다', ''])
  })
  it('만들다 끊긴 것은 처음부터 다시 만들고, 그 이름의 남의 폴더는 지우지 않는다', async () => {
    const dir = join(TMP, 'half', 'db')
    const half = `${dir}.unfinished`
    mkdirSync(half, { recursive: true })
    writeFileSync(join(half, 'memo.txt'), 'x')
    expect((await thrown(() => openEmbedded(dir, quiet))).message).toContain('다른 자료가 있다')
    expect(readFileSync(join(half, 'memo.txt'), 'utf8')).toBe('x')
    rmSync(half, { recursive: true })
    const c = child('open', dir)
    while (!existsSync(join(half, 'base'))) await new Promise((r) => setTimeout(r, 2))
    process.kill(Number(readFileSync(`${dir}.lock.pid`, 'utf8')), 'SIGKILL') // 만드는 것은 다른 프로세스다. 그것이 끊기면 띄운 쪽이 대신 만들지 않고 까닭을 말한다
    expect(await c.first).toBe('멈춤: 내장 DB를 만들던 프로그램이 멈췄다')
    await free(dir)
    expect([existsSync(dir), existsSync(join(half, MARK))]).toEqual([false, true])
    for (const f of readdirSync(half)) if (f !== MARK) rmSync(join(half, f), { recursive: true }) // 치우다 끊긴 모습: 표지만 남는다
    const { db, close, made: fresh } = await openEmbedded(dir, quiet)
    expect([fresh, await names(db), existsSync(half)]).toEqual([true, [], false])
    await close()
  })
})
