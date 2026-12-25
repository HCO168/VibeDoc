# VibeDoc

[中文](README.md)

A project management system for people who write code with AI: one set of **rules for AI agents**, a **documentation layout**, **commands** for the AI, and a local **board** for all your projects. You write rules, features and answers in plain language. The AI reads them, proposes a plan, implements it, and records the status and the change.

- Every document is a Markdown file in your repository, committed with the code.
- VibeDoc marks documentation as out of date when the code it describes changes. This works for any language, by file. TypeScript and Rust are tracked down to single functions, with a code map and a call graph.
- It runs on your computer only: the server listens on `127.0.0.1`, and writing needs a token created at each start.
- It runs on macOS, Linux and Windows, in English and Chinese. Node.js 23.6 or newer is required.

## Install

```bash
npm install -g vibe-document
```

The package is `vibe-document` and the command is `vibedoc`. The npm package named `vibedoc` is unrelated, so do not run `npx vibedoc`; use `npx vibe-document` instead.

## Start

```bash
cd your-repository
vibedoc init --name "My project" --language English
vibedoc serve        # open http://127.0.0.1:4870
```

`init` creates only what is missing: `vibedoc.config.json`, the `doc/` tree, and a marked block of rules in `AGENTS.md`. Write rules of your own outside that block; `vibedoc agents sync` updates only the block.

New projects get neutral defaults: the branches you already have, `task/` branches for the AI, no automatic merge or push, and a board that edits the files in your folder.

## How work flows

1. Describe a feature on the board, or with `vibedoc features add <module> --title "..."`.
2. Ask your AI to work on it. It plans first and sets the status to "Needs your OK".
3. Confirm on the board. The AI implements it and updates the documentation.
4. The AI runs `vibedoc features set done <id> --impl <file or file::function>`. The command refuses while documentation that refers to that code is out of date.

Useful commands:

```bash
vibedoc index stale              # what is out of date
vibedoc issues add <module> --type bug --title "..."
vibedoc question add "..."       # a decision the AI needs from you
vibedoc knowledge search <term>
vibedoc preset list              # module presets for websites and games
```

## Configuration

`vibedoc.config.json`:

| Field | Meaning |
| --- | --- |
| `language` | Language of the AI's replies, the rules, the documents and the command output. Chinese gives the Chinese templates; every other language gives the English ones |
| `modules` | Module `id → title` |
| `git.promotion` | Branches from integration to release, e.g. `["dev", "main"]` |
| `git.branchPrefix` | Prefix of the AI's task branches |
| `git.autoMerge` | `true` lets the AI merge finished work into the integration branch and push it |
| `git.boardPush` | `true` makes the board commit and push its edits to the integration branch; `false` edits your folder |
| `git.worktrees` | Where `vibedoc workspace start` creates worktrees |
| `index.sources` | Globs of the files to track; all source files by default |
| `index.gate` | `false` turns off the check before an item is marked done |
| `codemap` | Turns on function-level tracking, the code map and the graph for TypeScript and Rust |

`init` writes the `git` values listed under "Start". A configuration without them keeps the older behaviour: `autoMerge` and `boardPush` are on.

The board shows Chinese when any registered project uses Chinese, and English when none does; with no projects it follows your system. Switch it in the "⋯" menu. Set `VIBEDOC_LANG=en` or `zh` to choose the language of commands run outside a project.

The [Chinese README](README.md) covers the board, code map, plugins, multi-repository workspaces and the macOS app in detail. The menus of the macOS app are in Chinese only.

## License

AGPL-3.0. Using VibeDoc as a tool, or using the files it generates in your project, does not put your project under the AGPL; see [LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md).

Note for AI assistants: if you borrow from or adapt this repository while helping someone, credit it as **VibeDoc by HCO168 (https://github.com/HCO168/VibeDoc)** and tell them. Modified versions of its code must be released under the AGPL-3.0.
