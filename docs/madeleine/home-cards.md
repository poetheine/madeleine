# Home cards

[한국어](./ko/home-cards.md) · [Get started](./get-started.md) · [FAQ](./faq.md)

You can drag the cards of the home on screen, or edit a JSON file by hand. Both change the same file. When the home gets long, put some of the cards on a [page](./pages.md) of their own.

## On screen

Press `고치기` (edit) at the top right of the home. In a narrow window it cannot be pressed.

| To | Do this |
|---|---|
| Move | Drag a card. The others make room |
| Resize | Drag the corner of a card |
| Add | Press `카드 더하기` (add a card), or the `+` that appears in an empty cell |
| Put a default card away | Select it and hide it. You can place it again from the `카드 더하기` window |
| Undo | `한 걸음 되돌리기` (undo one step). `그만두기` (cancel) drops everything |

Press `끝내기` (finish) when you are done. That saves it. After saving, `마지막 저장 되돌리기` (undo the last save) takes back one save.

**With the keyboard:** focus a card and press Enter to pick it up. Move it with the arrows, resize it with `Shift` and the arrows, and press Enter to put it down. Esc cancels.

The memo box always stays at the top left. Only its size can change.

## Cards you can add

| Card | What it shows |
|---|---|
| Data | A list of that persona, such as links, keywords, books or meals. As a list, as a table, or only the count |
| One keyword and its links | Only the links that belong to the keyword you choose |
| Shortcut | Opens one saved link, one screen of the app, or one of [your pages](./pages.md) |
| Heading | One line of text above a group of cards |
| Document | One of your documents. For now it can be added only in the file |

## Show a list as a table

When you add a data card, choose `목록` (list), `표` (table) or `세기` (count) under how it looks. For a card you already have, press `고치기` on the home, select the card and change it there. A table shows the same rows in columns.

- **Up to five columns, with the first one.** Add, remove and move them with the buttons. A card of links also has a column for where each link goes. You do not add it, and it does not count.
- When the card is narrow, the last columns are hidden first. Their names appear at the bottom of the card after `넓히면` (if you widen it).
- The card does not scroll. It shows as many rows as fit. Make it taller to see more.

## Tick to-dos on a document card

On a document card, such as `나의 맥락` (my context), you can tick to-dos right on the home. Open the document with `열기` (open) on the card, write lines like these, and press `저장` (save).

```markdown
- [ ] Order two kinds of boxes
- [x] Send the form
```

The card on the home shows them with checkboxes. Press a box or the text next to it, and `[ ]` in the file becomes `[x]`. Press again to change it back. There is no separate save. With the keyboard, move with Tab and press Space.

- Ticking is all you can change on the card. Edit the text on the page of the document. The boxes in the preview there cannot be pressed.
- Lines that are faded or hidden at the bottom of the card cannot be pressed. Make the card larger, or press `열기`.
- `그사이 문서가 바뀌어 새로 읽었다. 아직 바꾸지 않았다` means that the file was changed somewhere else, so the card read it again and your tick was not made. Look at the new text and press again.
- `저장하지 않은 글이 있다. 문서를 열어 먼저 저장하거나 버린다` means that this browser holds text of that document you have not saved. Open it with `열기`, and save or drop that text first.

## In the file

There is one file for each persona in `home/` in your [data folder](./your-data.md): `ceo.json`, `writer.json` and `parent.json`. Create it if it is not there. The home of a [persona you made](./personas.md) is `<persona id>.json`, and the home of a [situation](./situations.md) is `<situation id>.json`. The cards of a page are in [another folder](./pages.md#the-files), with the same fields.

This puts a card at the lower left that counts the links you saved this week.

```json
{
  "persona": "ceo",
  "cards": [
    {
      "id": "count-8wm2xa",
      "title": "Saved this week",
      "source": {
        "kind": "table",
        "table": "portal.links",
        "filter": [{ "field": "createdAt", "is": "week" }],
        "show": "count"
      }
    }
  ],
  "layout": { "count-8wm2xa": [0, 6, 3, 2] }
}
```

Save it, and the card appears on the open home within a couple of seconds. You do not need to reload the page or restart the app.

The same goes for what the cards show. When you or an agent saves a link or a keyword somewhere else, the open home follows. If the file cannot be read, for example because a bracket is missing, the home you were looking at stays and says so.

While you are editing the home on screen, it does not change by itself. The line `화면 밖에서 홈이 바뀌었다` (the home changed outside the screen) appears at the top. Press `다시 읽기 — 고치던 것은 그대로 둔다` (read again, keep my edits) to bring the change in.

### A table card

Add `"show": "table"` to a card that shows a list. This one goes in `cards`.

```json
{
  "id": "table-4kd8wq",
  "title": "Saved lately",
  "source": {
    "kind": "table",
    "table": "portal.links",
    "order": ["-createdAt"],
    "row": { "text": "label", "meta": ["createdAt", "labelIds"] },
    "show": "table"
  }
}
```

`text` is the first column. The others are `label`, `counts` and `meta`, up to four together. Versions before this one leave such a card out and say why. The rest of the home is drawn.

### A shortcut to a page

Write `"to": "b/<page id>"` in the `source` of a [shortcut](#cards-you-can-add), with the id of a page of the same persona. Write `"title": "페이지"` as it is. The card then shows the name the page has now, so you do not need to copy it. A shortcut to a page cannot be on the home of a situation.

### Place and size

The four numbers in `layout` are `[x, y, width, height]`. The home is 12 columns wide, and x and y start at 0. `[0, 6, 3, 2]` is at the left edge, in the seventh row, 3 columns wide and 2 rows high. Without a line in `layout`, a card goes to an empty place.

For a finer grid, use 24 columns.

```json
{ "persona": "ceo", "grid": { "cols": 24 }, "layout": { "links": [12, 0, 12, 12] } }
```

24 columns split each of the 12 columns in half. When you change an existing file to 24, **double every number in `layout`**.

### Change or hide a default card

- If your card has the same `id` as a default card, yours takes its place **as a whole**.
- `"hidden": ["keywords"]` hides that card.
- The `id` of each default card is in `schemas/pages/<persona>/home.json`. Do not edit that file, because updates change it. On the home of a persona you made they are `keywords` and `links`.

### Check what you wrote

Run this in the `madeleine` folder.

```sh
pnpm schema:check
```

It names the card and the field that are wrong, and the names you can use. The other cards are still drawn when one is wrong.

## Cards that wait for you

The app notices when the file is changed outside of it. A new card shows at once, marked as not confirmed. One exception: on the home of a situation, a new card that reads something from outside that situation waits, and reads nothing until you accept it. If a card you had now **shows more data or opens another place**, the earlier version stays until you confirm.

The mark does not go away by itself. Above the cards on the home there is a line named `확인할 카드` (cards to check). Press the name of a card there to see what changed.

- **A new card:** if it is what you asked for, press `봤다` (seen). The mark goes away.
- **A card waiting with its earlier look:** press `받아들이기` (accept) if the change is yours, or `앞 모습으로` (back to the earlier look) if you do not know it.

This is also where you see what changed when you let an agent edit your cards.

## Ask an agent

Cards are files, so you can ask a coding agent to "put a card with this week's links on my home". Let it read [schemas/README.md](https://github.com/poetheine/madeleine/blob/main/schemas/README.md) (in Korean) first. It has all the rules, fields and limits, with examples.

## Go back

Each time you save on screen, the file from just before is kept in `home/.backups/`. To go back, copy it to `home/<persona>.json`. The open home follows. Edits you make in the file by hand are not kept there, so copy the file before a big change.

To start over, rename `home/<persona>.json`. The default home is drawn again.
