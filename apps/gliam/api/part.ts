// 작가 API의 선언 (책 · 글 · 세트). core-api의 실을 목록(apps/core-api/src/parts.ts)이 이 파일을 가리킨다 — 화면 쪽 선언 ../src/part.tsx와 짝 (이슈 #156 걸음 6, docs/plan/plan-gliam-app.md 12절 정할 것 1).
// 이 폴더는 core-api를 부르지 않는다: 문의 형은 @madeleine/gate, 원고 읽기는 @madeleine/db, 나머지는 node
import { dirname } from 'node:path'
import { tilde } from '@madeleine/db'
import { bookPlaces, FROM_TEXT } from '@madeleine/db/book-places'
import { readEnv } from '@madeleine/db/env'
import { PUBLIC } from '@madeleine/db/user-folder'
import { READ, WRITE, type OpenPart, type Part, type WriteDoor } from '@madeleine/gate'
import { mountBooks } from './books.ts'
import { closedOf, makeDoors, mountMake } from './make/mount.ts'
import { isSetWrite, mountSets } from './sets.ts'
import { setWriteDenyReason, setWriteOnOf } from './switch.ts'

// 문의 이름을 뽑는 시험(apps/core/test/assembly/api-probe.mjs)이 꺼진 세트 쓰기의 까닭 글을 이 파일에서 읽는다
export { SET_WRITE_OFF_REASON } from './switch.ts'
export { MAKE_TEAM_REASON } from './make/mount.ts'

export default {
  prefixes: ['/books', '/sets'],
  env: ['WRITING_ROOT', 'SET_WRITE'],
  open(db, site): OpenPart {
    const writeOn = setWriteOnOf(site, readEnv(process.env, 'SET_WRITE'))
    // 세트 쓰기(POST /api/sets/:name/interviews · PATCH /api/sets/:name/notes)는 DB에 닿지 않으므로 DB 읽기 전용 막이 대신 세트 쓰기 스위치를 본다 (개발 사이트는 MADELEINE_SET_WRITE=on일 때만)
    const setWrite: WriteDoor = { kind: 'switched', shape: isSetWrite, deny: () => setWriteDenyReason(writeOn), team: 'SET_WRITE' }
    const places = bookPlaces()
    const doors = makeDoors(site) // 책 · 세트의 파일 만들기와 다시 들이기 (이슈 #162). 세트 쓰기 스위치로 열리지 않는다
    return {
      routes: {
        ...doors,
        'GET /books': READ,
        'GET /books/:id/manifest': READ,
        'GET /books/:id/dashboard': READ,
        'GET /books/:id/edits': READ,
        'PATCH /books/:id/posts/:key': WRITE,
        'PATCH /books/:id/groups/:slug': WRITE,
        'GET /sets': READ,
        'GET /sets/:name': READ,
        'POST /sets/:name/interviews': setWrite,
        'PATCH /sets/:name/notes': setWrite,
      },
      mount(road) {
        mountBooks(road, db, places, closedOf(site), site.id === 'author' && !PUBLIC ? dirname(places.shelf) : undefined) // 개발 사이트와 공개판에는 책의 문서가 없다
        mountMake(road, db, doors, places)
        // 인물 세트 (이슈 #85 걸음 1 · 2, docs/plan/plan-character-set.md 11-1절): 세트 볼트 읽기 · 원고 자리 안은 거절 · 쓰기는 인터뷰 노트 새로 만들기 하나
        mountSets(road, writeOn)
      },
      says: `세트 쓰기 ${writeOn ? '켜짐' : '꺼짐'}${places.given && places.from ? ` · 원고 폴더 ${tilde(places.given)} (${FROM_TEXT[places.from]})` : ''}`,
    }
  },
} satisfies Part
