import { lazy } from 'react'
import type { LigandAdapter } from '../../types'

/**
 * Native Adapter
 * Uses only native HTML elements with no external UI dependency.
 * Best for internal testing, lightweight bundles, or early-stage projects.
 */
export const adapterNative: LigandAdapter = {
  name: 'native',

  // No framework setup required, so no `Provider`.

  cells: {
    text:     lazy(() => import('./LigandInputText').then(m => ({ default: m.LigandInputText }))),
    number:   lazy(() => import('./LigandInputNumber').then(m => ({ default: m.LigandInputNumber }))),
    select:   lazy(() => import('./LigandSelect').then(m => ({ default: m.LigandSelect }))),
    checkbox: lazy(() => import('./LigandCheckbox').then(m => ({ default: m.LigandCheckbox }))),
    'radio-group': lazy(() => import('./LigandRadioGroup').then(m => ({ default: m.LigandRadioGroup }))),
    'checkbox-group': lazy(() => import('./LigandCheckboxGroup').then(m => ({ default: m.LigandCheckboxGroup }))),
    date:     lazy(() => import('./LigandDatePicker').then(m => ({ default: m.LigandDatePicker }))),
    textarea: lazy(() => import('./LigandTextarea').then(m => ({ default: m.LigandTextarea }))),
  },
}
