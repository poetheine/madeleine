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
| Calendar | Today, the month and the next public holidays of South Korea. See [below](#the-calendar-card) |

Any of them can have [a look of its own](#give-a-card-a-look).

## Show a list as a table

When you add a data card, choose `목록` (list), `표` (table) or `세기` (count) under how it looks. For a card you already have, press `고치기` on the home, select the card and change it there. A table shows the same rows in columns.

- **Up to five columns, with the first one.** Add, remove and move them with the buttons. A card of links also has a column for where each link goes. You do not add it, and it does not count, so a card of links can show six.
- When the card is narrow, the last columns are hidden first. Their names appear at the bottom of the card after `넓히면` (if you widen it).
- The card does not scroll. It shows as many rows as fit. Make it taller to see more.

## The calendar card

Press `카드 더하기`, and choose `달력` (calendar) under `날짜` (date). It shows today and the month. On a larger card, the next three public holidays follow.

- `한 주의 첫날` (first day of the week): `일요일` (Sunday) or `월요일` (Monday).
- `공휴일 보이기` (show public holidays): turn it off for a calendar without them.
- **The public holidays are those of South Korea, for 2026 and 2027 only.** They are in a file that comes with the app, and the app does not ask any service for them. In another year the card says `2028년의 공휴일은 아직 없다` (no public holidays for 2028 yet).
- A small card shows only the day. The month appears from 3 columns wide and 5 rows high.
- It has no appointments. It does not read a calendar you keep somewhere else.

In the file, it looks like this. Leave `week` out to start on Sunday, and `holidays` out to show them.

```json
{
  "id": "calendar-7qk2mx",
  "title": "Calendar",
  "source": { "kind": "calendar", "week": "monday", "holidays": false }
}
```

## Give a card a look

Each card can have its own background, border and text colors.

1. Press `고치기` on the home and open the card. When you add a new card, it is in the same window.
2. Open `꾸밈` (look) and choose. The preview shows the card on a light screen and on a dark one.
3. Press `이렇게 고치기` (change it like this), or the button that places a new card. Then press `끝내기` on the home to save.

`준비된 꾸밈` (ready-made looks) has four sets with three colors each. They are a good place to start, and you can change any part of one:

| Set | What it is |
|---|---|
| `물들임` (tinted) | one soft color |
| `모눈종이` (grid paper) | small dots on near white |
| `새벽` (dawn) | a dark gradient |
| `색종이` (colored paper) | one strong color. It stays the same on a dark screen |

| To change | Choose |
|---|---|
| `배경색` (background color) | A color, or `투명` (clear). `진하기` sets how strong it is |
| `배경 이미지` (background image) | `그라디언트` (gradient), `SVG 코드` (SVG code) or `이미지 파일` (image file). `그림 가라앉히기` puts a thin layer over the picture, so that the text stays readable |
| `테두리` (border) | How thick it is and its color, or none |
| `제목의 색` (title color), `본문의 색` (text color) | `저절로` (automatic) picks a color that reads well on the background |
| `어두운 화면에서` (on a dark screen) | `자동 조절` (adjust by itself) or `유지` (keep it as it is) |

If the text is hard to read, the window says so and still lets you save. To take a look off, choose `꾸미지 않음` (no look). SVG code can be up to 8 KB and may hold only shapes and colors. Text, scripts and movement are not accepted.

We have checked looks in Chromium, the base of Chrome and Edge. Safari and Firefox are not checked yet.

### Use your own picture

1. Make a folder named `card-images` in your [data folder](./your-data.md): `~/.madeleine/card-images`. The app does not make it for you.
2. Put a picture right in it, not in a folder inside. JPG, PNG and WebP work, up to 3 MB and 4096 pixels on each side. Moving pictures do not.
3. In `꾸밈`, choose `이미지 파일` and then the name of the picture. If you added it just now, press `목록 다시 읽기` (read the list again).

**The picture stays on this computer.** The app shows it from that folder and does not send it anywhere. But **whoever sees your screen sees it too.** Think of that before you share a screen, or send a screenshot, with a photo behind a card.

The app remembers the picture you chose, not only its name. If you put another picture in its place under the same name, the card shows only its color and [waits for you](#cards-that-wait-for-you) again.

### A look in the file

A card with a `look` inside `cards`. Write only what you want to change.

```json
{
  "id": "links-4tq8vn",
  "title": "Saved lately",
  "source": { "kind": "table", "table": "portal.links", "order": ["-createdAt"], "row": { "text": "label" } },
  "look": {
    "background": "#0f3d3e",
    "image": { "file": "harbor.jpg" },
    "borderWidth": 0,
    "title": "#ffffff",
    "text": "#e6f1f0"
  }
}
```

- A color is `#` and six digits. For a picture, write only the name of the file, with the same capital and small letters. Addresses and paths are not accepted.
- `css` in a card is checked but not drawn yet. A card with it waits, and cannot be accepted.
- **If a card file comes from somebody else, look at the picture in the window of `확인할 카드` before you accept it.** A picture can hold words that look like part of the app.
- To open the home with every look off, add `?plain` to the end of its address. New looks cannot be accepted there.
- **Versions before this one cannot draw a card that has a look, or a calendar.** They show why in its place, and draw the rest of the home.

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

`text` is the first column. The others are `label`, `counts` and `meta`, up to four together. Versions from before tables leave such a card out and say why. The rest of the home is drawn.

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

[A look](#give-a-card-a-look) changed in the file shows at once when it has only colors, a gradient and a border, and its text reads well on light and dark screens. Otherwise only the look waits: the card keeps its earlier look and shows its data as usual. A look with SVG code or a picture always waits.

The mark does not go away by itself. Above the cards on the home there is a line named `확인할 카드` (cards to check). Press the name of a card there to see what changed.

- **A new card:** if it is what you asked for, press `봤다` (seen). The mark goes away.
- **A card waiting with its earlier look:** press `받아들이기` (accept) if the change is yours, or `앞 모습으로` (back to the earlier look) if you do not know it. If only the look waits, the button says `꾸밈 되돌리기` (undo the look), and the window draws both looks side by side.

This is also where you see what changed when you let an agent edit your cards.

## Ask an agent

Cards are files, so you can ask a coding agent to "put a card with this week's links on my home". Let it read [schemas/README.md](https://github.com/poetheine/madeleine/blob/main/schemas/README.md) (in Korean) first. It has all the rules, fields and limits, with examples.

## Go back

Each time you save on screen, the file from just before is kept in `home/.backups/`. To go back, copy it to `home/<persona>.json`. The open home follows. Edits you make in the file by hand are not kept there, so copy the file before a big change.

To start over, rename `home/<persona>.json`. The default home is drawn again.
