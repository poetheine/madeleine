import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { distOf, type BookSite } from './books.ts'
import { ledgerOf } from './folder.ts'

// 원문의 쪽 위에 서는 한 줄 (이슈 #217, docs/spec/spec-book-reading.md 3 · 4절): 뽑은 때, 원본이 그 뒤에 바뀌었으면 그 말.
// 열 때마다 달라지므로 지은 쪽에 굳히지 않고, 화면 서버가 쪽을 내줄 때 본문 안의 빈 칸에 넣는다. 수와 때만 — 파일 이름은 넣지 않고, 원고의 글은 읽지 않는다 (BK7 ③)
const SLOT = '<p class="docs-drawn"></p>' // theme/Layout.tsx가 그리는 빈 칸. 글에서는 HTML이 꺼져 있어 같은 것이 나오지 않는다
// 404 쪽은 미리 그린 본문이 없다 → 숨긴 줄을 곁에 두고 화면이 붙을 때 읽는다 (거기서 다른 장으로 옮겨도 한 줄이 선다)
const EMPTY = '<div id="app"></div>'
export const fillDrawn = (html: string, line: string) =>
  html.includes(SLOT) ? html.replace(SLOT, () => `<p class="docs-drawn">${line}</p>`) : html.replace(EMPTY, () => `${EMPTY}<p class="docs-drawn" hidden>${line}</p>`)

const SOURCES = ['content', 'shots'] // 책 폴더에서 원고와 그림이 사는 자리

// since보다 늦게 바뀐 파일의 수. 고리는 따라가지 않고, 숨은 파일은 세지 않는다
function newerThan(dir: string, since: number): number {
  let n = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue
    const at = join(dir, e.name)
    if (e.isDirectory()) n += newerThan(at, since)
    else if (e.isFile() && lstatSync(at).mtimeMs > since) n++
  }
  return n
}
const quiet = <T>(read: () => T): T | null => {
  try {
    return read()
  } catch {
    return null // 폴더가 없거나 쓰는 중이다
  }
}

// 실은 글의 뽑은 때는 장부에서(싣기가 적는다), 원본이 더 새것인지는 책 폴더의 지금 .built.json과 견주어. 모르면 말하지 않는다
export function drawnLine({ data, writing, site }: { data: string; writing: string | null; site: BookSite }): string | null {
  const drawn: unknown = quiet(() => (JSON.parse(readFileSync(ledgerOf(distOf(data, site), site), 'utf8')) as { drawn?: unknown }).drawn)
  if (typeof drawn !== 'number' || !Number.isFinite(drawn)) return null
  if (writing !== null) {
    const book = join(writing, site.dir)
    const built = quiet(() => lstatSync(join(book, dirname(site.src), '.built.json')).mtimeMs)
    const newer = built === null ? 0 : SOURCES.reduce((n, d) => n + (quiet(() => newerThan(join(book, d), built)) ?? 0), 0)
    if (newer > 0) return `원본이 더 새것이다 (파일 ${newer}개). 다시 뽑아야 새 글이 보인다`
  }
  const at = new Date(drawn)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${at.getMonth() + 1}월 ${at.getDate()}일 ${two(at.getHours())}:${two(at.getMinutes())}에 뽑은 글`
}
