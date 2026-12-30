// pnpm db:migrate: drizzle-kit migrate를 그대로 돌리고, 성공하면 끝난 시각과 새로 적용한 파일을 마지막 줄에 찍는다. 실패하면 그 끝 코드 그대로
import './only-postgres.ts'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { connect } from '../src/client.ts'
import { migrateDone, timeText, type Entry } from './done.ts'

const HERE = fileURLToPath(new URL('..', import.meta.url))

// DB에 적힌 마지막 마이그레이션의 때. 읽지 못하면 null — 오류 글은 접속 정보가 들 수 있어 찍지 않는다
async function lastApplied(): Promise<number | null> {
  try {
    const { sql } = connect({ readOnly: true })
    try {
      const [{ there }] = await sql`select to_regclass('drizzle.__drizzle_migrations') is not null as there`
      if (!there) return 0
      const [{ at }] = await sql`select coalesce(max(created_at), 0)::text as at from drizzle.__drizzle_migrations`
      return Number(at)
    } finally {
      await sql.end({ timeout: 5 })
    }
  } catch {
    return null
  }
}

const before = await lastApplied()
const run = spawnSync(process.execPath, ['node_modules/drizzle-kit/bin.cjs', 'migrate'], { cwd: HERE, stdio: 'inherit' })
if (run.status !== 0) {
  const code = run.status ?? 1
  console.error(`\n마이그레이션이 멈췄다 (끝 코드 ${code}). 한 묶음으로 돌므로 이번 것은 하나도 적용되지 않았다`)
  process.exit(code)
}
const at = new Date()
const after = await lastApplied()
const { entries } = JSON.parse(readFileSync(new URL('../migrations/meta/_journal.json', import.meta.url), 'utf8')) as { entries: Entry[] }
console.log(`\n${migrateDone(entries, before, after, timeText(at))}`) // drizzle-kit은 줄을 바꾸지 않고 끝난다
