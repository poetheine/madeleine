// 기능 묶음(part)의 선언 형과 문의 종류 (이슈 #156 걸음 6, docs/plan/plan-gliam-app.md 12절 정할 것 1 · 5).
// 형과 상수만 둔다 — 문이 요청을 막을지 정하는 판정(doorDenyReason)과 선언대로 걸렸는지 보는 일(assemble.ts)은 core-api의 gate/에 남는다.
// core-api와 앱 꾸러미의 API(apps/gliam/api)가 함께 부른다. 이 꾸러미는 core-api · 앱 꾸러미를 부르지 않는다
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import type { Db, SituationDraws, SituationStates, TableApp } from '@madeleine/db'
import type { Context } from 'hono'

export type Ask = { method: string; secFetchSite: string | undefined; origin: string | undefined }

// 제 판정을 가진 문
//   shape = 이 길로 치는 정확한 꼴. 어긋난 주소는 걸리지 않은 길과 같다 (길의 몸에 닿지 않는다)
//   deny  = 막을 까닭 한 줄, 통과면 null
//   team  = 개발 사이트에서 이 문을 여는 환경 변수. never = 무엇으로도 열리지 않는다
type Judged = { shape: (method: string, path: string) => boolean; deny: (ask: Ask) => string | null; team: 'never' | Uppercase<string> }

// 길 안에만 있는 문. 앞에서는 Host와 Origin만 본다 — 둘 수 있는 길은 core-api의 gate/assemble.ts에 박혀 있다
type Inside = { kind: 'inside'; what: string }

// read = 보통 읽기 (Host만) · opened = 이 화면에서 연 것만
// 읽기만: team = always면 개발 사이트에서도 이 화면에서 연 것을 받는다 — 줄 것이 없을 때 거절 대신 빈 답을 주는 길 (상황의 목록). 무엇을 줄지는 길이 정한다
export type ReadDoor = { kind: 'read'; head?: true } | ({ kind: 'opened' } & (Judged | (Omit<Judged, 'team'> & { team: 'always' }))) | Inside
// write = 보통 쓰기 (DB 읽기 전용 검사) · pressed = 이 화면에서 누른 것만 · switched = 스위치만 본다
export type WriteDoor = { kind: 'write' } | ({ kind: 'pressed' | 'switched' } & Judged) | Inside
export type Door = ReadDoor | WriteDoor

export const READ: ReadDoor = { kind: 'read' }
export const WRITE: WriteDoor = { kind: 'write' }

// '방법 길' → 문. 길은 거는 글 그대로 (/api는 뺀다)
export type Routes = { readonly [route: `GET /${string}`]: ReadDoor; readonly [route: `${'POST' | 'PATCH' | 'PUT'} /${string}`]: WriteDoor }

// 묶음이 받는 좁은 도구: 길 하나에 몸 하나. 모든 길에 걸리는 검사를 더하거나 빼는 것은 없다
type Mount = <P extends string>(path: P, body: (c: Context<any, P>) => Response | Promise<Response>) => unknown
export type Road = { readonly get: Mount; readonly post: Mount; readonly patch: Mount; readonly put: Mount }

export type UpgradeServer = { on: (event: 'upgrade', cb: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) => unknown }

// 공용 휴지통(GET /api/trash)의 줄 모양. app = 그 줄이 보이는 앱 ('*' = 모든 앱의 휴지통 — docs/plan/plan-route-rule.md 5-6절 · 정한 것 2 (나))
// DATA_TABLES의 줄은 표 → 앱(packages/db tables/index.ts TABLE_APPS), 묶음이 보태는 줄(받은 것)은 그 묶음이 정한다
export type TrashEntry = { table: string; row: Record<string, unknown>; page: unknown; personas: string[]; app: TableApp }

// 묶음이 여는 때 받는 이 사이트의 이름. 어느 사이트인지는 core-api가 판정해(site.ts · gate/origin.ts의 SITE) 값으로 내려 준다 — 묶음은 환경 변수로 사이트를 다시 셈하지 않는다
export type PartSite = {
  readonly id: 'author' | 'team'
  readonly livePersona?: (id: unknown) => boolean // 지금 있는 페르소나인가 (앱에 든 것 · 읽히고 지우지 않은 만든 것). 새로 만들 때만 묻는다. 없으면 앱에 든 것만
  readonly pressed: (ask: Ask) => string | null // "이 화면에서 누른 것"의 엄한 검사와 DB 읽기 전용 검사. 막을 까닭 한 줄, 통과면 null — 묶음의 pressed 문이 제 조건에 앞서 부른다
}

export type Part = {
  prefixes: readonly `/${string}`[] // 이 아래의 길은 이 묶음의 것
  env: readonly string[] // 읽는 환경 변수 (앞머리를 뺀 이름)
  teamEnv?: readonly string[] // 개발 사이트에서만 읽는 것
  noStore?: true // 앞머리 아래의 답은 모두 no-store
  screenOnly?: true // 앞머리 아래의 문은 모두 "이 화면에서"여야 한다 (opened · pressed). 누가 불렀는지를 문 한 곳에서만 보는 묶음이 적는다
  open: (db: Db, site: PartSite) => OpenPart
}
export type OpenPart = {
  routes: Routes
  mount: (road: Road) => void
  start?: () => unknown // 켠 뒤에 도는 일
  ready?: () => unknown // 포트를 얻은 뒤에 한 번. 하나 더 켠 API가 도는 것을 빼앗지 않게 (docs/security/security-terminal-holder.md TH13)
  leaving?: () => string | null // 끄는 신호를 받았을 때 찍을 한 줄. 끄는 것을 붙잡지 않게 기다리지 않는다 (같은 문서 TH18)
  trash?: (secFetchSite: string | undefined, personas: string[]) => Promise<TrashEntry[]> // 공용 휴지통에 보탤 줄
  started?: (secFetchSite: string | undefined) => Promise<boolean> // 넣은 적이 있나 (첫 화면의 안내). 있다 · 없다만 — 개수나 글을 말하지 않는다
  personas?: () => readonly string[] // 지금 있는 만든 페르소나의 id — 홈의 공통 길이 저장할 자리를, 상황의 묶음이 만들 때의 페르소나를 여기서 고른다. 이름은 건네지 않는다
  situations?: SituationStates // 지금 있는 상황 — 새 링크 · 키워드를 저장할 때 담을 수 있는지 공통 길이 묻는다. 이름은 건네지 않는다
  draws?: SituationDraws // 상황의 홈 카드가 읽어도 되는 페르소나 — 홈의 공통 길이 읽고, 페르소나의 카드를 놓을 때 더한다
  homeFolder?: () => string | null // 여기 든 파일이 바뀌면 홈도 바뀌는 폴더 (상황 파일) — 켜 둔 홈에 알리려고 공통 길이 이름 · 때 · 크기만 본다. 없으면 null
  homeFile?: () => string | null // 바뀌면 홈도 다시 읽을 파일 하나 ("지금" 카드). homeFolder와 같은 규칙으로 때 · 크기만 본다
  homePages?: () => string | null // 자유 페이지의 자리: 정의 파일과 페이지마다의 폴더. 같은 규칙으로 이름 · 때 · 크기만 본다
  sessionsChanged?: (start: boolean) => Promise<boolean> // 세션의 상태를 다시 물을 때인가 — 켜 둔 화면의 알림(home/live.ts)이 1초마다 묻는다. 그렇다 · 아니다만. start = 듣기 시작하고 처음
  socket?: (server: UpgradeServer) => void // WebSocket. 웹 터미널만
  says?: string // 켤 때의 한 줄에 보탤 말
}
