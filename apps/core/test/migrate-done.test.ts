// db:migrate · db:backup의 마지막 줄 (이슈 #211). 명령을 돌리는 시험은 임시 PostgreSQL 클러스터에서만 (MADELEINE_TEST_PG_PORT를 준 때, db-lab.ts). 백업 명령은 돌리지 않는다 — 덤프가 저장소의 백업 폴더에 남는다
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { migrateDone, timeText } from '../../../packages/db/scripts/done'
import { LABS, openLab, TAGS } from './db-lab'

const entries = [{ tag: '0000_a', when: 10 }, { tag: '0001_b', when: 20 }, { tag: '0002_c', when: 30 }]

describe('끝에 찍는 줄', () => {
  it('시각은 주어진 시간대로 날짜와 초까지', () => {
    expect(timeText(new Date('2026-12-30T11:31:05.900Z'), 'Asia/Seoul')).toBe('2026-12-30 20:31:05 (Asia/Seoul)')
    expect(timeText(new Date('2026-12-30T15:00:00Z'), 'Asia/Seoul')).toBe('2026-12-31 00:00:00 (Asia/Seoul)')
  })
  it('새로 적용한 것의 이름, 없으면 지금 최신', () => {
    expect(migrateDone(entries, 10, 30, 'T')).toBe('마이그레이션을 마쳤다: T · 새로 적용한 것 2개: 0001_b · 0002_c')
    expect(migrateDone(entries, 0, 10, 'T')).toBe('마이그레이션을 마쳤다: T · 새로 적용한 것 1개: 0000_a')
    expect(migrateDone(entries, 30, 30, 'T')).toBe('새로 적용할 것이 없다: T · 지금 최신: 0002_c')
  })
  it('읽지 못했으면 지어내지 않는다', () => {
    for (const [a, b] of [[null, 30], [10, null]] as const) expect(migrateDone(entries, a, b, 'T')).toBe('마이그레이션을 마쳤다: T · 무엇을 적용했는지는 읽지 못했다')
  })
})

describe.runIf(LABS.some((l) => l.server))('명령 — 임시 PostgreSQL', () => {
  const run = (more: Record<string, string> = {}) => {
    // 이 클러스터의 값만 준다. 저장소의 환경 변수 파일은 package.json의 명령만 읽는다
    const env = { PATH: process.env.PATH, PGHOST: process.env.PGHOST, PGPORT: process.env.PGPORT, PGDATABASE: 'migrate_done_test', PGUSER: 'neurolens', PGPASSWORD: 'secret-marker', MADELEINE_DB: 'postgres', ...more }
    const r = spawnSync(process.execPath, ['scripts/migrate.ts'], { cwd: fileURLToPath(new URL('../../../packages/db', import.meta.url)), env, encoding: 'utf8' })
    return { code: r.status, last: r.stdout.trim().split('\n').at(-1)!, all: r.stdout + r.stderr }
  }
  it('처음 · 두 번째 · 실패', async () => {
    const db = await openLab(LABS.find((l) => l.server)!, 'migrate_done_test')
    try {
      const first = run()
      expect([first.code, first.last]).toEqual([0, expect.stringMatching(new RegExp(`^마이그레이션을 마쳤다: \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d \\(.+\\) · 새로 적용한 것 ${TAGS.length}개: ${TAGS.join(' · ')}$`))])
      const again = run()
      expect([again.code, again.last]).toEqual([0, expect.stringMatching(new RegExp(`^새로 적용할 것이 없다: .+ · 지금 최신: ${TAGS.at(-1)}$`))])
      // 마지막 하나를 안 돌린 것으로 되돌리면 다시 돌다가 실패한다 (있는 칸을 또 더한다)
      await db.owner.sql`delete from drizzle.__drizzle_migrations where created_at = (select max(created_at) from drizzle.__drizzle_migrations)`
      const broken = run()
      const away = run({ PGPORT: '43999' })
      for (const r of [broken, away]) {
        expect(r.code).toBeGreaterThan(0)
        expect(r.all).not.toMatch(/마쳤다|적용할 것이 없다/)
      }
      for (const r of [first, again, broken, away]) expect(r.all).not.toContain('secret-marker')
    } finally {
      await db.drop()
    }
  }, 120_000)
})
