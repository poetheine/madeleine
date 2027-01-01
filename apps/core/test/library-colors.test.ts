// @vitest-environment jsdom
// 책의 색과 작은 표지, 색을 고르는 부품 (이슈 #211, docs/plan/plan-book-info.md 16-5 · 16-6절). 책은 모두 지어낸 것이다
import { act, createElement as h, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { stopAtRefused } from '@madeleine/ligand'
import { ColorPick, hexOf } from '@madeleine/foundry/ui'
import { colorCells } from '../src/widgets/schema-views/expand/library/BookColors'
import { Cover, Spine } from '../src/widgets/schema-views/expand/library/Faces'
import { CLOTHS, colorsOf, contrast, COVER_SWATCHES, inkOn, INK_SWATCHES, lookOf, pairColors, READS } from '../src/widgets/schema-views/expand/library/look'
import { toBook } from '../src/widgets/schema-views/expand/libraryRows'

let box: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(() => {
  act(() => root.unmount())
  box.remove()
})

const books = Array.from({ length: 40 }, (_, i) => ({ title: `지어낸 책 ${i}`, author: '서단추', publisher: '빈배', pages: 100 + i * 13 }))

describe('두 색의 셈', () => {
  it('비운 책은 표의 색 그대로다', () => {
    for (const b of books) {
      const [cloth, a, c] = CLOTHS[lookOf(b).cloth]
      expect(colorsOf({ ...b, coverColor: '', inkColor: '' })).toEqual({ cloth, ink: inkOn(cloth), a, b: c })
    }
  })
  it('바탕만 고르면 글자는 또렷한 쪽이고, 어느 바탕이든 4.5를 넘는다. 무늬 위의 글도', () => {
    for (let i = 0; i < 4096; i += 7) {
      const coverColor = `#${[...i.toString(16).padStart(3, '0')].map((c) => c + c).join('')}`
      const { cloth, ink, a } = colorsOf({ ...books[0], coverColor })
      expect([cloth, contrast(cloth, ink) >= READS, contrast(a, inkOn(a)) >= READS]).toEqual([coverColor, true, true])
    }
  })
  it('줄의 값이 #과 여섯 자가 아니거나 바탕 없는 글자색이면 저절로', () => {
    const of = (coverColor: unknown, inkColor: unknown) => {
      const b = toBook({ id: 1, title: 'ㄱ', coverColor, inkColor }, [])
      return [b.coverColor, b.inkColor]
    }
    expect([of('#1f63e0', '#ffffff'), of('red;x', '#ffffff'), of('', '#ffffff'), of('#1f63e0', 'url(x)'), of(undefined, 3)]).toEqual([['#1f63e0', '#ffffff'], ['', ''], ['', ''], ['#1f63e0', ''], ['', '']])
  })
  it('글자색만 고르면 그때의 바탕도 적고, 바탕을 저절로로 되돌리면 글자색도 비운다', () => {
    const form = { ...books[3], coverColor: '', inkColor: '' }
    const own = colorsOf(books[3]).cloth
    const inked = pairColors({ ...form, inkColor: '#ffd400' }, form)
    expect(inked).toEqual({ ...form, coverColor: own, inkColor: '#ffd400' })
    expect(pairColors({ ...inked, title: '다른 제목' }, inked).coverColor).toBe(own)
    expect(pairColors({ ...inked, coverColor: '' }, inked)).toEqual(form)
    expect(pairColors({ ...form, title: 'ㄴ' }, form)).toEqual({ ...form, title: 'ㄴ' })
  })
  it('늘어놓은 바탕은 열아홉, 글자는 다섯. 이름과 색이 겹치지 않는다', () => {
    for (const [list, n] of [[COVER_SWATCHES, 19], [INK_SWATCHES, 5]] as const) expect([new Set(list.map((s) => s.value)).size, new Set(list.map((s) => s.label)).size, list.length]).toEqual([n, n, n])
  })
})

describe('책등과 표지', () => {
  const draw = (more: object) => {
    const book = { ...books[1], ...more }
    act(() => root.render(h('div', null, h(Spine, { book, look: { text: 'author', art: true } }), h(Cover, { book }))))
    const [spine, cover] = ['.bs-spine', '.bs-cover'].map((s) => box.querySelector<HTMLElement>(s)!)
    const v = (el: HTMLElement, k: string) => el.style.getPropertyValue(k)
    return { colors: [spine, cover].map((el) => [v(el, '--cloth'), v(el, '--ink')]), size: [v(spine, '--h'), v(spine, '--t')], text: [...cover.children].map((e) => e.textContent), hidden: cover.getAttribute('aria-hidden') }
  }
  it('같은 두 색이고, 색을 골라도 책등의 크기가 같다', () => {
    const plain = draw({})
    const picked = draw({ coverColor: '#1c2b5a', inkColor: '#ffd400' })
    expect([picked.colors, picked.size]).toEqual([[['#1c2b5a', '#ffd400'], ['#1c2b5a', '#ffd400']], plain.size])
    expect(plain.colors[0]).toEqual(plain.colors[1])
  })
  it('표지에는 적은 것만 있고 그림이 없다', () => {
    expect(draw({})).toMatchObject({ text: ['지어낸 책 1', '서단추', '빈배'], hidden: 'true' })
    expect(draw({ author: '', publisher: '' }).text).toEqual(['지어낸 책 1'])
    expect(box.querySelector('.bs-cover img, .bs-cover svg')).toBe(null)
  })
})

const type = (el: HTMLInputElement, text: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const leave = (el: HTMLInputElement) => act(() => void el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
const radio = (name: string) => box.querySelector<HTMLInputElement>(`[type=radio][aria-label="${name}"]`)!

describe('색을 고르는 부품', () => {
  let got: string[]
  const show = (start: string, more: object = { auto: '#1f63e0', free: true }) => {
    got = []
    const Host = () => {
      const [value, set] = useState(start)
      return h(ColorPick, { label: '바탕색', swatches: COVER_SWATCHES, value, onChange: (v) => (got.push(v), set(v)), ...more })
    }
    act(() => root.render(h(Host)))
    return box.querySelector<HTMLInputElement>('[type=text]')!
  }
  it('세 자 · 대문자 · # 없이도 읽고, 틀린 꼴은 null', () => {
    expect(['FFF', '#FfF', ' 1f63E0 ', '#12', '#12345', 'red', ''].map(hexOf)).toEqual(['#ffffff', '#ffffff', '#1f63e0', null, null, null, null])
  })
  it('고르면 값이 가고 이름이 글로 보인다. 저절로는 빈 글이다', () => {
    show('')
    act(() => radio('남색').click())
    expect([got, box.querySelector('legend')!.textContent, radio('남색').checked]).toEqual([['#1c2b5a'], '바탕색: 남색', true])
    act(() => radio('저절로').click())
    expect([got.at(-1), box.querySelector('legend')!.textContent]).toEqual(['', '바탕색: 저절로'])
  })
  it('여섯 자를 치는 동안 세 자에서 값이 바뀌지 않고, 세 자는 떠날 때 바뀐다', () => {
    const field = show('')
    for (const t of ['#', '#1', '#1f', '#1f6', '#1f63', '#1f63e', '#1f63e0']) type(field, t)
    expect(got).toEqual(['#1f63e0'])
    type(field, '#fd0')
    expect(got.length).toBe(1)
    leave(field)
    expect([got.at(-1), field.value]).toEqual(['#ffdd00', '#ffdd00'])
  })
  it('틀린 글이면 값이 그대로이고 저장이 멈춘다. 떠나면 까닭이 보이고, 색을 고르면 사라진다', () => {
    const field = show('#1c2b5a')
    type(field, '#1f63e')
    expect([got, box.querySelector('[role=alert]')]).toEqual([[], null])
    act(() => void expect(stopAtRefused(box)).toBe(true))
    expect([box.querySelector('[role=alert]')!.textContent, field.getAttribute('aria-invalid')]).toEqual(['#과 여섯 자로 적는다. 예: #1f63e0', 'true'])
    act(() => radio('노랑').click())
    expect([box.querySelector('[role=alert]'), field.value, stopAtRefused(box)]).toEqual([null, '#ffd400', false])
  })
  it('글을 다 지우고 떠나면 저절로. 저절로가 없는 자리에서는 값이 남는다', () => {
    const field = show('#1c2b5a')
    type(field, '')
    leave(field)
    expect(got).toEqual([''])
    const only = show('#1c2b5a', { free: true })
    type(only, '')
    leave(only)
    expect([got, only.value, box.querySelector('[data-auto]')]).toEqual([[], '#1c2b5a', null])
  })
  it('이름인 값은 적는 칸에 옮기지 않고, 이름을 보이라는 점만 글이 붙는다. 창의 색은 저절로의 색에서 시작한다', () => {
    const field = show('transparent', { auto: '#1f63e0', free: true, swatches: [{ value: 'transparent', label: '투명', css: 'none', named: true }, ...COVER_SWATCHES] })
    expect([field.value, [...box.querySelectorAll('.cpick__one')].map((e) => e.textContent).filter(Boolean), box.querySelector<HTMLInputElement>('[type=color]')!.value]).toEqual(['', ['저절로', '투명'], '#1f63e0'])
    leave(field)
    expect([got, box.querySelector('[role=alert]')]).toEqual([[], null])
  })
  it('이름으로 고르는 자리에는 적는 칸이 없다', () => expect([show('', {}), box.querySelector('[type=color]')]).toEqual([null, null]))
})

describe('글자색 칸', () => {
  const show = (coverColor: string, inkColor: string) => {
    const sent: string[] = []
    const cells = colorCells({ ...books[2], coverColor, inkColor }, true)
    act(() => root.render(h('div', null, cells.inkColor({ value: inkColor, onChange: (v) => sent.push(v as string) }))))
    return sent
  }
  it('대비를 늘 적고, 낮으면 알리고 저절로 되돌리는 단추를 준다', () => {
    show('#ffd400', '#000000')
    expect([box.querySelector('[role=status]')!.textContent, box.querySelector('button')]).toEqual(['글자와 바탕의 대비 14.7 : 1', null])
    const sent = show('#ffd400', '#ffffff')
    expect(box.querySelector('[role=status]')!.textContent).toMatch(/잘 읽히지 않는다.*1\.4 : 1/)
    act(() => box.querySelector('button')!.click())
    expect([sent, document.activeElement]).toEqual([[''], radio('저절로')])
  })
  it('4.5에 조금 모자란 것을 4.5라고 적지 않는다', () => {
    show('#ffffff', '#787878')
    expect(box.querySelector('[role=status]')!.textContent).toMatch(/잘 읽히지 않는다.*4\.4 : 1/)
  })
})
