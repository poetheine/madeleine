// 문서 (docs/spec/spec-document-card.md): 자료 폴더의 마크다운 하나를 홈의 카드로 보이고 제 화면에서 고친다.
// 갈무리 준비됨을 적지 않는다 — 켜면 본문 대신 덮개가 서고, 주소창의 문서 이름도 바뀐다 (foundry lib/capture.ts)
import { DocumentPage } from '@/pages/document'
import { DocumentCard } from '@/widgets/persona-home/ui/DocumentCard'
import { CLOSED, PAGES, type Part } from '../part'

export default {
  screens: [{ id: 'document', path: '<앱>/<Lens>/document/:name', name: '문서', element: <DocumentPage />, noSide: true, via: ['홈의 문서 카드'], guard: CLOSED, source: `${PAGES}/document` }],
  pieces: { homeCards: [{ shape: 'document', Card: DocumentCard }] },
} satisfies Part
