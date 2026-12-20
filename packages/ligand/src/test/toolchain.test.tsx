import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('toolchain', () => {
  it('renders React in jsdom', () => {
    render(<p>Ligand</p>)
    expect(screen.getByText('Ligand')).toBeInTheDocument()
  })
})
