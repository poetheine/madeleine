// 같은 글인가 — 칸의 차례는 보지 않는다
const canonical = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
export const sameRaw = (a: unknown, b: unknown) => canonical(a) === canonical(b)
