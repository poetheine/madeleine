// 내 자료 폴더(~/<이 이름>)의 이름. 자리를 짓는 것은 user-dir.ts의 userDir 하나이고, 폴더를 통째로 옮기려면 환경 변수 MADELEINE_DATA_DIR(절대 경로)을 준다
export const USER_FOLDER = '.madeleine'

// 시험 · 개발 설정이 진짜 자료를 가리키면 거절하는 이름들
export const GUARDED_FOLDERS = ['.gliam', '.madeleine'] as const

// 폴더의 표지를 보고(user-dir.ts) · 폴더와 번호를 옮길 수 있고 · 원고가 없는 첫날이 오류가 아니다
export const PUBLIC: boolean = true
