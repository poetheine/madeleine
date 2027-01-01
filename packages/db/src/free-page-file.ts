// 자유 페이지의 파일 읽기 (이슈 #240 단위 1, docs/security/security-free-pages.md FP1 ~ FP5). 꼴과 검사는 schemas/free-page-schema.ts
// 자리는 사용자 폴더의 free-pages/<id>.json (정의)과 free-pages/<id>/<주인>.json (카드). home/ 밖이고 페이지마다 폴더 하나다. 읽기만 한다 — 폴더도 파일도 만들지 않는다
// API(apps/core-api/src/free-pages.ts)와 pnpm schema:check(scripts/free-pages-check.ts)가 함께 쓴다
// 까닭 글에는 꼴이 맞는 id와 칸의 자리까지만 싣는다. 꼴이 틀린 파일은 이름을 적지 않고 몇 개인지만
import { lstatSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { byOrder, checkFreePage, FREE_PAGE_LIMITS, freePageBoard, toFreePage, type FreePageDef } from '../../../schemas/free-page-schema.ts'
import { isFreePageId } from '../../../schemas/my-persona-schema.ts'
import type { PageSchema } from '../../../schemas/page-schema.ts'
import { CONFIRMED_DIR, layer, withMyCards, withMyPictures, type LookAt, type MyHome } from './home-file.ts'
import { lookFolder, readJson } from './json-folder.ts'
import { userDir } from './user-dir.ts'

export type { FreePageDef }
export const FREE_PAGES_DIR = 'free-pages' // 사용자 폴더 아래의 이름

// 잘못 적으면(상대 경로 · 빈 값) 던진다 — 몰래 기본 자리로 돌아가지 않게
export function freePagesDirOf(raw: string | undefined, home = homedir()): string {
  if (raw === undefined) return join(userDir(home), FREE_PAGES_DIR)
  if (!raw || !isAbsolute(raw)) throw new Error('MADELEINE_FREE_PAGES_DIR는 절대 경로여야 한다')
  return resolve(raw)
}

// pages에는 치운 것도 든다 — deleted로 가른다. 차례는 order, 같으면 id. wrong = 틀린 파일의 수 (까닭의 수와 다를 수 있다)
// seen = 그 파일의 지문. 고칠 때 그사이 바뀌었는지 견준다
export type FreePageRead = { pages: (FreePageDef & { seen: string })[]; wrong: number; problems: string[] }

export function readFreePages(dir: string): FreePageRead {
  const { names, problems } = lookFolder(dir, '페이지', FREE_PAGE_LIMITS.files)
  const ids = names.map((n) => n.slice(0, -'.json'.length)).filter(isFreePageId)
  const odd = names.length - ids.length
  if (odd) problems.push(`이름이 틀린 파일 ${odd}개는 읽지 않았다 — 파일 이름은 b- + 소문자나 숫자 여덟 자.json`)
  let wrong = odd
  const pages: FreePageRead['pages'] = []
  for (const id of ids) {
    const read = readJson(join(dir, `${id}.json`), FREE_PAGE_LIMITS.bytes)
    if (read === null) continue // 읽는 사이에 없어짐
    const why = 'why' in read ? [read.why] : checkFreePage(read.raw, id)
    if (why.length) {
      wrong++
      problems.push(`${id}.json: ${why.join(' / ')}`)
    } else {
      const { raw, print } = read as { raw: Record<string, unknown>; print: string }
      pages.push({ ...toFreePage(raw), seen: print })
    }
  }
  return { pages: pages.sort(byOrder), wrong, problems }
}

// 하나의 까닭 (고친 글을 쓰기 전에)
export const freePageProblems = (raw: unknown, id: string): string[] => checkFreePage(raw, id)
// 하나만 읽는다. raw = 파일의 날것 (고칠 때 여기서 시작한다). 치운 것도 준다 — def.deleted로 가른다
export type FreePageOne = { raw: Record<string, unknown>; def: FreePageDef; seen: string }
export function readFreePage(dir: string, id: string): FreePageOne | 'none' | 'bad' {
  if (!isFreePageId(id) || kindAt(dir) !== 'folder') return 'none' // 파일 이름이 되므로 꼴부터
  const read = readJson(join(dir, `${id}.json`), FREE_PAGE_LIMITS.bytes)
  if (read === null) return 'none'
  if ('why' in read || freePageProblems(read.raw, id).length) return 'bad'
  const raw = read.raw as Record<string, unknown>
  return { raw, def: toFreePage(raw), seen: read.print }
}
// 열 수 있는 것만. 없거나 · 틀렸거나 · 치웠으면 null — 셋을 가르지 않는다 (FP8)
export function openFreePage(dir: string | null, id: string): FreePageDef | null {
  const one = dir === null ? 'none' : readFreePage(dir, id)
  return typeof one === 'string' || one.def.deleted !== undefined ? null : one.def
}

// 그 페이지의 카드 폴더. 자리는 읽은 정의의 id에서만 만든다. bad = 폴더가 아니거나 고리다 — 읽지도 쓰지도 않는다
export function freePageFolder(dir: string, id: string): { at: string; is: 'none' | 'folder' | 'bad' } {
  const at = join(dir, id)
  const is = kindAt(at)
  return { at, is: is === 'none' ? is : is === 'folder' && kindAt(join(at, CONFIRMED_DIR)) !== 'other' ? is : 'bad' }
}
export const BAD_FOLDER = '카드 폴더가 보통 폴더가 아니다 — 연결(심볼릭 링크)은 읽지 않는다'

// 그 페이지의 카드. 홈의 읽기는 파일만 보므로 폴더를 먼저 본다: 고리면 그 너머(주인의 진짜 홈일 수 있다)를 읽지 않는다 (FP5)
export function freePageCards(dir: string, def: Pick<FreePageDef, 'id' | 'owner'>, pages: PageSchema[]): MyHome {
  const board = freePageBoard(def)
  const { at, is } = freePageFolder(dir, def.id)
  if (is === 'bad') return layer(board, pages, { state: 'bad', why: BAD_FOLDER })
  return withMyCards(board, pages, is === 'none' ? null : at)
}
// 그림 파일까지 본 것 (home-file.ts)
export async function freePagePictures(dir: string, def: Pick<FreePageDef, 'id' | 'owner'>, pages: PageSchema[], lookAt: LookAt): Promise<MyHome> {
  const { at, is } = freePageFolder(dir, def.id)
  return is === 'folder' ? withMyPictures(freePageBoard(def), pages, at, lookAt) : freePageCards(dir, def, pages)
}

function kindAt(at: string): 'none' | 'folder' | 'other' {
  try {
    return lstatSync(at).isDirectory() ? 'folder' : 'other' // lstat은 고리를 따라가지 않는다
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'none' : 'other'
  }
}
