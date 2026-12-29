# Mixing UI libraries

[한국어](./ko/mixing-ui-libraries.md) · [Ideas](./concepts.md) · [FAQ](./faq.md)

How to bring another UI library into the screens of Madeleine, and what gets in the way. This page is for developers who have worked with React and CSS.

## What draws the screens today

| Where | What |
|---|---|
| The eight kinds of form fields | [Vaadin](https://vaadin.com/docs/latest/components) web components, connected through a [Ligand](./concepts.md) adapter |
| Buttons on the home and in memos | Vaadin |
| The shell, home cards, lists | HTML and CSS of our own |

A screen declares only "one text field, one date". The file that decides what draws them is `apps/core/src/app/ui-libraries.ts`.

## Three ways

| What you want | The way |
|---|---|
| Another library for a few fields | Replace only those cells in the current adapter. **This is the smallest step, and the one to start with** |
| Another library for all fields | Write a new adapter |
| Only inside a new screen or app of your own | Use the library directly on that screen. Declare forms with Ligand where you can |

## Replace one cell

This replaces the text field with another component. Create one file.

`apps/core/src/app/my-cells.tsx`

```tsx
import type { CellComponent, LigandAdapter } from '@madeleine/ligand'

// Put the component of your library in place of this <input>
const MyText: CellComponent<'text'> = ({ schema, value, onChange }) => (
  <input
    className="my-text"
    value={value ?? ''}
    onChange={(e) => onChange(e.currentTarget.value)}
    aria-label={schema.label}
    disabled={schema.disabled}
    readOnly={schema.readonly}
    required={schema.required}
  />
)

export const withMyCells = (base: LigandAdapter): LigandAdapter => ({ ...base, cells: { ...base.cells, text: MyText } })
```

In `apps/core/src/app/ui-libraries.ts`, add the import at the top, and change the line that makes `FORMS`.

```ts
import { withMyCells } from './my-cells'
```

```ts
export const FORMS = formsOf(UI_BASE, (types) => loadBase(types).then(withMyCells))
```

The text fields of every form are now drawn by the new component, and the other seven kinds stay with Vaadin. No screen that uses a form was changed.

**Keep to these**

- Values have the shape that Ligand gives them, not the shape of the library. A date is text such as `YYYY-MM-DD`, and an emptied number is `null`. If the library gives you a `Date`, convert it inside the cell.
- Pass `label`, `disabled`, `readonly` and `required` on to the component. Without them, a screen reader cannot name the field, or a field that should be closed is open.
- Take the value from `value` and report changes only through `onChange`. A cell does not keep a value of its own.

## Write a new adapter

`packages/ui-vaadin` is the example. Make a package beside it and connect all eight kinds: `text`, `textarea`, `number`, `date`, `select`, `checkbox`, `checkbox-group` and `radio-group`.

- If one is missing, `pnpm typecheck` stops.
- Load each cell with `lazy`. If you import them directly, screens without a form download the library too.
- If the library has to wrap the whole app, put that in the `Provider` of the adapter.
- Connect your adapter at `loadBase` in `ui-libraries.ts`.

## What gets in the way

### CSS

The CSS of Madeleine and the CSS of a library are **not kept apart.**

| What the library does | What happens |
|---|---|
| Sets variables such as `--accent` or `--muted` on `:root` | The colors of Madeleine change, because it has variables with the same names. The default variables of shadcn/ui do this |
| Sets `html { font-size: … }` | The text size of the whole screen changes |
| Resets `button`, `body` or `*` | The look of our screens is affected. Preflight of Tailwind does this |
| Uses a high value such as `z-index: 9999` | It covers the header and the status bar |

It works the other way too: the `button` rule of Madeleine reaches the buttons of the library.

**How to prevent it**

1. Leave the reset CSS out.
2. Set the variables of the library on the box around the cell, not on `:root`. `packages/ui-vaadin/src/boundary.css` does it this way.
3. If the library can add a prefix to its variables and classes, use one.
4. Web components with a Shadow DOM leak less. Fonts, colors and CSS variables still get in.

### Pop-ups

Some libraries attach lists and calendars to `document.body`. They then lose the CSS of the box around the cell, and cannot take the focus while a `<dialog>` is open. If there is a setting to open them in place, turn it on.

### React

The library has to share the React of this repository. First check that its `peerDependencies` accept React 19. With two copies of React, components that use hooks fail.

### Web components with the same name

A page can register a tag name only once. Do not bring in two versions of the same library.

### What it sends out

Some UI libraries send usage statistics. Read their documentation before you bring one in, and [check it yourself](./faq.md#can-i-check-that-myself) afterwards. In this repository the statistics code of Vaadin is replaced by an empty file (`packages/ui-vaadin/src/statistics-alias.ts`).

### Licenses

This repository is MIT, but a library you bring in may not be. When a library mixes free and paid components, check each component you want to use.

## Check it afterwards

1. `pnpm typecheck` and `pnpm test`
2. Run `pnpm api:dev` and `pnpm core:dev`, and open a form with the field you changed. Type something, save it, open it again, and see that the value is the same. Try **text that is composed while typing**, such as Korean, too.
3. Go into the field, choose, and leave it with the keyboard only.
4. Look at **screens you did not change**. The buttons, colors and text size of the home and the keyword page should be as before.
5. **Leave** the screen that uses the library, and look at the home again. Global CSS that was loaded once stays until you reload.

This changes the code of the repository, so later updates may conflict with it. We suggest a Git branch.
