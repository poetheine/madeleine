// 받은 사람이 켜는 명령의 조각들 (docs/spec/spec-public-start.md, docs/security/security-public-start.md ST1 ~ ST4 · ST7 · ST12). 실제로 켜 보는 것은 start.test.ts
// 지어낸 홈과 임시 폴더에서만 돈다
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { otherPort, portTaken } from '../../core-api/start/ports-free.ts'
import { needOf, printOf, swapIn, whenSwapped } from '../../core-api/start/screen.ts'
import { dbReadOnlyOf, terminalOnOf } from '../../core-api/src/gate/origin.ts'
import { myHomeDir } from '../../core-api/src/home/gate.ts'
import { SITES } from '../../core-api/src/site.ts'
import { isEmbedded } from '../../../packages/db/src/db-choice.ts'
import { DbStop } from '../../../packages/db/src/db-stop.ts'
import { moveDir } from '../../../packages/db/src/file-moves.ts'
import { homeDirOf } from '../../../packages/db/src/home-file.ts'
import { dbPlaceOf } from '../../../packages/db/src/open.ts'
import { guardedDirs, inUserFolder } from '../../../packages/db/src/places.ts'
import { tilde } from '../../../packages/db/src/tilde.ts'
import { claimUserDir, configOf, configPort, DOCS_LANGUAGE_BAD, docsLanguageOf, LAYOUT, LAYOUT_FILE, lookUserDir, portOf, USER_MARK, userDir } from '../../../packages/db/src/user-dir.ts'
import { PUBLIC, USER_FOLDER } from '../../../packages/db/src/user-folder.ts'
import { bookPlacesOf } from '../../../packages/db/src/book-places.ts'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'start-parts-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const posix = process.platform !== 'win32'
let n = 0
const fresh = () => {
  const d = join(TMP, String(n++))
  mkdirSync(d)
  return d
}
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true })
    writeFileSync(join(dir, f), text)
  }
  return dir
}
const why = (go: () => unknown): string => {
  try {
    go()
  } catch (e) {
    return e instanceof DbStop ? e.message : `DbStop이 아니다: ${e}`
  }
  return '던지지 않았다'
}

describe('자료 폴더의 자리 (ST1 · ST2)', () => {
  const home = fresh()
  const given = (dir: string) => ({ MADELEINE_DATA_DIR: dir })
  it('이 저장소에서는 변수를 받지 않고 멈춘다 — API도, 아무 파일도 만들지 않고', () => {
    const to = join(TMP, 'moved-none')
    for (const raw of [to, '']) expect(why(() => userDir(home, given(raw), { own: false }))).toContain('받지 않는다')
    expect(userDir(home, {})).toBe(join(home, USER_FOLDER))
    if (PUBLIC) return
    const api = spawnSync(process.execPath, ['src/server.ts'], { cwd: join(ROOT, 'apps/core-api'), env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ...given(to) }, encoding: 'utf8', timeout: 30_000 })
    expect([api.status, api.stderr.trim(), api.stdout]).toEqual([1, '이 저장소에서는 MADELEINE_DATA_DIR를 받지 않는다 → 변수를 지운다', ''])
    expect([existsSync(to), readdirSync(home)]).toEqual([false, []])
  })
  it('공개판: 절대 경로의 다른 폴더만. 잘못된 자리는 멈추고 아무것도 만들지 않는다', () => {
    const own = { own: true, root: join(TMP, 'repo') }
    const ok = join(TMP, 'mine')
    expect([userDir(home, given(ok), own), userDir(home, given(`${ok}/`), own)]).toEqual([ok, ok])
    for (const bad of ['', 'mine', './mine', '~/mine', '/', home, `${home}/`, own.root, join(own.root, 'x'), join(home, '.gliam'), join(home, '.madeleine/x'), join(home, '.MADELEINE'), join(home, 'Dropbox/x'), join(home, 'Library/Mobile Documents/x')]) expect([bad, why(() => userDir(home, given(bad), own)) !== '던지지 않았다' && !why(() => userDir(home, given(bad), own)).startsWith('DbStop이')]).toEqual([bad, true])
    expect([existsSync(ok), readdirSync(home)]).toEqual([false, []])
  })
  it('막이는 기본 두 이름과 옮긴 자리를 함께 막는다', () => {
    const env = given(join(TMP, 'mine'))
    expect(guardedDirs(home, env)).toEqual([join(home, '.gliam'), join(home, '.madeleine'), join(TMP, 'mine')])
    for (const p of ['home', 'x/y']) expect([inUserFolder(join(TMP, 'mine', p), home, '', env), inUserFolder(join(home, '.madeleine', p), home, '', env), inUserFolder(join(TMP, 'mine2', p), home, '', env)]).toEqual([true, true, false])
    vi.stubEnv('MADELEINE_DATA_DIR', join(TMP, 'mine'))
    expect([myHomeDir(SITES.team, join(TMP, 'mine/home'), home), myHomeDir(SITES.team, join(TMP, 'other'), home)]).toEqual([null, join(TMP, 'other')])
    vi.unstubAllEnvs()
    for (const bad of [join(TMP, 'mine')]) expect(why(() => dbPlaceOf({ ...env, MADELEINE_DB: 'embedded', MADELEINE_DB_DIR: bad }, 'team', { home, fallback: 'embedded' }))).toContain('둘 수 없는 자리')
    expect(why(() => dbPlaceOf({ ...env, MADELEINE_DB: 'embedded', MADELEINE_DB_DIR: join(TMP, 'mine/db') }, 'team', { home, fallback: 'postgres' }))).toContain('내 자료 폴더 안')
    expect(homeDirOf(undefined, home)).toBe(join(home, USER_FOLDER, 'home'))
  })
})

describe('우리 폴더인가 (ST3)', () => {
  it('남의 파일이 하나라도 있으면 멈추고 내용 · 권한 · 시각이 그대로다. 링크 · 파일 자리도 멈춘다', () => {
    const dir = put(fresh(), { 'theirs.txt': 'x', 'config.json': '{}' })
    chmodSync(dir, 0o755)
    const before = statSync(dir)
    for (const go of [() => lookUserDir(dir), () => claimUserDir(dir, true)]) expect(why(go)).toContain('다른 프로그램의 폴더가 이미 있다')
    const now = statSync(dir)
    expect([now.mode, now.mtimeMs, readdirSync(dir).sort()]).toEqual([before.mode, before.mtimeMs, ['config.json', 'theirs.txt']])
    const at = fresh()
    symlinkSync(dir, join(at, 'link'))
    writeFileSync(join(at, 'file'), '')
    expect([why(() => claimUserDir(join(at, 'link'), true)), why(() => claimUserDir(join(at, 'file'), true))]).toEqual([expect.stringContaining('심볼릭 링크'), expect.stringContaining('폴더가 아닌 것')])
  })
  it('없거나 · 비었거나 · config.json만 들었으면 우리 것으로 삼는다. 폴더 0700 · 표지 0600, 다시 해도 같다', () => {
    const bases = { none: join(fresh(), 'deep/mine'), empty: fresh(), config: put(fresh(), { 'config.json': '{ "port": 19140 }' }), finder: put(fresh(), { '.DS_Store': '' }) }
    for (const [name, dir] of Object.entries(bases)) {
      expect([name, lookUserDir(dir)]).toEqual([name, name === 'none' ? 'none' : 'empty'])
      for (let i = 0; i < 2; i++) claimUserDir(dir, true)
      expect([name, lookUserDir(dir)]).toEqual([name, 'ours'])
      if (posix) expect([name, (statSync(dir).mode & 0o777).toString(8), (statSync(join(dir, USER_MARK)).mode & 0o777).toString(8)]).toEqual([name, '700', '600'])
    }
    put(bases.empty, { 'anything.txt': 'x' }) // 우리 것이 된 뒤에는 무엇이 들어도 된다
    expect(lookUserDir(bases.empty)).toBe('ours')
  })
  it('이 저장소에서는 보지도 만들지도 않는다', () => {
    const dir = put(fresh(), { 'theirs.txt': 'x' })
    claimUserDir(dir, false)
    claimUserDir(join(dir, 'none'), false)
    expect(readdirSync(dir)).toEqual(['theirs.txt'])
  })
})

describe('구조 번호 (docs/spec/spec-folder-layout.md)', () => {
  const NOW = `{ "layout": ${LAYOUT} }\n`
  const layoutOf = (dir: string) => readFileSync(join(dir, LAYOUT_FILE), 'utf8')
  // 폴더 안 모든 것의 이름 · 내용 · 권한 · 시각
  const all = (dir: string) => [statSync(dir).mtimeMs, statSync(dir).mode, ...(readdirSync(dir, { recursive: true, encoding: 'utf8' }) as string[]).sort().map((f) => {
    const st = lstatSync(join(dir, f))
    return [f, st.mtimeMs, st.mode, st.isFile() ? readFileSync(join(dir, f), 'utf8') : '']
  })]
  const old = (more: Record<string, string> = {}) => put(fresh(), { [USER_MARK]: 'x', 'config.json': '{}', 'home/ceo.json': '{"persona":"ceo"}', 'db/PG_VERSION': '17', ...more })
  it('새 폴더 · 번호가 없는 옛 폴더에는 지금 번호를 쓴다. 다시 해도 같고 임시 파일이 남지 않는다', () => {
    for (const dir of [join(fresh(), 'mine'), fresh(), old()]) {
      const before = existsSync(dir) ? readdirSync(dir) : []
      for (let i = 0; i < 2; i++) claimUserDir(dir, true)
      expect([layoutOf(dir), readdirSync(dir).sort()]).toEqual([NOW, [...new Set([...before, USER_MARK, LAYOUT_FILE])].sort()])
      if (posix) expect((statSync(join(dir, LAYOUT_FILE)).mode & 0o777).toString(8)).toBe('600')
    }
  })
  it('보기만 하는 자리는 옛 폴더에도 쓰지 않는다. 아는 번호는 그대로 둔다', () => {
    const dir = old()
    const before = all(dir)
    expect([lookUserDir(dir), all(dir)]).toEqual(['ours', before])
    const known = old({ [LAYOUT_FILE]: '\uFEFF{"layout":1,"more":true}' })
    claimUserDir(known, true)
    expect(layoutOf(known)).toBe('\uFEFF{"layout":1,"more":true}')
  })
  it('더 큰 번호 · 읽을 수 없는 것: 멈추고 폴더의 아무것도 바뀌지 않는다. 파일 속 값을 옮기지 않는다', () => {
    const newer = ['{"layout":2}', '{"layout":2.0}', '{"layout":999999}']
    const bad = ['{"layout":0}', '{"layout":-1}', '{"layout":1.5}', '{"layout":"1"}', '{"layout":"비밀표식"}', '{"layout":null}', '{}', '[]', 'null', '1', '', '{"layout":', '비밀표식', `{"layout":1,"x":"${'가'.repeat(5000)}"}`]
    for (const text of [...newer, ...bad]) {
      const dir = old({ [LAYOUT_FILE]: text })
      if (posix) chmodSync(dir, 0o755) // 권한도 좁히지 않는다
      const before = all(dir)
      for (const go of [() => lookUserDir(dir), () => claimUserDir(dir, true)]) {
        const said = why(go)
        expect([text.slice(0, 20), said.includes(newer.includes(text) ? '더 새 버전' : '읽지 못했다'), /비밀표식|999999/.test(said), all(dir)]).toEqual([text.slice(0, 20), true, false, before])
      }
    }
  })
  it.runIf(posix)('링크 · 끊긴 링크 · 폴더면 따라가지 않고 멈춘다', () => {
    const real = put(fresh(), { 'n.json': NOW })
    for (const make of [(p: string) => symlinkSync(join(real, 'n.json'), p), (p: string) => symlinkSync(join(real, 'none'), p), (p: string) => mkdirSync(p)]) {
      const dir = old()
      make(join(dir, LAYOUT_FILE))
      const before = all(dir)
      expect([why(() => claimUserDir(dir, true)).includes('읽지 못했다'), all(dir), readdirSync(real)]).toEqual([true, before, ['n.json']])
    }
  })
  it('여러 프로그램이 함께 켜져도 모두 되고 온전한 파일 하나다', async () => {
    const code = `import { claimUserDir } from ${JSON.stringify(pathToFileURL(join(ROOT, 'packages/db/src/user-dir.ts')).href)}\nwhile (Date.now() < Number(process.argv[2])) {}\nclaimUserDir(process.argv[1], true)`
    for (const dir of [join(fresh(), 'mine'), old()]) {
      const at = String(Date.now() + 1500)
      const codes = await Promise.all(Array.from({ length: 6 }, () => new Promise((done) => spawn(process.execPath, ['--input-type=module', '-e', code, dir, at], { stdio: 'ignore' }).on('close', done))))
      expect([codes, layoutOf(dir), readdirSync(dir).filter((f) => f.endsWith('.tmp'))]).toEqual([Array(6).fill(0), NOW, []])
    }
  }, 60_000)
  it('이 저장소에서는 쓰지도 보지도 않는다', () => {
    const dir = old({ [LAYOUT_FILE]: '{"layout":9}' })
    const none = old()
    claimUserDir(dir, false)
    claimUserDir(none, false)
    expect([layoutOf(dir), existsSync(join(none, LAYOUT_FILE))]).toEqual(['{"layout":9}', false])
  })
})

describe('문서의 시작 언어 (#204 — config.json의 docsLanguage)', () => {
  const of = (text: string, own = true) => docsLanguageOf(put(fresh(), { 'config.json': text }), own)
  it('없으면 null(브라우저 언어) · ko · en. 다른 값은 멈추지 않고 bad — 알리는 글에 적은 값이 없다', () => {
    expect([of('{}'), of('{ "port": 19130 }'), of('{ "docsLanguage": "ko" }'), of('{ "port": 19130, "docsLanguage": "en" }'), docsLanguageOf(join(fresh(), 'none'), true)]).toEqual([
      { lang: null, bad: false },
      { lang: null, bad: false },
      { lang: 'ko', bad: false },
      { lang: 'en', bad: false },
      { lang: null, bad: false },
    ])
    for (const bad of ['"KO"', '"ko-KR"', '"kr"', '"secret-word"', '""', 'null', '1', '["ko"]', '{"ko":1}', 'true']) expect([bad, of(`{ "docsLanguage": ${bad} }`)]).toEqual([bad, { lang: null, bad: true }])
    expect(DOCS_LANGUAGE_BAD).not.toMatch(/secret-word/)
    expect(DOCS_LANGUAGE_BAD.includes('\n')).toBe(false)
  })
  it('칸이 있어도 번호 · 원고는 그대로 읽는다. 이 저장소(own 거짓)는 읽지 않는다', () => {
    const dir = put(fresh(), { 'config.json': '{ "port": 19130, "writing": "~/글", "docsLanguage": "nope" }' })
    expect([configPort(dir), configOf(dir).writing, docsLanguageOf(dir, false), of('{ "docsLanguage": "ko" }', false)]).toEqual([19130, '~/글', { lang: null, bad: false }, { lang: null, bad: false }])
    expect(why(() => configPort(put(fresh(), { 'config.json': '{ "docsLanguag": "ko" }' })))).toContain('아는 칸은 port · writing · docsLanguage · sessions다')
  })
})

describe('번호 (ST4)', () => {
  const of = (text: string) => configPort(put(fresh(), { 'config.json': text }))
  it('정수 1024 ~ 65531만. 다른 것은 멈추고, 오류 글에 내용이 없다', () => {
    expect([of('{ "port": 19130 }'), of('{"port":1024}'), of('{"port":65531}'), of('\uFEFF{ "port": 2000 }\r\n'), of('{}'), configPort(fresh())]).toEqual([19130, 1024, 65531, 2000, null, null])
    for (const bad of ['{"port":"19130"}', '{"port":"1@example.invalid:80"}', '{"port":0}', '{"port":80}', '{"port":65532}', '{"port":1.5}', '{"port":19130.0}', '{"port":1.913e4}', '{"port":null}', '{"port":[19130]}', '{"port":-19130}', '{"port":true}', '{"port":19130,"host":"0.0.0.0"}', '[19130]', '19130', 'null', '', '{ port: 19130 }', '{"secret-word":1}']) {
      const text = why(() => of(bad))
      expect([bad, text.includes('→ { "port": 19140, "writing": "/내/원고 폴더" }처럼 적는다'), /secret-word|example|0\.0\.0\.0/.test(text)]).toEqual([bad, true, false])
    }
    expect([portOf('19130'), portOf('019130'), portOf('19130 '), portOf('1e4'), portOf('')]).toEqual([19130, null, null, null, null])
  })
  it('링크 · 큰 파일 · 폴더는 읽지 않는다', () => {
    const good = put(fresh(), { 'config.json': '{ "port": 19130 }' })
    const link = fresh()
    symlinkSync(join(good, 'config.json'), join(link, 'config.json'))
    const folder = fresh()
    mkdirSync(join(folder, 'config.json'))
    for (const dir of [link, folder, put(fresh(), { 'config.json': `{ "port": 19130 }${' '.repeat(5000)}` })]) expect(why(() => configPort(dir))).toContain('보통 파일이 아니거나 너무 크다')
  })
  it('권하는 번호는 받아들이는 번호다', () => {
    expect([19130, 65521, 65522, 65531].map(otherPort)).toEqual([19140, 65531, 19140, 19140])
    for (const p of [1024, 65531]) expect(portOf(String(otherPort(p)))).not.toBe(null)
  })
  it('번호가 비었나: 빈 것은 null, 듣는 것이 있으면 — 모든 주소에 듣고 있어도 — 찼다', async () => {
    for (const host of ['127.0.0.1', '0.0.0.0']) {
      const s = createServer()
      await new Promise<void>((r) => s.listen(0, host, r))
      const { port } = s.address() as AddressInfo
      expect([host, await portTaken(port)]).toEqual([host, 'used'])
      await new Promise((r) => s.close(r))
      expect([host, await portTaken(port)]).toEqual([host, null])
    }
  })
})

describe('개발 사이트의 쓰기 (ST7)', () => {
  it('고른 DB가 내장일 때만 풀린다. 터미널은 그대로', () => {
    const at = (db: string | undefined, fallback: 'postgres' | 'embedded') => dbReadOnlyOf(SITES.team, undefined, isEmbedded(db, fallback))
    expect([at(undefined, 'postgres'), at('embedded', 'postgres'), at(undefined, 'embedded'), at('postgres', 'embedded')]).toEqual([true, false, false, true])
    for (const bad of ['', 'x', 'Embedded']) expect([at(bad, 'embedded'), at(bad, 'postgres')]).toEqual([true, true]) // 모르는 값이면 막힌 채로 두고 openDb가 멈춘다
    expect(terminalOnOf(SITES.team, undefined)).toBe(false)
  })
})

describe('홈 폴더는 ~로 (ST12)', () => {
  it('경로 · 실제 경로 · 오류의 자리 줄. 옆 폴더는 건드리지 않는다', () => {
    const real = put(fresh(), { 'bob/x': '' })
    symlinkSync(real, join(TMP, 'alias'))
    const home = join(TMP, 'alias/bob')
    for (const h of [home, join(real, 'bob')]) {
      expect(tilde(`자리: ${h}/a.txt에 있다 (${h}) ${h.toUpperCase()}`, home)).toBe('자리: ~/a.txt에 있다 (~) ~')
      expect(tilde(`    at f (file://${h}/a.ts:1:2)`, home)).toBe('    at f (~/a.ts:1:2)')
      expect(tilde(`${h}by/a ${h}-2`, home)).toBe(`${h}by/a ${h}-2`)
    }
    expect([tilde('/a/b', '/'), tilde('/Users/홍길동/x file:///Users/%ED%99%8D%EA%B8%B8%EB%8F%99/y', '/Users/홍길동')]).toEqual(['/a/b', '~/x ~/y'])
  })
  it('Windows의 꼴', () => {
    const home = 'C:\\Users\\홍 길동'
    const url = `file:///C:/Users/${encodeURIComponent('홍')}%20${encodeURIComponent('길동')}`
    expect(tilde(`${home}\\.madeleine\\db c:\\users\\홍 길동\\x C:/Users/홍 길동/y ${url}/a.ts:1 "C:\\\\Users\\\\홍 길동\\\\z"`, home)).toBe('~\\.madeleine\\db ~\\x ~/y ~/a.ts:1 "~\\\\z"')
  })
  it('켜지 않고 멈추는 글은 저절로 줄어든다', () => expect(new DbStop(`${process.env.HOME ?? process.env.USERPROFILE}/x에 있다`).message).toBe('~/x에 있다'))
})

describe('폴더 옮기기', () => {
  it('Windows에서 파일이 잠깐 잡혀 있으면 다시 하고, 다른 까닭이거나 다른 운영체제면 바로 던진다', async () => {
    const failing = (code: string, times: number) => {
      let left = times
      return { calls: () => times - left, rename: () => { if (left-- > 0) throw Object.assign(new Error(code), { code }) } }
    }
    const held = failing('EPERM', 3)
    await moveDir('a', 'b', { platform: 'win32', rename: held.rename, waitMs: 1 })
    await expect(moveDir('a', 'b', { platform: 'win32', rename: failing('EBUSY', 99).rename, waitMs: 1, tries: 4 })).rejects.toThrow('EBUSY')
    await expect(moveDir('a', 'b', { platform: 'win32', rename: failing('ENOSPC', 1).rename, waitMs: 1 })).rejects.toThrow('ENOSPC')
    await expect(moveDir('a', 'b', { platform: 'darwin', rename: failing('EPERM', 1).rename })).rejects.toThrow('EPERM')
  })
})

describe('화면 갈아 끼우기', () => {
  it('소스의 지문: 글 · 이름 · 번호가 바뀌면 다르고, 시험 · 지은 것 · 깔린 꾸러미는 보지 않는다', () => {
    const root = put(fresh(), { 'apps/core/src/a.ts': '1', 'packages/db/src/b.ts': '1', 'schemas/c.json': '1' })
    const first = printOf(root, 19130)
    put(root, { 'apps/core/dist/x.js': '1', 'apps/core/test/a.test.ts': '1', 'apps/core/node_modules/x/i.js': '1', 'apps/core/.cache': '1' })
    expect([printOf(root, 19130) === first, printOf(root, 19140) === first]).toEqual([true, false])
    put(root, { 'apps/core/src/a.ts': '2' })
    expect(printOf(root, 19130)).not.toBe(first)
  })
  it('다 지은 것만 폴더째 바꾼다. index.html이 없으면 앞의 것이 그대로다', async () => {
    const at = fresh()
    const [screen, next] = [join(at, 'start'), join(at, 'next')]
    expect(needOf('p1', screen)).toBe('first')
    await swapIn(put(next, { 'index.html': '1', 'assets/a.js': '1' }), screen, 'p1')
    expect([needOf('p1', screen), needOf('p2', screen)]).toEqual([null, 'changed'])
    await expect(swapIn(put(next, { 'assets/b.js': '2' }), screen, 'p2')).rejects.toThrow('index.html이 없다')
    expect([readFileSync(join(screen, 'index.html'), 'utf8'), needOf('p1', screen)]).toEqual(['1', null])
    await swapIn(put(next, { 'index.html': '2' }), screen, 'p2')
    expect([readdirSync(screen).sort(), readdirSync(at)]).toEqual([['assets', 'index.html', 'source-print.txt'], ['start']])
  })
})

describe('갈아 끼우는 중에 끄면', () => {
  it('끝난 뒤에 끈다 — 이름 바꾸기가 오래 걸려도(Windows) 앞의 것이나 새것 가운데 하나는 온전히 있다', async () => {
    const at = fresh()
    const [screen, next] = [join(at, 'start'), join(at, 'next')]
    put(screen, { 'index.html': '앞' })
    const slow = async (from: string, to: string) => {
      await new Promise((r) => setTimeout(r, 30))
      await moveDir(from, to)
    }
    const swap = swapIn(put(next, { 'index.html': '새' }), screen, 'p', slow)
    await vi.waitFor(() => expect(existsSync(screen)).toBe(false), { interval: 2 }) // 앞의 것을 옮긴 바로 뒤
    await whenSwapped()
    expect([readFileSync(join(screen, 'index.html'), 'utf8'), readdirSync(at)]).toEqual(['새', ['start']])
    await swap
    // 실패해도 앞의 것을 되돌려 놓은 뒤에 끝나고, 던지지 않는다
    let n = 0
    const failing = async (from: string, to: string) => {
      if (++n === 2) throw new Error('막음')
      await slow(from, to)
    }
    const bad = swapIn(put(next, { 'index.html': '더 새' }), screen, 'q', failing)
    bad.catch(() => undefined)
    await whenSwapped()
    expect(readFileSync(join(screen, 'index.html'), 'utf8')).toBe('새')
    await expect(bad).rejects.toThrow('막음')
  })
})

describe('첫 파일 (start.cjs)', () => {
  const file = join(ROOT, 'apps/core-api/start/start.cjs')
  it('옛 문법으로만 쓴다', () => {
    const code = readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '')
    expect(/\b(?:const|let|class|async|await|import|export)\b|=>|`|\?\.|\?\?|\.\.\./.exec(code)).toBe(null)
  })
  const go = (file: string, version?: string) => {
    const home = fresh()
    const fake = put(fresh(), { 'old.cjs': `Object.defineProperty(process.versions, 'node', { value: ${JSON.stringify(version ?? '24.0.0')} })` })
    const r = spawnSync(process.execPath, ['-r', join(fake, 'old.cjs'), file], { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: 'utf8' })
    expect([r.status, r.stdout, readdirSync(home)]).toEqual([1, '', []])
    return r.stderr
  }
  it('옛 Node · 깔지 않은 폴더: 한두 줄로 말하고 아무것도 만들지 않는다', () => {
    for (const v of ['18.20.1', '22.13.0', '8.0.0']) expect(go(file, v)).toBe(`Node 24 이상이 있어야 한다 (지금: ${v})\nhttps://nodejs.org 에서 새 판을 깔고, 터미널을 새로 연 뒤 다시 친다\n`)
    const bare = put(fresh(), { 'apps/core-api/start/start.cjs': readFileSync(file, 'utf8') })
    expect(go(join(bare, 'apps/core-api/start/start.cjs'))).toBe('필요한 꾸러미가 아직 깔려 있지 않다\n이 폴더에서 pnpm install을 먼저 친 뒤 다시 친다\n')
    expect(readdirSync(bare)).toEqual(['apps'])
  })
  it.runIf(!PUBLIC)('이 저장소에서는 켜지 않는다 — 쓰는 사이트의 빌드와 번호에 닿지 않게', () => {
    expect(go(file)).toBe('받은 사람의 판에서 쓰는 명령이다. 이 저장소는 pnpm site:build · site:start · site:api로 켠다\n')
    expect(existsSync(join(ROOT, 'apps/core/dist/start'))).toBe(false)
  })
})

describe('원고 폴더를 고르는 값 (docs/security/security-first-book.md FB20)', () => {
  const at = (config: unknown, env: Record<string, string> = {}, own = true) => {
    const home = fresh()
    const dir = put(join(home, own ? '.madeleine' : '.gliam'), config === undefined ? {} : { 'config.json': JSON.stringify(config), 'user-folder.txt': '' })
    return { home, dir, go: () => bookPlacesOf(home, env, { own, root: join(home, 'code/repo') }) }
  }
  const given = (config: unknown, env?: Record<string, string>, own?: boolean) => { const w = at(config, env, own); const p = w.go(); return [p.given?.replace(w.home, '~') ?? null, p.from] }
  it('환경 변수가 이기고, 빈 변수는 안 준 것이다. 작업하는 저장소는 설정 파일을 읽지 않는다', () => {
    const own = USER_FOLDER === '.madeleine'
    expect(given(undefined, { MADELEINE_WRITING_ROOT: '/x/w' })).toEqual(['/x/w', 'env'])
    expect(given(undefined, { GLIAM_WRITING_ROOT: '~/w' })).toEqual(['~/w', 'env'])
    expect([given({ port: 19130 }, {}, false), given({ writing: '/x' }, {}, false), given(undefined, { MADELEINE_WRITING_ROOT: '' }, false)]).toEqual([['~/code/writing', 'beside'], ['~/code/writing', 'beside'], ['~/code/writing', 'beside']])
    if (!own) return
    expect([given({ port: 19130 }), given(undefined), given({ writing: '~/글' }), given({ writing: '/Volumes/none/w', port: 19130 }), given({ writing: '~/Dropbox/w' })]).toEqual([[null, null], [null, null], ['~/글', 'config'], ['/Volumes/none/w', 'config'], ['~/Dropbox/w', 'config']])
    expect([given({ writing: '/a' }, { MADELEINE_WRITING_ROOT: '/b' }), given({ writing: '/a' }, { MADELEINE_WRITING_ROOT: '' })]).toEqual([['/b', 'env'], ['/a', 'config']])
  })
  it('멈추는 값: 상대 경로 · 제어 글자 · 네트워크 · 자료 폴더와 겹침. 글에 값이 없다', () => {
    const SECRET = 'canary-q7z'
    for (const bad of [SECRET, `./${SECRET}`, `/a\t${SECRET}`, `//${SECRET}/x`, `\\\\${SECRET}\\x`, '~', '/', '~/.gliam', '~/.madeleine/writing', '~/.madeleine/../.madeleine']) {
      const text = why(() => at(undefined, { MADELEINE_WRITING_ROOT: bad }).go())
      expect([bad, text.startsWith('환경 변수 MADELEINE_WRITING_ROOT: '), text.includes(SECRET)]).toEqual([bad, true, false])
    }
    const moved = join(fresh(), 'data')
    expect(why(() => at(undefined, { MADELEINE_DATA_DIR: moved, MADELEINE_WRITING_ROOT: join(moved, 'in') }).go())).toContain('자료 폴더와 겹친다')
    const w = at(undefined)
    mkdirSync(w.dir, { recursive: true })
    symlinkSync(w.dir, join(w.home, 'link'))
    expect(why(() => bookPlacesOf(w.home, { MADELEINE_WRITING_ROOT: join(w.home, 'link') }, { own: true }))).toContain('자료 폴더와 겹친다')
  })
  it.runIf(USER_FOLDER === '.madeleine')('설정의 값도 같은 표를 지나고, 빈 글 · 글자가 아닌 값은 멈춘다', () => {
    for (const bad of ['', 'x', '~', 3, null, ['/a'], { port: 19140 }]) expect([bad, /writing/.test(why(() => at({ writing: bad }).go()))]).toEqual([bad, true])
  })
})
