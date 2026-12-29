import { useEffect, useRef, useState, type RefObject } from 'react'

// 남긴 메모 목록의 자리를 빌려 설 때(over): 칸이나 안내에 있는 동안만 선다. 목록으로 가면 방금 한 일의 안내도 걷는다(onList).
// 누르는 동안에는 판정을 미룬다 — 먼저 걷으면 목록이 제자리로 움직여 누르던 줄을 놓친다. 창을 바꾼 것은 떠난 것이 아니다 (blur를 보지 않는다).
// 메뉴를 폈다 닫는 것도 떠난 것이 아니다 (#248): 메뉴와 그것을 여는 단추에 있는 동안, 그리고 메뉴를 닫으려고 빈 곳을 누른 때에는 앞의 판정을 그대로 둔다
export type Over = { field: string; list: RefObject<HTMLElement | null> } // field = 글 칸의 id

const MENU = '[role="menu"]'
const inMenu = (el: Node) => el instanceof Element && el.closest(`${MENU}, [aria-haspopup="menu"]`) !== null

export function useNear(over: Over | undefined, box: RefObject<HTMLElement | null>, onList: () => void): boolean {
  const [near, setNear] = useState(true)
  const toList = useRef(onList)
  toList.current = onList
  const field = over?.field
  const list = over?.list
  useEffect(() => {
    if (!field || !list) return setNear(true)
    let at: Node | null = document.activeElement
    let down = false
    let shutting = false // 메뉴가 펴진 채로 눌렀다
    let late = 0
    const read = () => {
      const on = at
      setNear(!!on && (document.getElementById(field)?.contains(on) || box.current?.contains(on) || false))
      if (on && list.current?.contains(on)) toList.current()
    }
    const judge = () => {
      const toBlank = shutting && document.activeElement === document.body
      if (at && !list.current?.contains(at) && (inMenu(at) || toBlank)) return
      read()
    }
    const press = (e: Event) => {
      at = e.target as Node
      down = true
      shutting = document.querySelector(MENU) !== null
    }
    const lift = () => {
      if (!down) return
      down = false
      late = window.setTimeout(judge) // 누름(click)이 닿은 뒤
    }
    const enter = (e: Event) => {
      at = e.target as Node
      if (down) return
      shutting = false
      judge()
    }
    read()
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('pointerup', lift, true)
    document.addEventListener('pointercancel', lift, true)
    document.addEventListener('focusin', enter)
    return () => {
      window.clearTimeout(late) // 그 누름이 자리를 바꿨으면(펼치기 · 집중 모드) 앞 자리의 판정을 버린다
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('pointerup', lift, true)
      document.removeEventListener('pointercancel', lift, true)
      document.removeEventListener('focusin', enter)
    }
  }, [field, list, box])
  return near
}
