// 문서 (docs/spec/spec-document-card.md): 자료 폴더의 마크다운 파일 하나. 홈의 카드와 전용 페이지가 함께 쓴다
export { DOC_WHY, DOCS_BACKUPS, DOCS_FOLDER, isDocName, type DocReady, type DocView } from '@madeleine/db/documents'
export { getDocument, putDocument, type DocPutResult } from './api/documents'
export { useCheckedDocument, type CheckNote } from './model/checks'
export { clipDoc } from './model/clip'
export { besideOf, dropDraft, isKept, keepDraft, memoryOf, newestDraft, type DocDraft } from './model/draft'
export { editedText } from './model/edited'
export { DocText, type DocChecks } from './ui/DocText'
export type { LoadCheckbox } from './ui/LateCheckbox'
export const documentPath = (base: string, name: string) => `${base}/document/${name}`
