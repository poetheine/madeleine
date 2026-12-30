// @vitest-environment jsdom
// 페르소나 바꾸기의 전환이 까닭 없이 화면을 붙들지 않는다 (이슈 #258): 전환이 도는 동안의 누름은 링크에 닿지 않는다.
// 새 껍데기를 기다리되, 주소가 또 바뀌거나 이동이 막히면 바로 끝낸다. 진짜 브라우저의 것은 scripts/basics-check.mjs의 ③
import { createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createBrowserRouter, RouterProvider, useBlocker, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaListProvider, usePersonaNavigate } from '@madeleine/foundry/persona'
import { moveWithFade } from '../../../packages/foundry/src/shared/persona/transition'
import { PERSONAS } from '../src/app/personas'

const HERE = '/gliam/writer/today'
const THERE = '/cns/parent/home'

// 브라우저의 전환을 흉내 낸다: update가 끝난 때와 그만둔 횟수를 센다
let skipped = 0
let updated: number | null = null
let began = 0
const startViewTransition = (update: () => Promise<void>) => {
  began = performance.now()
  let refuse = (_: Error) => {}
  const cut = new Promise<never>((_, no) => (refuse = no))
  const done = Promise.resolve().then(update).then(() => void (updated = performance.now() - began))
  return { ready: Promise.race([done, cut]), finished: done, skipTransition: () => (skipped++, refuse(new Error('AbortError'))) }
}
const doc = { startViewTransition }
const wait = (ms: number) => new Promise((go) => setTimeout(go, ms))
const shell = (id: string) => (document.body.innerHTML = `<div class="shell" data-persona="${id}"></div>`)
const push = (to: string) => () => window.history.pushState(null, '', to)

let entries: EventTarget
const entryChanged = (navigationType: string) => entries.dispatchEvent(Object.assign(new Event('currententrychange'), { navigationType }))
beforeEach(() => {
  skipped = 0
  updated = null
  window.history.replaceState(null, '', HERE)
  shell('writer')
  entries = new EventTarget()
  vi.stubGlobal('navigation', entries)
})
afterEach(() => vi.unstubAllGlobals())

describe('전환이 기다리는 것', () => {
  it('새 껍데기가 서면 끝난다 — 그만두지 않는다', async () => {
    moveWithFade(doc, push(THERE), 'parent')
    await wait(60)
    expect(updated).toBeNull()
    shell('parent')
    await wait(20)
    expect(updated).not.toBeNull()
    expect(skipped).toBe(0)
  })
  it('새 껍데기가 끝내 서지 않으면 600ms에 끝난다', async () => {
    moveWithFade(doc, push(THERE), 'parent')
    await wait(700)
    expect(updated).toBeGreaterThan(550)
    expect(skipped).toBe(0)
  })
  it('기다리는 동안 뒤로 · 앞으로 가면 바로 그만둔다', async () => {
    moveWithFade(doc, push(THERE), 'parent')
    await wait(20)
    window.dispatchEvent(new PopStateEvent('popstate'))
    await wait(20)
    expect(updated).toBeLessThan(200)
    expect(skipped).toBe(1)
  })
  it('기다리는 동안 다른 곳으로 옮겨도 바로 그만둔다. 자리를 바꿔 적는 것(넘겨주기)은 계속 기다린다', async () => {
    moveWithFade(doc, push(THERE), 'parent')
    await wait(20)
    entryChanged('replace')
    await wait(20)
    expect([updated, skipped]).toEqual([null, 0])
    entryChanged('push')
    await wait(20)
    expect(updated).toBeLessThan(200)
    expect(skipped).toBe(1)
  })
  it('이동이 막혀 주소가 그대로면 기다리지 않는다', async () => {
    moveWithFade(doc, async () => {}, 'parent')
    await wait(20)
    expect(updated).toBeLessThan(200)
    expect(skipped).toBe(1)
  })
  it('다 끝난 뒤의 뒤로 가기는 듣지 않는다', async () => {
    moveWithFade(doc, push(THERE), 'writer')
    await wait(20)
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(skipped).toBe(0)
  })
})

describe('라우터와 함께', () => {
  let root: Root
  let go: (to: string) => void
  let hold = false
  const Probe = () => {
    go = usePersonaNavigate()
    useBlocker(() => hold)
    return h('i', null, useLocation().pathname)
  }
  const start = async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    Object.assign(document, { startViewTransition })
    const box = document.body.appendChild(document.createElement('div'))
    root = createRoot(box)
    const router = createBrowserRouter([{ path: '*', element: h(Probe) }])
    root.render(h(PersonaListProvider, { value: PERSONAS }, h(RouterProvider, { router })))
    await vi.waitFor(() => expect(box.textContent).toBe(HERE))
  }
  afterEach(() => {
    root.unmount()
    hold = false
    delete (document as { startViewTransition?: unknown }).startViewTransition
  })

  it('옮겨 간 뒤에는 껍데기를 기다리고, 뒤로 가면 그만둔다', async () => {
    await start()
    go(THERE)
    await wait(60)
    expect(window.location.pathname).toBe(THERE)
    expect([updated, skipped]).toEqual([null, 0])
    window.history.back()
    await vi.waitFor(() => expect(skipped).toBe(1))
    expect(updated).toBeLessThan(400)
  })
  it('고치던 것을 묻느라 막히면 바로 그만둔다', async () => {
    await start()
    hold = true
    go(THERE)
    await vi.waitFor(() => expect(skipped).toBe(1))
    expect(window.location.pathname).toBe(HERE)
    expect(updated).toBeLessThan(400)
  })
})
