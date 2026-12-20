// 자리를 정하는 함수를 Windows 꼴의 값으로 (docs/spec/spec-public-start.md). node:path를 Windows의 것으로 바꿔 끼운다 — 이 컴퓨터에 없는 자리라 파일은 건드리지 않는다
import { describe, expect, it, vi } from 'vitest'

vi.mock('node:path', async (real) => {
  const { win32 } = await real<typeof import('node:path')>()
  return { ...win32, default: win32 }
})
const { userDir } = await import('../../../packages/db/src/user-dir.ts')
const { dbPlaceOf } = await import('../../../packages/db/src/open.ts')
const { guardedDirs, inCloud, inUserFolder } = await import('../../../packages/db/src/places.ts')
const { USER_FOLDER } = await import('../../../packages/db/src/user-folder.ts')

const home = ['C:', 'Users', 'mock'].join('\\') // 담기 검사가 어느 컴퓨터의 자리로 보지 않게 잇는다
const root = 'D:\\code\\madeleine'
const at = (dir: string) => userDir(home, { MADELEINE_DATA_DIR: dir }, { own: true, root })

describe('Windows 꼴의 자리', () => {
  it('기본 자리와 옮긴 자리 — 다른 드라이브도 된다', () => {
    expect([userDir(home, {}), at('E:\\mine'), at('E:/mine/')]).toEqual([`${home}\\${USER_FOLDER}`, 'E:\\mine', 'E:\\mine\\'.slice(0, 7)])
  })
  it('드라이브 맨 위 · 홈(대소문자가 달라도) · 저장소 안 · 다른 자료 폴더 · OneDrive · 네트워크 · 상대 경로는 멈춘다', () => {
    for (const bad of ['C:\\', 'E:\\', home, home.toUpperCase().replace('C:', 'c:'), 'd:\\Code\\madeleine\\x', `${home}\\.Madeleine\\x`, `${home}\\.gliam`, `${home}\\OneDrive\\x`, `${home}\\OneDrive - Mock Co\\x`, '\\\\server\\share\\x', 'mine', 'C:mine', '']) expect(() => at(bad), bad).toThrow()
  })
  it('막이와 DB의 자리', () => {
    const env = { MADELEINE_DATA_DIR: 'E:\\mine' }
    expect(guardedDirs(home, env)).toEqual([`${home}\\.gliam`, `${home}\\.madeleine`, 'E:\\mine'])
    expect([inUserFolder('e:\\MINE\\home', home, '', env), inUserFolder('E:\\mine2\\home', home, '', env), inCloud('D:\\Dropbox\\x', home), inCloud('D:\\boxes\\x', home)]).toEqual([true, false, true, false])
    const place = (e: Record<string, string>, site: 'author' | 'team') => dbPlaceOf(e, site, { home, root, fallback: 'embedded', platform: 'win32' })
    expect([place({}, 'author'), place({ MADELEINE_DB_DIR: 'E:\\db' }, 'team')]).toEqual([{ kind: 'embedded', dir: `${home}\\${USER_FOLDER}\\db`, notice: null }, { kind: 'embedded', dir: 'E:\\db-dev', notice: null }])
    for (const bad of ['E:\\', home, 'D:\\code\\madeleine\\out', 'db']) expect(() => place({ MADELEINE_DB_DIR: bad }, 'team'), bad).toThrow()
  })
})
