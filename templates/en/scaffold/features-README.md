# Features and architecture

These documents describe, by module, **which features the project has and how it is built**, without code details (functions, API paths, table names, fields). One file `<module>.md` per module; module names are in `modules` or `modulesFile` of `vibedoc.config.json`.

- The AI writes and maintains the text and marks the status of each feature.
- You can edit a whole document directly (in an editor, or with "Edit document" on the "Features" page; double-clicking the text also works). Items you change become "Edited", and code changes only after you ask the AI to sync. When the board saves a document, each feature keeps its id and status by title; a renamed feature keeps them by its position in the section, a new `###` becomes "New", and a removed one disappears. If the document changed elsewhere (for example by the AI) while you were editing, the board refuses to overwrite it.
- Request a feature with "New feature" on the "Features" page, or add a `###` item to the file.

## Format

```markdown
# App (app)

> Features and architecture: …

Overview and architecture of the module: its parts, where data lives, how it relates to other modules.

## Sharing

### Share links
<!-- feature:app-f3 status=done h=... date=2026-11-03 -->
> <!--feature-badge--> 🟢 **Merged** · `app-f3` · 2026-11-03

Users can create a share link for their content, for viewing or editing…
```

- The text between the `#` title and the first `##` is the overview; it has no status.
- `##` is a section with any name; "Planned" holds features that were just requested.
- Each feature is a `###` heading. The two lines below it (`<!-- feature:... -->` and `> <!--feature-badge-->`) are maintained by tools; do not edit them.

## Statuses

| Status | Meaning | Changed by |
| --- | --- | --- |
| ⚪ New | not handled yet | a feature you request |
| 🟣 Needs your OK | the AI proposed a plan in the chat | the AI; you choose "Approve the plan and start" or "Send back" on the board |
| 🔵 In development | the AI is implementing it | the AI |
| 🟢 Merged | the code is in the main development branch | the AI |
| 🚀 Released | available in production | the AI, after the release |
| 🟠 Edited | you changed the text after the AI recorded it | automatic, when the text differs from what the AI recorded |
| ⏸ Parked | not for now | you, with "Parked" or "Resume" on the board |

## How the AI maintains them

- When you say "sync feature app-f3" or "sync the features of app", the AI reads the open items with `vibedoc features list|show` (comparing edited ones with the recorded text), writes the request into the document, proposes a plan in the chat and marks it "Needs your OK". After your approval it becomes "In development", then "Merged" once in the main development branch, and "Released" after the release.
- The AI records the text with `vibedoc features set <status> <id>` after every rewrite, so only your changes show as "Edited". It does not rewrite items you edited that are not synced yet.
- Features you add, change or remove in conversation go into these documents too, before the AI starts. Removed features are removed from the document. Internal changes users do not notice (tools, refactoring, infrastructure, tests, documents) need no item.
- When other work changes a feature, the AI updates its item as well.
- `vibedoc features summary` counts released, merged, in-development and open features by module.
