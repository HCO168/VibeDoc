# 变更日志

每次完成的改动一份记录：`<日期>/<时分秒>_<职责头衔>_<英文短名>.md`，由 `vibedoc changelog new --role <职责头衔> --slug <短名>` 生成。首行头部记录时间、职责头衔和当前 Git 分支，例如 `## time: 2026-12-03 10:20:00 GMT+8 | role: tab-button-fixer | branch: codex/tab-button-fix`；不在 Git 仓库里时不写分支，detached HEAD 记为 `detached@<短提交号>`。

职责头衔（`role`）写成「负责对象 + 职责」的小写连字符形式，说明这次改动由谁负责什么，例如 `docs-feature-developer`、`survey-website-developer`、`tab-button-fixer`。

- 禁止 agent 或模型名：`claude`、`codex`、`gpt` 等。
- 禁止只写层级或通用岗位：`frontend`、`backend`、`fullstack`、`frontend-developer`、`backend-developer`、`fullstack-developer`、`developer`、`docs`、`ops`、`tooling` 等。
- 例外：只有用户明确说这次是通用 developer 时，才加 `--generic`（看板里选「通用 developer」）。

内容包括用户原始要求、做了什么与原因、影响范围、同步了哪些文档、实际运行的检查和未解决的交接；不得写入密码、令牌、验证码或私有地址。历史记录只作参考，不覆盖当前行为文档与代码。
