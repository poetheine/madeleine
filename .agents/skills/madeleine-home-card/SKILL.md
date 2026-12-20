---
name: madeleine-home-card
description: Add, change, hide or move a card on a Madeleine home by editing the person's card file
---

# Home card

One request is one card. Change only what was asked.

## 1. Read

- `schemas/README.md`. It has every field, the limits, and examples to copy.
- The person's file, `~/.madeleine/home/<persona>.json`, if it exists. The folder is in `MADELEINE_DATA_DIR` instead when that is set. Which persona? Ask if it is not clear: `ceo`, `writer` or `parent`.
- `schemas/pages/<persona>/home.json` for the ids of the default cards. Only read it. Updates replace it.

## 2. Keep a copy

Copy the file first to `~/.madeleine/home-copies/<persona>-<date and time>.json`. Create that folder if it is not there. Do not put the copy in `home` itself, where the check counts it as a mistake. The app does not keep a copy when a file is edited by hand. Never write over an earlier copy. If there is no file yet, say that undoing means renaming the new one to `<persona>.json.off`.

## 3. Change one card

- Read the file again just before you write. The person may have saved on screen in the meantime.
- Leave the other cards, `layout`, `hidden`, `grid` and any field you do not know as they are.
- Look at `grid.cols` before you write numbers in `layout`. If it is 24, the numbers are twice those in the examples.
- Give a new card a new `id`, such as `links-k3f9tq`. Never change the `id` of a card that exists.
- To replace a default card, write the whole card with the same `id`. Fields are not merged.
- A shortcut points at a saved link by its number (`link:40`) or at a screen by its name. There is no field for an address. If you do not know the number, ask the person to add the shortcut on screen.

Ask first when the request means hiding or removing a card, replacing a card the person made, or changing several cards.

## 4. Check

Run `pnpm schema:check --my-home`. In Claude Code it refuses to read the person's file without `--my-home`. It prints the folder it looked in. If the person moved the data folder, give it the same `MADELEINE_DATA_DIR`.

- `내 카드 파일 0개` means the file is in the wrong place.
- `✗` names the card and the field that is wrong. Fix it, and run it again. Never delete or move a copy to make the check pass.

## 5. Tell the person

- Reload the home. The app does not need to be restarted.
- A new card is marked as not confirmed. A changed card may wait with its earlier look. Only the person can confirm it, on screen: press the name of the card in the line `확인할 카드` above the cards, then `봤다` for a new card, or `받아들이기` for one that waits. Tell them so. Do not touch `.confirmed`.
- Say what you changed, and give the command that puts the copy back. Putting it back also drops later edits. The person can delete the copy when they no longer need it.

## Finished when

The check passes, every other card is as it was, and the person knows how to undo it.
