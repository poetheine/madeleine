---
name: madeleine-first-run
description: Install and start Madeleine on this computer, or find out why it does not start
---

# First run

Help the person get to the home screen, or tell them the one thing that is in the way.

## 1. Look, and change nothing

- `node --version` should be 24 or later, and `pnpm --version` should start with 11.
- Is there a `node_modules` folder here? If not, the packages are not installed yet.
- Is there a `~/.madeleine` folder? If there is, someone has used Madeleine here before. Say so. It is kept, and nothing in it needs to be changed to start. Do not list what is inside `db`, `my-documents` or `home`.

## 2. Name one problem at a time

Say what is missing, and give the one command that fixes it. Installing Node, pnpm or the packages (`pnpm install`) reaches the internet and changes the computer, so wait for a yes.

## 3. Start

`pnpm start` keeps running until `Ctrl+C`. Run it in the background, or ask the person to run it in their own terminal, which is better if they want to keep using it after this conversation.

It is ready when it prints an address. The first start also builds the screens and creates the database. To stop an app you started, interrupt it as `Ctrl+C` does and wait until it has ended. Do not force it to quit.

The messages are in Korean, as UTF-8. If they look garbled on Windows, the reading went wrong, not the app. Read the output again as UTF-8, for example with `Get-Content -Encoding UTF8`.

If it stops instead, read the message. `docs/madeleine/faq.md` lists the messages with what to do. Two things never to do:

- Do not delete or rename `~/.madeleine`, or any `db.lock` file, to get past an error. If the message says that another program's folder is there, show the person the two choices in the FAQ and let them do it.
- Do not stop a program you did not start. If the port is taken, say which port, and offer to change it in `~/.madeleine/config.json` instead. Keep the other fields in that file, and say first that unfinished text and memos still waiting in the browser do not follow to the new address.

## 4. The first five minutes

Ask the person to open the address. Then suggest one step: paste a web address they want to see again into the memo box, and press `링크로 저장` (save as link). `docs/madeleine/get-started.md` has the rest.

Do not save anything for them unless they ask. The example button `예시로 채운 홈 보기` only shows a sample and saves nothing.

## Finished when

The person sees the home on their screen, or knows the one thing that is in the way and the next command. Say how to stop the app and how to start it again.
