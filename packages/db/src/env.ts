// 환경 변수의 이름 — 앞머리는 여기에만 적는다 (이슈 #45, docs/design/design-rename-madeleine.md 7-3절 가). API · 이 패키지 · scripts · 이슈 확인 스크립트가 읽는다.
// 새 이름을 먼저 보고, 없으면 옛 이름. 둘 다 있고 값이 다르면 멈춘다 — 어느 쪽으로 켜졌는지 모르는 채 쓰기가 열리지 않게.
// 값은 어디에도 싣지 않는다 (이름만). 막는 쪽(셸에 물려주지 않음 · 등록 env로 덮지 못함)은 apps/core-api/src/env-names.ts가 두 앞머리를 다 본다.
// 옛 이름 읽기를 그만두는 때는 걸음 8에서 정한다: OLD_PREFIX와 그것을 쓰는 줄을 지운다
const PREFIX = 'MADELEINE_'
const OLD_PREFIX = 'GLIAM_'

export type Env = Record<string, string | undefined>

const clashText = (names: string[]) =>
  `환경 변수의 새 이름과 옛 이름이 둘 다 있고 값이 다르다: ${names.map((n) => `${PREFIX}${n} · ${OLD_PREFIX}${n}`).join(', ')} → 옛 이름을 지운다`

// 빈 글도 값이다 (한쪽만 비었으면 다른 것)
const clashes = (env: Env, name: string) => {
  const [now, old] = [env[PREFIX + name], env[OLD_PREFIX + name]]
  return now !== undefined && old !== undefined && now !== old
}

// name = 앞머리를 뺀 이름 ('SITE')
export function readEnv(env: Env, name: string): string | undefined {
  if (clashes(env, name)) throw new Error(clashText([name]))
  return env[PREFIX + name] ?? env[OLD_PREFIX + name]
}

// 새 이름으로 적고 옛 이름은 지운다 — 물려받은 옛 값과 부딪히지 않게 (scripts/site.mjs)
export function setEnv(env: Env, name: string, value: string): void {
  delete env[OLD_PREFIX + name]
  env[PREFIX + name] = value
}

// 켤 때 한 번: 부딪히는 것이 있으면 던지고, 옛 이름으로만 적힌 것이 있으면 알릴 한 줄, 없으면 null
export function oldEnvNotice(env: Env, names: readonly string[]): string | null {
  const bad = names.filter((n) => clashes(env, n))
  if (bad.length) throw new Error(clashText(bad))
  const old = names.filter((n) => env[OLD_PREFIX + n] !== undefined && env[PREFIX + n] === undefined)
  return old.length ? `옛 이름의 환경 변수를 읽었다: ${old.map((n) => `${OLD_PREFIX}${n} → ${PREFIX}${n}`).join(' · ')}` : null
}
