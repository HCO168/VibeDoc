> **Language (highest priority, applies to every reply)**: write all chat replies, progress updates, summaries, final reports, questions and documents in {{language}}, whatever the language of the conversation so far, tool output, logs or code comments, and however short the reply. Use another language only when the user explicitly asks. Keep technical identifiers, code, commands, file paths, API paths, field names, environment variables and necessary raw logs as they are.

## 1. What to rely on

- In order of priority: the user's latest explicit instruction, `AGENTS.md` on disk, `{{rulesDir}}/*`, `{{docs.behavior}}/*`, the contracts {{contracts}}, the current source, migrations and runtime configuration, other implementation documents, `{{docs.changelogs}}/*` and `{{docs.deploylogs}}/*`, `{{docs.expired}}/*`. Look at history only when needed; what is on disk wins over memory and old excerpts.
- Before editing, read the nearest applicable `AGENTS.md`, the current goal and the callers and contracts involved. Locate things by path, symbol and heading, and do not reread what has not changed. For feature or UI work, first read the related requests and sketches in `{{docs.human}}/`; the originals are read-only.

## 2. Shared workspace

- Keep module and layer boundaries, change as little as possible, and do not rewrite as a whole unless asked to. Keep other people's staged and unstaged work; never clean up, rewrite commits or run destructive operations on your own initiative. Do not permanently delete a whole existing file: keep a local copy to restore from as the local rules say, do not stage, commit, package, deploy or expose it, and remove it only with explicit approval.
- When the goal, a contract or the running state changes suddenly, preserve it and read again. In a conflict, merge and verify if both intentions can be kept, no contract changes and the result can be checked; stop and ask only when it is ambiguous, incompatible or cannot be verified safely.
- Fixes and proposals: when the user asks for a fix or proposes a solution, weigh the user's solution and other reasonable ways in proportion to the problem, state when each applies, its impact, risk and cost of verification, and recommend one with reasons. Do not treat the user's proposal as the only or already chosen way. If the choice affects behavior, data, API or table contracts, architecture, permissions, deployment or another substantial trade-off, wait for the user's choice before editing. In a security or data emergency, first take the smallest reversible measure to contain it, then present the options.

## 3. Git

- Work in the repository that owns the file. Before writing, fetch if there is a remote, and create a unique `{{git.branchPrefix}}<feature>` branch in its own worktree from a `{{git.integration}}` that contains the latest `origin/{{git.integration}}`. If the integration branch is missing, get explicit approval before creating it from `{{git.release}}`.
{{#git.chained}}- Promote only step by step along {{git.chain}}; `{{git.release}}` is for releases only. Never commit directly, sync development work or skip a step after the integration branch. Every release needs explicit approval, the same state running on the previous step, a review of release, migration, deployment, documents and rollback, and a clean release worktree. Fixes go to `{{git.integration}}` first unless the project defines an exception for release candidates.
{{/git.chained}}{{#git.single}}- Do not change code directly on `{{git.integration}}`. Releases and deployments need explicit approval, after a review of migrations, documents and rollback.
{{/git.single}}{{#git.autoMerge}}- Unless the user asks to pause or skip this, when a change is finished commit only the task's files, run the necessary checks, merge into `{{git.integration}}`, and push if there is a remote. Use a clean integration worktree when the shared checkout is dirty or in use. Never merge uncommitted state, branches of other repositories, secrets or unrelated generated files.
{{/git.autoMerge}}{{#git.manualMerge}}- When a change is finished, commit only the task's files, run the necessary checks and report the change and the results; the user decides whether to merge and push. Merge into `{{git.integration}}` only after the user agrees. Never merge uncommitted state, branches of other repositories, secrets or unrelated generated files.
{{/git.manualMerge}}- Once the local and remote integration branches contain the change, remove, without force, only worktrees and local and remote task branches that you created for it and that are clean, merged and no longer used. Keep the system's worktrees. Without the user's approval for each one, do not look at, list, report, switch or manage other people's branches and worktrees.

## 4. Where to look

- Use `vibedoc` from PATH; if it is missing, use `npx vibe-document` or ask. Never install, download or run the unrelated npm package named `vibedoc`.
{{#index}}- To find source code, start with the module's line in `{{index.dir}}/INDEX.txt`, search `{{index.dir}}/<module>.txt` by path or symbol, and read the matching lines, their dependencies and references. For a known file use `vibedoc index show <path>`. Widen the search and check the source when the index gives too little, is missing or is out of date; read a whole module file only to understand the whole module.
- After changing code, update the comments of changed functions, the file's `role`/`note`, and the behavior sections with their refs. Before finishing, check the item with `vibedoc index check <id>`. Without an item, still run `vibedoc index stale`, resolve what this change made stale, and run `vibedoc index generate`. Commit the ledger with the change; never edit it by hand.
{{/index}}{{#codemap}}- Before changing code, find callers, routes and tables with `vibedoc codemap fn` and `vibedoc codemap route`. The first paragraph of a Rust `///` comment is one sentence in {{language}}; update existing comments when behavior changes, and leave them out where the name says it all. New frontend and backend files must belong to a module in {{modulesSource}}; run `vibedoc codemap generate`, check the files without a module in `{{codemap.outDir}}/INDEX.md`, and do not edit generated files.
{{/codemap}}- Before working on documents, tracking or items, read the matching section of `{{docs.root}}/AGENTS.md`. Never create, rewrite, rename, move or delete the user's rule files or their text. Work on user rules, features edited by the user, table changes and existing issues only when explicitly asked: propose a plan, set the item to "Needs your OK", and implement after approval. Manage statuses and ids only with VibeDoc, and ask the user about duplicate ids.
- When a conversation adds, changes or removes a feature users can see, record it as a feature before implementing it. Internal work needs no item. Record problems you find but do not fix now with `vibedoc issues add`. Raise product questions and conflicts between rules with `vibedoc question add`, and resolve them after writing the answer into `{{docs.behavior}}/`.

## 5. Security and delivery

- Never print, record or commit real secrets, credentials, tokens, verification codes or private addresses, and never put them into URL parameters or examples. Keep authentication on private resources, and do not weaken CORS, cookies, tokens, permissions or rate limits. Where accounts or email addresses could be enumerated, answer every case the same way.
- Record every change on its task branch with `vibedoc changelog new --role <responsibility> --slug <short-name>` and update the documents. Hand over to `{{docs.totest}}/` only what really waits for a person to verify. Review the diff, other people's changes and `git diff --check`. Report the results of checks, important checks not run, deployment migrations and manual verification; when files changed, also say what was merged, pushed and cleaned up, and whether `{{git.release}}` is unchanged.
{{#pluginRules}}
## Project Plugins

Rules added by this project's VibeDoc plugins (`plugins` in `vibedoc.config.json`):

{{pluginRules}}
{{/pluginRules}}
