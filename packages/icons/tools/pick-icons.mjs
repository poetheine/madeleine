// 아이콘 뜨기: 풀어 둔 lucide 배포 파일을 **글로만** 읽어, 짝 목록(pairs.mjs)에 있는 것만 src/icons.ts로 옮긴다. 남의 코드는 돌리지 않는다.
// 하는 법 (docs/plan/plan-icon-policy.md 4-3절):
//   1. pairs.mjs에 한 줄을 더한다
//   2. 나온 지 14일이 지난 판의 배포 파일(tgz)을 저장소 밖 빈 폴더에 풀고, 등록소의 무결성 값과 견준다
//   3. 저장소 맨 위에서: node packages/icons/tools/pick-icons.mjs <푼 폴더>
// 판이 바뀌었으면 LICENSES.md의 판과 글도 그 배포 파일의 LICENSE로 고친다 (시험이 판을 견준다).
// 정해 둔 태그 · 속성 · 값이 아니면 무엇이 어긋났는지 적고 멈춘다 — 조금이라도 걸리면 아무것도 쓰지 않는다
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PAIRS, TOGGLES } from './pairs.mjs'

const dir = process.argv[2]
if (!dir) throw new Error('풀어 둔 lucide 꾸러미의 폴더가 필요하다')
const read = (...p) => readFileSync(join(dir, ...p), 'utf8')

const ATTRS = {
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  polyline: ['points'],
  polygon: ['points'],
}
const VALUE = { d: /^[MmLlHhVvCcSsQqTtAaZz0-9 ,.+-]+$/, points: /^[0-9 ,.+-]+$/, fill: /^(none|currentColor)$/ }
const NUMBER = /^-?\d*\.?\d+$/

function clean(nodes, id) {
  if (!Array.isArray(nodes) || nodes.length === 0) throw new Error(`${id}: 노드가 없다`)
  return nodes.map(([tag, attrs, ...rest]) => {
    if (!Object.hasOwn(ATTRS, tag) || rest.length) throw new Error(`${id}: 모르는 태그나 꼴 ${JSON.stringify(tag)}`)
    const entries = Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => [k, String(v)])
    for (const [k, v] of entries) {
      if (k !== 'fill' && !ATTRS[tag].includes(k)) throw new Error(`${id}: <${tag}>에 모르는 속성 ${k}`)
      if (!(VALUE[k] ?? NUMBER).test(v)) throw new Error(`${id}: <${tag} ${k}>의 값이 정한 꼴이 아니다`)
    }
    return [tag, entries]
  })
}

// `const House = [ … ];`를 JSON으로 바꿔 읽는다 (import하지 않는다)
function nodesOf(id) {
  const m = /^const \w+ = (\[[\s\S]*?\n\]|\[.*\]);$/m.exec(read('dist/esm/icons', `${id}.mjs`))
  if (!m) throw new Error(`${id}: 자료를 못 찾음`)
  return clean(JSON.parse(m[1].replace(/([{,]\s*)([a-zA-Z][\w-]*):/g, '$1"$2":')), id)
}

const q = (s) => {
  if (/['\\\n]/.test(s)) throw new Error(`따옴표 · 백슬래시는 쓰지 않는다: ${s}`)
  return `'${s}'`
}
const { name: pkg, version } = JSON.parse(read('package.json'))
if (pkg !== 'lucide') throw new Error(`lucide가 아니다: ${pkg}`)
const names = PAIRS.map(([name]) => name)
if (new Set(names).size !== names.length) throw new Error('우리 이름이 겹친다')
for (const t of TOGGLES) if (!names.includes(t)) throw new Error(`켜짐 목록의 ${t}가 짝 목록에 없다`)

const rows = PAIRS.map(([name, id, group, label, tags]) =>
  [
    `  ${/^\w+$/.test(name) ? name : q(name)}: {`,
    `    from: ${q(`lucide@${version}/${id}`)},`,
    `    group: ${q(group)},`,
    `    label: ${q(label)},`,
    `    tags: [${tags.map(q).join(', ')}],`,
    '    default: [',
    ...nodesOf(id).map(([tag, entries]) => `      [${q(tag)}, { ${entries.map(([k, v]) => `${k}: ${q(v)}`).join(', ')} }],`),
    '    ],',
    ...(TOGGLES.includes(name) ? [`    active: 'filled',`] : []),
    '  },',
  ].join('\n'),
)
writeFileSync(
  new URL('../src/icons.ts', import.meta.url),
  `// tools/pick-icons.mjs가 뜬 자료 — 손으로 고치지 않는다 (이름 · 짝은 tools/pairs.mjs). 저작권 글: LICENSES.md\nimport type { IconData } from './types'\n\nexport const ICONS = {\n${rows.join('\n')}\n} as const satisfies Record<string, IconData>\n`,
)
console.log(`lucide ${version} · ${names.length}종`)
