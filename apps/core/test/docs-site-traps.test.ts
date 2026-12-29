// 글은 코드가 되지 않는다 (이슈 #176, docs/security/security-docs-on-site.md DS1 · DS2 · DS7 ⑤). 문서 서버의 실제 설정으로 지어낸 글 폴더를 정말로 짓는다 — 한 번에 몇 초.
// 지은 것은 git이 안 보는 apps/docs-server/dist 아래의 임시 폴더에 두고 지운다 (react를 그 앱에서 찾으므로 이 자리여야 한다). 떠 있는 서버 · 작가의 결과(dist/docs)에는 닿지 않는다
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { folderState, liveOf, makeDocs } from '../../docs-server/make.ts'
import { SITES } from '../../docs-server/sites.ts'

const APP = new URL('../../docs-server/', import.meta.url).pathname
const make = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true })
    writeFileSync(join(dir, f), text)
  }
}
type Built = { ok: boolean; said: string; ran: string[]; text: string; page: (name: string) => string }
// files를 글 폴더로 짓는다. ran(이름) = 함정이 돌면 파일을 남기는 코드 한 줄 — 짓는 동안 돌았는지 본다
function build(files: (ran: (name: string) => string) => Record<string, string>, { more, uncommitted = [] }: { more?: (src: string, root: string) => void; uncommitted?: string[] } = {}): Built {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'docs-trap-')))
  mkdirSync(join(APP, 'dist'), { recursive: true })
  const next = mkdtempSync(join(APP, 'dist/next-trap-'))
  try {
    const [src, marks] = [join(root, 'docs'), join(root, 'marks')]
    mkdirSync(marks)
    make(src, { 'README.md': '# 목차\n\n글\n', ...files((name) => `globalThis.process?.getBuiltinModule?.('node:fs').writeFileSync(${JSON.stringify(join(marks, name))}, '돌았다')`) })
    more?.(src, root)
    const committed = readdirSync(src, { recursive: true }).map(String).filter((f) => !uncommitted.includes(f))
    writeFileSync(join(next, 'order.json'), JSON.stringify({ mode: 'committed', src, skip: uncommitted.filter((f) => f.endsWith('.md')), skipDirs: [], committed }))
    const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'LANG'].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])))
    const r = spawnSync(process.execPath, [join(APP, 'build.ts'), next], { cwd: APP, encoding: 'utf8', env: { ...env, NODE_ENV: 'production' }, timeout: 60_000 })
    const out = join(next, 'out')
    const all = existsSync(out) ? readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()) : []
    const text = all.map((e) => `${e.name}\n${readFileSync(join(e.parentPath, e.name), 'utf8')}`).join('\n')
    const pages = new Map(all.map((e) => [join(e.parentPath, e.name).slice(out.length + 1), readFileSync(join(e.parentPath, e.name), 'utf8')]))
    return { ok: r.status === 0, said: `${r.stdout}${r.stderr}`, ran: readdirSync(marks), text, page: (name) => pages.get(name) ?? '' }
  } finally {
    rmSync(next, { recursive: true, force: true })
    rmSync(root, { recursive: true, force: true })
  }
}

describe('글이 코드가 되면 짓기를 멈춘다 (DS1)', () => {
  const stops: [string, (ran: (n: string) => string) => string, string][] = [
    ['줄 맨 앞의 <script> 덩이', (ran) => `# 글\n\n<script>\n${ran('script')}\n</script>\n`, '<script> 덩이'],
    ['::: react 상자', (ran) => `# 글\n\n::: react\n{${ran('raw')}}\n:::\n`, '코드로 읽힌'],
    ['이름 없는 꺾쇠 안의 식', (ran) => `# 글\n\n<>{${ran('fragment')}}</>\n`, '코드로 읽힌'],
    ['줄 맨 앞의 <style> 덩이', () => '# 글\n\n<style>\nbody { display: none }\n</style>\n', ''],
    ['글 머리 ---js', (ran) => `---js\n{ title: (${ran('matter')}, 'x') }\n---\n# 글\n`, '글 머리의 코드'],
    ['글 머리 ---JavaScript', (ran) => `---JavaScript\n{ title: (${ran('matter2')}, 'x') }\n---\n# 글\n`, '글 머리의 코드'],
  ]
  for (const [name, text, why] of stops)
    it(name, () => {
      const r = build((ran) => ({ 'trap.md': text(ran) }))
      expect(r.ran).toEqual([])
      if (why) {
        expect([r.ok, r.said.includes(why), r.said.includes('trap.md')]).toEqual([false, true, true])
      } else expect(r.ok && r.text.includes('body { display: none }') && r.text.includes('__vpStyles__')).toBe(false) // 글자로 보이거나 멈추거나
    }, 90_000)
})

describe('막지 않아도 되는 것은 글자로만 (DS1 · DS2)', () => {
  it('꺾쇠 · 끼워 넣기 · 중괄호 속성 · head 칸 · 글 폴더의 설정과 public', () => {
    const r = build(
      (ran) => ({
        'a.md': ['---', 'head:', '  - [script, {}, "HEAD_TRAP"]', '---', '# 글', '', `글 <b title="x">{${ran('expr')}}</b> 끝`, '', `<Foo bar={${ran('jsx')}} />`, '', '글 가운데 <script>INLINE</script>', '', '```html', '<script>FENCED</script>', '```', '', '문단 {onclick="ATTR_TRAP"}', '', '<!--@include: ../secret.md-->', '', '<<< ../secret.md', '', '> <script>QUOTED</script>', ''].join('\n'),
        'vite.config.mjs': `${ran('vite')}\nexport default {}`,
        'postcss.config.mjs': `${ran('postcss')}\nexport default { plugins: [] }`,
        'config.ts': `${ran('config')}\nexport default {}`,
      }),
      {
        more: (src, root) => {
          writeFileSync(join(root, 'secret.md'), 'OUTSIDE_SECRET')
          mkdirSync(join(src, 'public'))
          symlinkSync(join(root, 'secret.md'), join(src, 'public/secret.txt'))
        },
      },
    )
    expect([r.ok ? '' : r.said, r.ran]).toEqual(['', []])
    for (const word of ['HEAD_TRAP', 'OUTSIDE_SECRET']) expect([word, r.text.includes(word)]).toEqual([word, false])
    const page = r.page('a.html')
    for (const word of ['&lt;Foo', '&lt;script&gt;QUOTED', '&lt;script&gt;INLINE', 'FENCED', '@include', 'onclick=']) expect([word, page.includes(word)]).toEqual([word, true])
    expect(page).not.toMatch(/<[a-z][^>]* onclick=/i)
    expect(page).not.toMatch(/<script\b(?![^>]*\ssrc=)/i)
  }, 90_000)
})

describe('글이 부르는 파일은 글 폴더 안의 커밋된 그림뿐 (DS7 ⑤ · DS6)', () => {
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><title>PICTURE</title></svg>'
  it('폴더 밖 · 밖을 가리키는 고리 · 커밋하지 않은 그림이면 멈춘다', () => {
    const outside = (_: string, root: string) => writeFileSync(join(root, 'out.svg'), SVG)
    const cases: [Parameters<typeof build>[1], string, string][] = [
      [{ more: outside }, '../out.svg', '글 폴더 밖의 파일'],
      [{ more: (src, root) => (outside(src, root), symlinkSync(join(root, 'out.svg'), join(src, 'in.svg'))) }, './in.svg', '글 폴더 밖의 파일'],
      [{ more: (src) => writeFileSync(join(src, 'new.svg'), SVG), uncommitted: ['new.svg'] }, './new.svg', '커밋하지 않은 그림'],
    ]
    for (const [opts, url, why] of cases) {
      const r = build(() => ({ 'a.md': `# 글\n\n![그림](${url})\n` }), opts)
      expect([url, r.ok, r.said.includes(why)]).toEqual([url, false, true])
    }
  }, 180_000)
  it('폴더 안의 그림은 실리고, 커밋하지 않은 글은 쪽 · 옆 패널 · 검색 색인에 없다 — 그 글로 가는 고리가 있어도 짓는다', () => {
    const r = build(() => ({ 'a.md': '# 글\n\n![그림](./in.svg) [새 글](./plan/draft(1).md)\n', 'plan/draft(1).md': '# 비밀제목\n\n비밀본문\n', 'plan/b.md': '# 실린제목\n\n실린본문\n' }), { more: (src) => writeFileSync(join(src, 'in.svg'), SVG), uncommitted: ['plan/draft(1).md'] })
    expect([r.ok, r.text.includes('실린제목'), r.text.includes('비밀')]).toEqual([true, true, false])
    expect(r.page('a.html')).toMatch(new RegExp(`<img [^>]*src="(data:image|${SITES[0].prefix}assets/)`))
  }, 90_000)
})

describe('받은 사람의 판: 폴더 그대로 짓기 (PD2 · PD3)', () => {
  it('고리 · 점 폴더 · node_modules · 대괄호 이름 · 글 아닌 파일은 쪽 · 조각 · 검색 색인 · 옆 패널에 없고, 곁의 코드도 돌지 않는다', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'docs-folder-')))
    mkdirSync(join(APP, 'dist'), { recursive: true })
    const dist = mkdtempSync(join(APP, 'dist/next-trap-'))
    try {
      const [src, marks] = [join(root, 'docs'), join(root, 'marks')]
      mkdirSync(marks)
      const ran = (name: string) => `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(join(marks, name))}, '돌았다')\n`
      make(src, {
        'README.md': '# 목차\n\n글\n',
        'a.md': '# 실린제목\n\n실린본문\n',
        '.hidden/x.md': '# TRAP_HIDDEN\n',
        'node_modules/x.md': '# TRAP_MODULES\n',
        'dist/x.md': '# TRAP_DIST\n',
        'notes.txt': 'TRAP_TEXT',
        '.env': 'TRAP_ENV=1',
        '[x].md': '# TRAP_BRACKET {{ $params.x }}\n',
        '[x].paths.mjs': `${ran('paths')}export default { paths: () => [{ params: { x: 'TRAP_PARAM' } }] }\n`,
        'x.data.mjs': `${ran('data')}export default { load: () => 'TRAP_DATA' }\n`,
      })
      make(root, { 'outside/secret.md': '# TRAP_LINK\n', 'outside/b.md': '# TRAP_LINKDIR\n' })
      symlinkSync(join(root, 'outside/secret.md'), join(src, 'link.md'))
      symlinkSync(join(root, 'outside'), join(src, 'linked'))
      const site = { ...SITES[0], src: relative(join(APP, '../..'), src) }
      const state = folderState(src)
      expect([state.links, state.brackets]).toEqual([2, 1])
      const r = await makeDocs({ mode: 'folder', root: join(APP, '../..'), site, dist, look: () => ({ ...state, note: {} }), child: { stdio: ['ignore', 'ignore', 'ignore'] } })
      expect(r.pages).toBe(2)
      const live = liveOf(dist, site)
      const all = readdirSync(live, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
      const text = all.map((e) => `${e.name}\n${readFileSync(join(e.parentPath, e.name), 'utf8')}`).join('\n')
      expect([text.includes('실린제목'), text.match(/TRAP_\w+/g) ?? [], readdirSync(marks)]).toEqual([true, [], []])
      expect(all.filter((e) => e.name.endsWith('.html')).length).toBe(3)
    } finally {
      rmSync(dist, { recursive: true, force: true })
      rmSync(root, { recursive: true, force: true })
    }
  }, 90_000)
})
