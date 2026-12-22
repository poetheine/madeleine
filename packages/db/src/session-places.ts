// 세션 기록을 어디서 읽나 — 받은 사람의 판은 자료 폴더 config.json의 sessions 칸에서 (docs/plan/plan-public-session-list.md 정할 것 3).
//   { "sessions": { "folders": { "blog": "~/work/blog" } } }   적은 폴더의 세션만 (이름 → 작업 폴더)
//   { "sessions": { "folders": "all" } }                        기록 폴더의 모든 프로젝트
//   { "sessions": { "folders": …, "claudeDir": "~/other/.claude" } }   Claude Code의 폴더를 옮긴 사람
// 칸이 없으면 꺼져 있다. 틀리게 적었어도 앱을 멈추지 않는다 — 세션 화면만 꺼진 채로 까닭을 말한다. 환경 변수(CLAUDE_CONFIG_DIR 등)는 읽지 않는다.
// 글(오류 · 응답)에 적힌 경로를 싣지 않는다. 이 저장소(own 거짓)는 늘 꺼짐 — 읽을 폴더는 코드가 정한다
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { configOf, lookUserDir, userDir } from './user-dir.ts'
import { PUBLIC } from './user-folder.ts'

// 화면 주소의 칸(세션 하나 = sessions/<이름>/<id>)에 그대로 들어가는 꼴
export const SESSION_ROOT_NAME = /^[A-Za-z0-9-]{1,80}$/
export const SESSION_FOLDERS_MAX = 50

export type SessionsConfig =
  | { state: 'off' } // 칸이 없음
  | { state: 'bad'; why: string } // 꼴이 틀림 — 꺼진 채로 까닭 낱말만 보인다
  | { state: 'on'; folders: 'all' | Record<string, string>; claudeDir: string }

// ~ · ~/… · 절대 경로만. 네트워크 폴더는 받지 않는다 (답이 없으면 목록이 함께 멈춘다)
function placeOf(raw: unknown, home: string): string | null {
  if (typeof raw !== 'string' || !raw) return null
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw) || /^[\\/]{2}/.test(raw)) return null
  const path = raw === '~' ? home : /^~[\\/]/.test(raw) ? join(home, raw.slice(2)) : raw
  return isAbsolute(path) ? resolve(path) : null
}

export function sessionsConfigOf(raw: unknown, home = homedir()): SessionsConfig {
  if (raw === undefined) return { state: 'off' }
  const bad = (why: string): SessionsConfig => ({ state: 'bad', why })
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return bad('sessions는 { "folders": … } 꼴이다')
  const o = raw as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'folders' && k !== 'claudeDir')) return bad('sessions에 모르는 칸이 있다. 아는 칸은 folders · claudeDir다')
  let claudeDir = join(home, '.claude')
  if ('claudeDir' in o) {
    const at = placeOf(o.claudeDir, home)
    if (at === null) return bad('claudeDir는 절대 경로나 ~/로 시작하는 경로다')
    claudeDir = at
  }
  if (o.folders === 'all') return { state: 'on', folders: 'all', claudeDir }
  if (typeof o.folders !== 'object' || o.folders === null || Array.isArray(o.folders)) return bad('folders는 "all"이거나 { "이름": "폴더" }다')
  const entries = Object.entries(o.folders as Record<string, unknown>)
  if (entries.length > SESSION_FOLDERS_MAX) return bad(`folders는 ${SESSION_FOLDERS_MAX}개까지다`)
  const folders: Record<string, string> = {}
  for (const [name, path] of entries) {
    if (!SESSION_ROOT_NAME.test(name)) return bad('folders의 이름은 영문 · 숫자 · 붙임표(-)로 80자까지다')
    const at = placeOf(path, home)
    if (at === null) return bad('folders의 폴더는 절대 경로나 ~/로 시작하는 경로다')
    folders[name] = at
  }
  return { state: 'on', folders, claudeDir }
}

// 켤 때 한 번 읽는다. 받은 사람의 판에서만 — 이 저장소는 늘 꺼짐(읽을 폴더는 코드가 정한다).
// 설정 파일 자체가 깨졌으면 켤 때 이미 멈췄다(gate/first-port.ts). 여기서 다시 깨지면 꺼짐으로 본다
export function sessionsConfig(dir = userDir(), own = PUBLIC, home = homedir()): SessionsConfig {
  if (!own) return { state: 'off' }
  try {
    if (lookUserDir(dir) === 'none') return { state: 'off' }
    return sessionsConfigOf(configOf(dir).sessions, home)
  } catch {
    return { state: 'bad', why: 'config.json을 읽지 못했다' }
  }
}
