// 폴더의 이름 바꾸기와 지우기. Windows에서는 방금 닫은 파일을 바이러스 검사나 탐색기가 잠깐 쥐고 있으면 거절되므로, 그때만 조금씩 기다려 다시 한다
import { renameSync, rmSync } from 'node:fs'

const HELD = new Set(['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY'])

// 나머지 값은 시험이 바꿔 끼운다
export async function moveDir(from: string, to: string, { platform = process.platform as string, rename = renameSync as (from: string, to: string) => void, waitMs = 100, tries = 50 } = {}): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      return rename(from, to)
    } catch (e) {
      if (platform !== 'win32' || i >= tries || !HELD.has((e as NodeJS.ErrnoException).code ?? '')) throw e
      await new Promise((r) => setTimeout(r, waitMs))
    }
  }
}

export const removeAll = (p: string) => rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
