// 격자 20의 값을 만든다: src/icons.ts(격자 24) → src/icons20.ts. 20px로 놓는 자리에서 또렷하게 (docs/plan/plan-icon-policy.md 12절)
//   node packages/icons/tools/grid20.ts     아이콘을 더한 뒤(pick-icons.mjs) 이어서 돌린다. 빠뜨리면 시험이 멈춘다
// 비율대로만 줄이면 24를 20px로 놓은 것과 똑같이 흐리다. 줄인 뒤 곧은 선이 놓인 자리를 온전한 칸으로 옮긴다 — 굵기 2의 양옆이 점의 경계에 맞는다.
//   같은 x · y를 쓰는 점은 함께 옮겨 이어진 선이 끊기지 않게 한다. 곡선과 빗금의 점은 비율대로 둔다
import { writeFileSync } from 'node:fs'
import { ICONS } from '../src/icons.ts'
import type { IconData, IconNode } from '../src/types.ts'

const K = 20 / 24
// 가운데(10)를 두고 대칭으로 반올림. 딱 반이면 가운데 쪽 — 테두리(2 ~ 22)와 그 안쪽(3 ~ 21)의 차이가 남는다
const whole = (v: number) => {
  const d = v - 10
  return 10 + Math.sign(d) * Math.ceil(Math.abs(d) - 0.5 - 1e-9)
}
const num = (v: number) => String(Number(v.toFixed(3)))

type Seg = { c: string; a: number[]; x: number; y: number; px: number; py: number } // a = 절대값으로 고친 인자 (끝점 빼고), x · y = 끝점
const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }

// 호의 깃발은 붙여 적을 수 있어(a2 2 0 012 2) 한 자씩 읽는다
function parse(d: string): Seg[] {
  const out: Seg[] = []
  let [i, x, y, sx, sy] = [0, 0, 0, 0, 0]
  const read = (flag = false) => {
    while (/[\s,]/.test(d[i] ?? '')) i++
    const m = flag ? d[i] : /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(d.slice(i))?.[0]
    if (!m) throw new Error(`읽지 못한 값: ${d} (${i})`)
    i += m.length
    return Number(m)
  }
  let c = ''
  while (i < d.length) {
    while (/[\s,]/.test(d[i] ?? '')) i++
    if (i >= d.length) break
    if (/[a-z]/i.test(d[i])) c = d[i++]
    else if (c === 'm') c = 'l'
    else if (c === 'M') c = 'L'
    const low = c.toLowerCase()
    const rel = c === low
    const v = Array.from({ length: ARGS[low] }, (_, n) => read(low === 'a' && (n === 3 || n === 4)))
    const [px, py] = [x, y]
    const abs = (n: number, at: number) => (rel ? at + v[n] : v[n])
    if (low === 'z') [x, y] = [sx, sy]
    else if (low === 'h') x = abs(0, px)
    else if (low === 'v') y = abs(0, py)
    else [x, y] = [abs(v.length - 2, px), abs(v.length - 1, py)]
    if (low === 'm') [sx, sy] = [x, y]
    const a = low === 'a' ? v.slice(0, 5) : 'csq'.includes(low) ? v.slice(0, -2).map((_, n) => abs(n, n % 2 ? py : px)) : []
    out.push({ c: low, a, x, y, px, py })
  }
  return out
}

const key = (v: number) => v.toFixed(2)
const same = (a: number, b: number) => Math.abs(a - b) < 0.02

export function toGrid20(nodes: readonly IconNode[]): IconNode[] {
  const paths = new Map(nodes.flatMap((n) => (n[0] === 'path' ? [[n, parse(n[1].d)] as const] : [])))
  // 곧은 선이 놓인 x · y
  const [xs, ys] = [new Set<string>(), new Set<string>()]
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    if (same(x1, x2) && !same(y1, y2)) xs.add(key(x1))
    if (same(y1, y2) && !same(x1, x2)) ys.add(key(y1))
  }
  for (const n of nodes) {
    if (n[0] === 'path') for (const s of paths.get(n)!) 'lhvz'.includes(s.c) && line(s.px, s.py, s.x, s.y)
    if (n[0] === 'line') line(Number(n[1].x1), Number(n[1].y1), Number(n[1].x2), Number(n[1].y2))
    if (n[0] === 'rect') {
      const [x, y] = [Number(n[1].x ?? 0), Number(n[1].y ?? 0)]
      for (const v of [x, x + Number(n[1].width)]) xs.add(key(v))
      for (const v of [y, y + Number(n[1].height)]) ys.add(key(v))
    }
  }
  const X = (v: number) => (xs.has(key(v)) ? whole(v * K) : v * K)
  const Y = (v: number) => (ys.has(key(v)) ? whole(v * K) : v * K)

  return nodes.map((n): IconNode => {
    switch (n[0]) {
      case 'path': {
        const d = paths.get(n)!.map((s) => {
          if (s.c === 'z') return 'Z'
          const end = `${num(X(s.x))} ${num(Y(s.y))}`
          if (s.c === 'a') {
            // 모서리의 둥근 정도는 옮긴 두 점에 맞춘다 (4분의 1 원이면 짧은 쪽이 반지름)
            const [dx, dy] = [Math.abs(X(s.x) - X(s.px)), Math.abs(Y(s.y) - Y(s.py))]
            const corner = same(Math.abs(s.x - s.px), s.a[0]) && same(Math.abs(s.y - s.py), s.a[1])
            const [rx, ry] = corner ? [dx, dy] : [s.a[0] * K, s.a[1] * K]
            return `A${num(rx)} ${num(ry)} ${s.a[2]} ${s.a[3]} ${s.a[4]} ${end}`
          }
          const mid = s.a.map((v, i) => num(i % 2 ? Y(v) : X(v))).join(' ')
          return `${s.c === 'h' || s.c === 'v' ? 'L' : s.c.toUpperCase()}${mid ? `${mid} ` : ''}${end}`
        })
        return ['path', { ...n[1], d: d.join('') }]
      }
      case 'line':
        return ['line', { ...n[1], x1: num(X(Number(n[1].x1))), y1: num(Y(Number(n[1].y1))), x2: num(X(Number(n[1].x2))), y2: num(Y(Number(n[1].y2))) }]
      case 'rect': {
        const [x, y] = [Number(n[1].x ?? 0), Number(n[1].y ?? 0)]
        const r = n[1].rx === undefined ? {} : { rx: num(Math.max(1, Math.round(Number(n[1].rx) * K))) }
        return ['rect', { ...(n[1].fill && { fill: n[1].fill }), x: num(X(x)), y: num(Y(y)), width: num(X(x + Number(n[1].width)) - X(x)), height: num(Y(y + Number(n[1].height)) - Y(y)), ...r }]
      }
      case 'circle': {
        // 원은 위 · 아래 · 양옆이 점의 경계에 닿게
        const [cx, cy, r] = [Number(n[1].cx) * K, Number(n[1].cy) * K, Number(n[1].r) * K]
        return ['circle', { ...n[1], cx: num(whole(cx)), cy: num(whole(cy)), r: num(r > 0.6 ? Math.round(r) : r) }]
      }
      case 'ellipse':
        return ['ellipse', { ...n[1], cx: num(Number(n[1].cx) * K), cy: num(Number(n[1].cy) * K), rx: num(Number(n[1].rx) * K), ry: num(Number(n[1].ry) * K) }]
      default:
        return [n[0], { ...n[1], points: n[1].points.trim().split(/[\s,]+/).map((v) => num(Number(v) * K)).join(' ') }]
    }
  })
}

const q = (s: string) => `'${s}'`
export const icons20 = () =>
  `// tools/grid20.ts가 icons.ts에서 만든 자료 — 손으로 고치지 않는다. 저작권 글: LICENSES.md\nimport type { IconName } from './Icon'\nimport type { IconNode } from './types'\n\nexport const ICONS20: Readonly<Record<IconName, readonly IconNode[]>> = {\n${(Object.entries(ICONS) as [string, IconData][])
    .map(([name, icon]) => `  ${/^\w+$/.test(name) ? name : q(name)}: [\n${toGrid20(icon.default).map(([tag, attrs]) => `    [${q(tag)}, { ${Object.entries(attrs).map(([k, v]) => `${k}: ${q(String(v))}`).join(', ')} }],\n`).join('')}  ],\n`)
    .join('')}}\n`
if (import.meta.main) writeFileSync(new URL('../src/icons20.ts', import.meta.url), icons20())
