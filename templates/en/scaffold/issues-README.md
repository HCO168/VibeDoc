# Bugs and improvements

By module: **what is broken (bugs)** and **what could work better without being a new feature (improvements)**. One file `<module>.md` per module; module names are in `modules` or `modulesFile` of `vibedoc.config.json`.

- Problems the AI finds but does not fix in the current task are recorded with `vibedoc issues add`, not just mentioned in the chat.
- You can click "Report" on the "Issues" page, or add a `###` item to the right section of the file. VibeDoc assigns the ids; do not write them by hand.
- An improvement that changes what users see becomes an item in the feature document once you approve it (status "Moved to feature", with the feature id) and is tracked there.

## Format

```markdown
# Accounts and security (auth)

> Bugs and improvements: …

## Bugs

### Wrong message for an expired code
<!-- issue:auth-i2 status=new -->
> <!--issue-badge--> ⚪ **New** · `auth-i2`

To reproduce: submit the code after 10 minutes; the message says "wrong code" instead of "expired".
Impact: users think they made a typo.

## Improvements

### The sign-in page remembers the last account
…
```

- `## Bugs`: what happens, how to reproduce it, who is affected, what was expected.
- `## Improvements`: how it is now, how it should be, and why.
- Each item is a `###` heading. The two lines below it (`<!-- issue:... -->` and `> <!--issue-badge-->`) are maintained by tools; do not edit them.

## Statuses

| Status | Meaning | Changed by |
| --- | --- | --- |
| ⚪ New | not handled yet | recorded by you or the AI |
| 🟣 Needs your OK | the AI proposed a plan in the chat | the AI; you choose "Approve the plan and start" or "Send back" on the board |
| 🔵 In progress | the AI is fixing it | the AI |
| 🟢 Fixed | the fix is in the main development branch | the AI |
| 🚀 Released | the fix is in production | the AI, after the release |
| ↗️ Moved to feature | the improvement became a feature item | the AI, with the feature id |
| 🟠 Edited | you changed the text after the AI recorded it | automatic, when the text differs from what the AI recorded |
| ⏸ Parked | not for now | you, with "Parked" or "Resume" on the board |

## How the AI maintains them

- When you say "fix issue auth-i2", the AI reads it with `vibedoc issues show`, proposes a plan and marks it "Needs your OK". After your approval it becomes "In progress", then "Fixed" once in the main development branch, and "Released" after the release.
- If an improvement changes what users see, the AI first records it with `vibedoc features add`, then marks it with `vibedoc issues set moved <id> --to <feature id>`.
- `vibedoc issues list` shows open items (`--type bug|improvement` for one kind), and `vibedoc issues summary` counts them by module.
