// 홈 카드를 저장하는 길의 문지기 (docs/security/security-home-cards.md HC1 ~ HC3). server.ts의 문과 길 안에서 같은 함수로 두 번 본다.
// 엄한 판정은 남의 웹 페이지를 막는다. 이 PC의 다른 프로그램은 머리를 꾸밀 수 있어 막지 못한다 (T5)
import { fileURLToPath } from 'node:url'
import { homeDirOf } from '@madeleine/db'
import { strictDenyReason } from '../gate/same-screen.ts'
import type { Site } from '../site.ts'
import { inUserFolder, within } from '../user-folder-guard.ts'

// 정확한 길 모양만 (HC2). 페르소나는 길 안에서 저장소의 홈 목록과 견준다
//   read = 날것과 지문 · save = 동작의 목록을 한 번에 · accept = 기다리는 카드 하나 받아들이기 · revert = 앞 모습으로 · seen = 새 카드 · 바뀐 카드 하나를 봤다 · undo = 직전 저장을 통째로 되돌리기
export const HOME_ACTIONS = ['read', 'save', 'accept', 'revert', 'seen', 'undo'] as const
export type HomeAction = (typeof HOME_ACTIONS)[number]
export const HOME_WRITE_RE = new RegExp(`^/api/home/([a-z][a-z0-9-]{0,40})/(${HOME_ACTIONS.join('|')})$`)
export const isHomeWrite = (method: string, path: string) => method.toUpperCase() === 'POST' && HOME_WRITE_RE.test(path)

const REPO = fileURLToPath(new URL('../../../../', import.meta.url))

// 내 카드 폴더. 개발 사이트는 MADELEINE_HOME_DIR를 따로 줄 때만 — 사용자의 자료 폴더 전체와 저장소 안을 적은 것은 주지 않은 것으로 친다 (null = 저장소의 기본만 · 저장은 403)
export function myHomeDir(site: Site, raw: string | undefined, home?: string): string | null {
  if (site.id === 'team' && raw === undefined) return null
  const dir = homeDirOf(raw, home)
  if (site.id !== 'team') return dir
  return inUserFolder(dir, home) || within(dir, REPO) ? null : dir
}

// 저장하는 자리. 쓰는 사이트는 정해진 폴더에만 (MADELEINE_HOME_DIR로 옮긴 자리는 읽기만). own = 사용자의 정해진 폴더 — 읽기가 열려 있던 권한을 좁혀도 되는 자리 (HC11)
export type HomePlace = { dir: string; own: boolean }
export function homeWritePlace(site: Site, raw: string | undefined, home?: string): HomePlace | null {
  if (site.id === 'author') return raw === undefined ? { dir: homeDirOf(undefined, home), own: true } : null
  const dir = myHomeDir(site, raw, home)
  return dir === null ? null : { dir, own: false }
}

export const HOME_CLOSED_REASON = '이 사이트는 홈 카드를 저장하지 않는다 (쓰는 사이트는 정해진 폴더에만, 개발 사이트는 시험용 폴더 MADELEINE_HOME_DIR을 따로 줄 때만)'
export const homeDenyReason = (place: HomePlace | null, secFetchSite: string | undefined, origin: string | undefined, origins: Set<string>): string | null =>
  strictDenyReason(secFetchSite, origin, origins) ?? (place ? null : HOME_CLOSED_REASON)
