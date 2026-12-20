// 시험에서도 앱과 같은 '@/…'을 읽게 (apps/core/vite.config.ts의 alias와 같은 값)
export default {
  resolve: { alias: { '@': new URL('../src', import.meta.url).pathname, '@schemas': new URL('../../../schemas', import.meta.url).pathname, '@madeleine/ui-vaadin/button': new URL('./no-button.ts', import.meta.url).pathname } },
}
