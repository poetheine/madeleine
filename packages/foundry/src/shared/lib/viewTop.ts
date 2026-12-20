// 화면에서 읽을 수 있는 자리가 시작하는 높이 px: 헤더가 있으면 그 아래, 없으면 0 (@madeleine/shell shell.css의 scroll-padding-top)
export const viewTop = () => Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
