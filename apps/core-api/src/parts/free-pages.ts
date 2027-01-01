// 자유 페이지: 정의의 목록과 카드, 만들고 고치고 치우고 되돌리기 (이슈 #240). 길과 문의 판정은 ../free-pages.ts
import { isAppPersona, readKeywordsOf, readLinksOf } from '@madeleine/db'
import { readEnv } from '@madeleine/db/env'
import type { OpenPart, Part, ReadDoor, WriteDoor } from '@madeleine/gate'
import { FREE_PAGE_ACTIONS, freePageStoreOf } from '../free-page-store.ts'
import { freePageDenyReason, freePageWriteDenyReason, isFreePageAction, isFreePageCards, isFreePageCreate, isFreePageRoute, isFreePagesRoute, mountFreePages, myFreePagesDir } from '../free-pages.ts'
import { ORIGINS } from '../gate/origin.ts'
import { siteCardImages } from '../home/card-images.ts'

export default {
  prefixes: ['/free-pages'],
  env: ['FREE_PAGES_DIR'],
  noStore: true,
  screenOnly: true,
  open(db, site): OpenPart {
    const given = () => readEnv(process.env, 'FREE_PAGES_DIR')
    const dirOf = () => myFreePagesDir(site, given())
    const own = site.id === 'author'
    // 쓰는 사이트는 정해진 폴더에만 쓴다 (홈 카드의 homeWritePlace와 같은 규칙). 개발 사이트의 자리는 dirOf가 이미 좁혔다
    const writable = () => (own ? given() === undefined : dirOf() !== null)
    const door = { kind: 'opened', deny: freePageDenyReason, team: 'always' } satisfies Partial<ReadDoor>
    const pressed = { kind: 'pressed', deny: (ask) => freePageWriteDenyReason(writable(), ask, ORIGINS), team: 'FREE_PAGES_DIR' } satisfies Partial<WriteDoor>
    const act: WriteDoor = { ...pressed, shape: isFreePageAction }
    const livePersona = site.livePersona ?? isAppPersona
    dirOf() // 잘못 적은 값(상대 경로)이면 뜨지 않게
    return {
      routes: {
        'GET /free-pages': { ...door, shape: isFreePagesRoute },
        'GET /free-pages/:id': { ...door, shape: isFreePageRoute },
        'POST /free-pages': { ...pressed, shape: isFreePageCreate },
        'POST /free-pages/:id/cards/:action': { ...pressed, shape: isFreePageCards },
        ...Object.fromEntries(FREE_PAGE_ACTIONS.map((a) => [`POST /free-pages/:id/${a}`, act])),
      },
      mount: (road) => mountFreePages(road, { dirOf, own, store: freePageStoreOf(dirOf, writable, own, livePersona), livePersona, readLinks: readLinksOf(db), readKeywords: readKeywordsOf(db), images: siteCardImages(site) }),
      homePages: dirOf,
    }
  },
} satisfies Part
