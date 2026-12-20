import { describe, expect, it } from 'vitest'
import tokens from './tokens.css?raw'

describe('tokens.css', () => {
  it.each([
    '--ligand-color-primary',
    '--ligand-color-primary-hover',
    '--ligand-color-error',
    '--ligand-color-surface',
    '--ligand-color-border',
    '--ligand-color-text',
    '--ligand-spacing-md',
    '--ligand-field-height',
  ])('defines the contract token %s', (name) => {
    expect(tokens).toMatch(new RegExp(`${name}\\s*:`))
  })
})
