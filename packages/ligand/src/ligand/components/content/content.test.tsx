import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LigandAdapterProvider } from '../../context/LigandAdapterContext'
import type { LigandNode, TextBlockNode } from '../../types'
import { createFakeAdapter } from '../../../test/fakeAdapter'
import { LigandLayout } from '../layout/LigandLayout'
import { LigandImage } from './LigandImage'
import { LigandMarkdown } from './LigandMarkdown'
import { LigandTextBlock } from './LigandTextBlock'

describe('content nodes', () => {
  it.each<[TextBlockNode['variant'], string, string]>([
    ['heading', 'H2', 'ligand-text-block--heading'],
    ['subheading', 'H3', 'ligand-text-block--subheading'],
    ['caption', 'P', 'ligand-text-block--caption'],
    ['body', 'P', 'ligand-text-block--body'],
    [undefined, 'P', 'ligand-text-block--body'],
  ])('text-block variant %s renders <%s> with %s', (variant, tag, cls) => {
    render(<LigandTextBlock node={{ type: 'text-block', content: 'Hello', variant }} />)
    const el = screen.getByText('Hello')
    expect(el.tagName).toBe(tag)
    expect(el).toHaveClass('ligand-text-block', cls)
  })

  it('image renders src, alt (empty by default), width and caption', () => {
    const { container, rerender } = render(
      <LigandImage node={{ type: 'image', src: '/a.png', alt: 'A', width: '50%', caption: 'Cap' }} />,
    )
    const img = screen.getByRole('img', { name: 'A' })
    expect(img).toHaveAttribute('src', '/a.png')
    expect(img).toHaveStyle({ width: '50%' })
    expect(screen.getByText('Cap')).toHaveClass('ligand-image__caption')

    rerender(<LigandImage node={{ type: 'image', src: '/b.png' }} />)
    const plain = container.querySelector('img')!
    expect(plain).toHaveAttribute('alt', '')
    expect(plain.style.width).toBe('')
    expect(container.querySelector('figcaption')).toBeNull()
  })

  it('markdown shows raw content in <pre> without rendering it', () => {
    const { container } = render(<LigandMarkdown node={{ type: 'markdown', content: '# Title\n- item' }} />)
    const pre = container.querySelector('pre.ligand-markdown__content')!
    expect(pre.textContent).toBe('# Title\n- item')
    expect(container.querySelector('h1')).toBeNull()
  })

  it('renderer loads each content node lazily, at any level', async () => {
    const nodes: LigandNode[] = [
      { type: 'text-block', content: 'Top', variant: 'heading' },
      {
        type: 'card',
        children: [
          { type: 'image', src: '/c.png', alt: 'In card' },
          { type: 'markdown', content: '**md**' },
          { type: 'divider' },
        ],
      },
    ]
    const { container } = render(
      <LigandAdapterProvider adapter={createFakeAdapter()}>
        <LigandLayout nodes={nodes} />
      </LigandAdapterProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'Top' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'In card' })).toBeInTheDocument()
    expect(await screen.findByText('**md**')).toBeInTheDocument()
    expect(container.querySelector('hr.ligand-divider')).not.toBeNull()
  })
})
