# Change logs

One record per finished change: `<date>/<time>_<responsibility>_<short-name>.md`, created by `vibedoc changelog new --role <responsibility> --slug <short-name>`. The first line records the time, the responsibility and the current Git branch, for example `## time: 2026-12-03 10:20:00 GMT+8 | role: tab-button-fixer | branch: task/tab-button-fix`. Outside a Git repository no branch is written; a detached HEAD is recorded as `detached@<short commit>`.

The responsibility (`role`) is a lowercase, hyphenated title made of what is being worked on and the duty, for example `docs-feature-developer`, `survey-website-developer` or `tab-button-fixer`.

- No agent or model names: `claude`, `codex`, `gpt` and so on.
- No bare layers or generic jobs: `frontend`, `backend`, `fullstack`, `frontend-developer`, `backend-developer`, `fullstack-developer`, `developer`, `docs`, `ops`, `tooling` and so on.
- Exception: add `--generic` ("General developer" on the board) only when the user said this is general developer work.

A record contains the user's request, what was done and why, the impact, the documents updated, the checks actually run and what remains open. Never include passwords, tokens, verification codes or private addresses. Records are for reference; they do not override the current behavior documents and code.
