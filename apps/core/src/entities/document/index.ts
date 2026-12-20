// 문서 (docs/spec/spec-document-card.md): 자료 폴더의 마크다운 파일 하나. 홈의 카드와 전용 페이지가 함께 쓴다
export { DOC_WHY, DOCS_BACKUPS, DOCS_FOLDER, isDocName, type DocReady, type DocView } from '@madeleine/db/documents'
export { getDocument, putDocument, type DocPutResult } from './api/documents'
export { clipText, CARD_CHARS } from './model/clip'
export { dropDraft, isKept, keepDraft, newestDraft, type DocDraft } from './model/draft'
export { editedText } from './model/edited'
export { DocText } from './ui/DocText'
export const documentPath = (base: string, name: string) => `${base}/document/${name}`
