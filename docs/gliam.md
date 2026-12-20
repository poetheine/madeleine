# Gliam: writing a book

[한국어](./ko/gliam.md) · [Get started](./get-started.md) · [FAQ](./faq.md)

Gliam is the app for people who write books. Switch the persona to **작가** (writer) in the bar on the left to open it. It shows the list of posts next to your characters, places and scenes. A post is one piece of the book, such as a chapter.

**It does not handle the text of your manuscript.** You write that in the editor you already use. In Gliam you see which posts there are, what is left to do, and what your characters know.

## Learn with the sample

Open `책` (books) in the bar and press `예시 책 만들기` (make a sample book). You get a made-up book, 《유리병 속의 항구》 (The Harbor in a Glass Bottle), with a set of characters. The examples on this page come from it.

## Make a book

Press `책 더하기` (add a book) and give it a title. A folder with a `manifest.json` is created under `writing/books/` in your [data folder](./your-data.md).

```json
{
  "title": "Letters from the Winter Sea",
  "description": null,
  "groups": [
    {
      "title": "Part one",
      "kind": "magazine",
      "slug": "first",
      "url": null,
      "include": true,
      "posts": [
        { "key": "first-letter", "title": "The first letter", "description": null },
        { "key": "low-tide", "title": "Low tide", "description": "Rewrite from the weather on" }
      ]
    }
  ]
}
```

- `groups` are groups of posts, and `posts` are the posts in each. They show in the order you write them.
- `key` is the tag of a post. Make it unique within the book, and do not change it later.
- `description` is your note on that post.

**Posts cannot be added on screen yet.** Add lines to the file, then press `파일에서 다시 들이기` (read the files again). If something is wrong, it stops and names the post and the field.

## Keep the file and the screen together

| Where you edited | What to do |
|---|---|
| The file | Press `파일에서 다시 들이기` (read the files again) |
| The screen (notes on posts) | Press `고친 것을 파일에 적기` (write edits to the file). It shows the fields that will change and writes them when you confirm |

If you edited both, settle the screen first. While there are edits not yet written to the file, reading the files again stops and tells you. Drop the ones you do not need with `이 고침 버리기` (drop this edit) in the preview.

## Connect a manuscript folder you have

Write its place in `config.json` and start the app again.

```json
{ "writing": "~/manuscripts" }
```

The books listed in `books/books.json` in that folder show up too. The only thing the app changes there is the `manifest.json` of a book, and only when you confirm `고친 것을 파일에 적기`. Books you make in the app always go to the data folder, not here.

## Sets: the stage your characters stand on

A set is a folder with the characters, places, scenes and facts of one story. Press `이 책의 세트 만들기` (make a set for this book) on the page of a book, and it is created under `sets/` with sample notes. One note is one card, and you can open the whole folder in Obsidian.

| View | What you see |
|---|---|
| 무대 (stage) | Pick a scene: its place, who is there, and what each character **knows and does not know at that moment** |
| 표 (table) | Who knows which fact, and from when |
| 인물 시트 (character sheet) | How each character looks, speaks, and what they want |
| 핫시팅 (hot seating) | Ask a character a question at that scene, and write the answer yourself |
| 관계도 (relations) | How the characters are related |

No AI writes the answers. Hot seating is where you answer as the character.

### Who learns what, and when

The heart of a set is its **fact** notes. This is `사실/깨진 병.md` (facts / the broken bottle):

```markdown
---
type: "fact"
knowers:
  - "[[노을]]@1"
  - "[[물결]]@2"
about:
  - "[[유리 공방]]"
---

항구가 든 병의 바닥에 금이 갔다
```

- `"[[노을]]@1"` means that the character 노을 knows it from scene 1. 물결 learns it in scene 2.
- For a fact everyone knows, write only the scene number, such as `since: 1`, in place of `knowers`.

What a character wants can change between scenes too. Put both `goal` and `goal@2` in a character note, and the second one shows from scene 2.

After you edit a note, press `새로 보기` (refresh) on the page of the set.

## Put things away

There is no button on screen to delete a book or a set. To take one off the list, delete its line in `writing/books/books.json` (books) or `sets.json` (sets). The files stay, so delete the folder yourself if you do not need it.

## Not there yet

- Writing the manuscript in the app, and seeing it laid out as a book
- Adding groups and posts on screen
- Bringing in published posts from other services
