// API의 첫 문(app.use('*'))이 이상한 주소에서도 먼저 답하나 (이슈 #144, GHSA-h7mg-cq63-vhpq)
// Hono 4.13.14까지는 줄바꿈이 부호로 든 주소(%0A 등)에서 와일드카드 문을 건너뛸 수 있었다. 우리 API의 쓰기 막이가 그 꼴이라 판을 내리거나 바꿀 때 여기서 걸리게 한다.
// server.ts는 부르면 서버가 뜨므로, 같은 꼴(문 + 와일드카드 길 + 칸이 있는 길)을 같은 Hono로 만들어 잰다
import { createRequire } from 'node:module'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>, timeout?: number) => void
declare const expect: (v: unknown) => { toEqual: (x: unknown) => void }

type Ctx = { req: { method: string }; json: (v: unknown, s?: number) => Response; text: (s: string) => Response }
type App = { use: (p: string, h: (c: Ctx, next: () => Promise<void>) => unknown) => void; get: (p: string, h: (c: Ctx) => Response) => void; post: (p: string, h: (c: Ctx) => Response) => void; request: (p: string, init: { method: string }) => Promise<Response> }
const { Hono } = createRequire(new URL('../../core-api/package.json', import.meta.url))('hono') as { Hono: new () => App }

describe('API의 첫 문', () => {
  it('줄바꿈 · 역슬래시가 든 주소의 쓰기도 문에서 막힌다', async () => {
    const app = new Hono()
    app.use('*', async (c, next) => (c.req.method === 'GET' ? next() : c.json({ detail: '막음' }, 403)))
    app.get('/api/data/:table/:id', (c) => c.text('읽음'))
    app.post('/api/data/:table/:id', (c) => c.text('닿음'))
    app.post('/api/data/*', (c) => c.text('닿음'))
    const odd = ['/api/data/t/1', '/api/data/t/1%0A', '/api/data/t/%0D1', '/api/data/x%0A', '/api/data/%E2%80%A8', '/api/data/%E2%80%A9/x', '/api/data%5Ct%5C1', '/api/none%0A']
    expect(await Promise.all(odd.map(async (p) => [p, (await app.request(p, { method: 'POST' })).status]))).toEqual(odd.map((p) => [p, 403]))
  })
})
