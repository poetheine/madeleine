// 묶음 싣기(apps/core-api/src/gate/assemble.ts loadParts)가 실을 파일의 실제 자리를 본다 (docs/security/security-gliam-api.md GA5). 돌리는 길은 related.test.ts와 같다
// 임시 폴더에 지어낸 저장소 · 묶음으로만. 임시 폴더의 주소는 일부러 고리를 풀지 않는다 (macOS의 /var → /private/var)
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { loadParts } from '../../core-api/src/gate/assemble.ts'

const TMP = mkdtempSync(join(tmpdir(), 'load-parts-'))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const REPO = join(TMP, 'repo')
const PARTS_DIR = join(REPO, 'parts')
const OUTSIDE = join(TMP, 'repo-outside') // 저장소와 앞 글자가 같은 이웃 폴더
for (const dir of [PARTS_DIR, join(REPO, 'app/api'), OUTSIDE]) mkdirSync(dir, { recursive: true })
const part = (prefix: string) => `export default { prefixes: ['/${prefix}'], env: [], open: () => ({ routes: {}, mount() {} }) }\n`
writeFileSync(join(PARTS_DIR, 'plain.ts'), part('plain'))
writeFileSync(join(REPO, 'app/api/part.ts'), part('app'))
writeFileSync(join(OUTSIDE, 'part.ts'), "globalThis.__outsideRan = true\nexport default {}\n")
symlinkSync(join(REPO, 'app/api/part.ts'), join(PARTS_DIR, 'linked.ts'))
symlinkSync(join(OUTSIDE, 'part.ts'), join(PARTS_DIR, 'away.ts'))
symlinkSync(join(TMP, 'nowhere.ts'), join(PARTS_DIR, 'broken.ts'))
symlinkSync(OUTSIDE, join(REPO, 'away-app'), 'dir')

const url = (path: string) => pathToFileURL(path)
const load = (names: string[], files?: Record<string, URL>, root = url(`${REPO}/`)) => loadParts(names, url(`${PARTS_DIR}/`), files, root)

describe('실을 파일의 실제 자리', () => {
  it('저장소 안의 파일 · 안을 가리키는 고리 · 앱 꾸러미의 자리는 싣고, 없는 파일은 빠진다', async () => {
    const { parts, missing } = await load(['plain', 'linked', 'app', 'none'], { app: url(join(REPO, 'app/api/part.ts')) })
    expect([[...parts.keys()], missing]).toEqual([['plain', 'linked', 'app'], ['none']])
  })
  it('저장소의 주소 끝에 /가 없어도 같다', async () => {
    expect([...(await load(['plain'], undefined, url(REPO))).parts.keys()]).toEqual(['plain'])
  })
  it('밖을 가리키는 고리면 이름을 적고 멈춘다 — 파일이 고리여도, 앞 폴더가 고리여도. 밖의 코드는 돌지 않는다', async () => {
    await expect(load(['plain', 'away'])).rejects.toThrow(/「away」의 실제 파일이 저장소 밖이다/)
    await expect(load(['app'], { app: url(join(REPO, 'away-app/part.ts')) })).rejects.toThrow(/「app」의 실제 파일이 저장소 밖이다/)
    expect('__outsideRan' in globalThis).toBe(false)
  })
  it('가리키는 곳이 없는 고리는 빠지지 않고 멈춘다 (전과 같다)', async () => {
    await expect(load(['broken'])).rejects.toThrow(/「broken」의 파일이 있는데 읽다가 멈췄다/)
  })
  it('저장소를 따로 주지 않으면 이 저장소다 — 임시 폴더의 묶음은 싣지 않는다', async () => {
    await expect(loadParts(['plain'], url(`${PARTS_DIR}/`))).rejects.toThrow('저장소 밖이다')
  })
})
