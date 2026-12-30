# Get started

[한국어](./ko/get-started.md) · [FAQ](./faq.md)

From installing to your first saved link and a book of your own. It takes about ten minutes. The screens are in Korean only for now, so the names of buttons are given in Korean with their meaning.

## 1. Prerequisites

| What | Check it with | Expect |
|---|---|---|
| [Node.js](https://nodejs.org) | `node --version` | `v24` or later |
| [pnpm](https://pnpm.io/installation) | `pnpm --version` | starts with `11` |
| Git | `git --version` | any version |

If you do not have pnpm, run `npm install -g pnpm@11`.

## 2. Install and start

```sh
git clone https://github.com/poetheine/madeleine.git
cd madeleine
pnpm install
pnpm start
```

The first start takes a few seconds longer, because it builds the screens, then these docs, and runs the database migrations. Each build says when it starts and ends. When it is ready, you see this. `열기` is the address to open, `자료` is where your data is, and `끄기` is how to stop:

```text
Madeleine 켜기
  화면을 짓는다 (처음 한 번)
  화면을 지었다 (12초)
  문서를 짓는다 (처음 한 번)
  문서를 지었다 (글 32편 · 3초)
  …

  Madeleine
  자료를 옮겨 오지 않고, 있는 자리를 가리켜 다시 찾는 작업 공간

  열기     http://127.0.0.1:19130/#k=…
           한 번 · 10분 안. 연 브라우저는 다음부터 http://127.0.0.1:19130
  자료     ~/.madeleine   (이 컴퓨터에만 있습니다)
  끄기     Ctrl+C
  …
```

Open the address next to `열기` (it ends in `#k=…`) in your browser. It works once, within 10 minutes; after that this browser opens **http://127.0.0.1:19130** directly.

The first time, it asks `비밀번호를 정해 둘까요?` (set a password?). With a password you can sign in from another browser without the terminal. Press `나중에` (later) to go on without one; you can [set it at any time](./faq.md#how-do-i-set-a-password).

Leave the terminal window open while you use it. These pages are at **http://127.0.0.1:19130/docs/madeleine/**, and the `문서 · 도움말` (docs and help) button at the bottom of the app's left bar opens them. If it does not start, see the [FAQ](./faq.md#it-does-not-start).

## 3. Save your first link

1. Paste a URL you want to see again into the memo box on the home. If none comes to mind, press `연습용 주소 넣기` (put in a practice URL).
2. Below the box you see how it will be saved. Press `링크로 저장` (save as link).
3. The link appears on the card **최근 저장한 링크** (recently saved links).

Add something like `#reading` after the URL, and the link gets that label. For text without a URL, press `남기기` (keep) to save it as a memo.

To see what a filled home looks like first, press `예시로 채운 홈 보기` (show a sample home). It only shows the sample and saves nothing. The button is there only until you save something.

## 4. Find it again

Press the search box at the top, or `⌘K` (`Ctrl+K` on Windows), and type the name of a link, a keyword or one of [your pages](./pages.md).

As links pile up, group them with **keywords** (키워드). A keyword can hold many links, and a link can belong to many keywords.

## 5. Switch persona

Press `C` in the bar on the left to choose between CEO, writer (작가) and parent (부모). The cards on the home and the menu in the bar change to fit that role. A persona is not an account, and it does not keep separate data, except for its memos. You can also [make your own](./personas.md).

If you chose **작가** (writer), open `책` (books) in the bar and press `예시 책 만들기` (make a sample book). A book and a set of characters are created as files, and you can change or delete them as you learn.

## 6. Write down your context

Press `쓰기` (write) on the card **나의 맥락** (my context). Write what you are doing and why, and what to do first when you come back. Press `저장` (save), and it shows on the card each time you open the home. Each persona has a document of its own.

## 7. Stop and start again

Press `Ctrl+C` in the terminal to stop. To start again, run `pnpm start`. What you saved is still there. From the second time on, the terminal shows a short message. To see the first one again, run `pnpm start --guide`.

To build without starting: `pnpm build:screens` builds the screens (stop the app first), and `pnpm build:docs` builds these docs (it can run while the app is on). `pnpm start` then skips what is already built.

To have it start when you log in to your computer, see [Start at login](./start-at-login.md).

## Where to go next

- Your files and backups: [Where your data lives](./your-data.md)
- Only what one piece of work needs: [Situations](./situations.md)
- Making the home your own: [Home cards](./home-cards.md)
- More boards of cards beside the home: [My pages](./pages.md)
- Writing a book: [Gliam](./gliam.md)
- When something is in the way: [FAQ](./faq.md)
