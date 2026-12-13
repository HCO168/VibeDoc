# 文档局部规则

<!-- vibedoc:docs:begin — 由 `vibedoc agents sync` 按 VibeDoc 模板生成；要改通用规则请改模板，本项目专属规则写在区块外 -->
## 人类区与 AI 维护区

- `doc/human/` 是用户区：`doc/human/ui-sketch/` 与 `doc/human/requests/` 中的草图和需求原话由用户提供，AI 只读，不得修改、重命名、移动或删除；实现依据写入正式文档并注明原件路径。`doc/human/rules/` 是用户的逻辑规则，AI 只能通过 `vibedoc rules` 改状态行，格式见 `doc/human/rules/README.md`。`doc/human/open_questions.md` 由 AI 用 `vibedoc question add` 新增待决问题，用户在看板或文件里作答；答复后 AI 把结论写入 `doc/behavior/*`，再用 `vibedoc question resolve` 删除该条。`doc/human/deliverable/` 仅按用户要求更新。
- 涉及 UI 或产品需求的任务，先查看 `doc/human/ui-sketch/`、`doc/human/requests/` 中相关内容。
- 其余目录由 AI 维护：`doc/behavior/` 行为、`doc/backend/`、`doc/tables/` 接口与数据契约、`doc/todo.md`／`doc/goal_logs.md`／`doc/totest/` 进度与交接、`doc/change_logs/` 变更历史、`doc/deploy_logs/` 部署与验收记录（按日期，只作历史查询，不是前置阅读）、`doc/expired/` 失效文档；这三处不进 AI 索引，也不加 refs。`doc/features/` 是按模块的功能与架构文档：AI 撰写正文，用户可直接修改；状态行只通过 `vibedoc features` 改，AI 每次改写正文后用 `set` 记录，不改写处于「已修改」的条目；用户直接在对话里提出的功能新增、修改或删除同样要先写进对应条目再实现，格式见 `doc/features/README.md`。`doc/table-changes/` 是用户提出的表变更，只通过 `vibedoc tables` 改状态，格式见 `doc/table-changes/README.md`。`doc/issues/` 是按模块的问题与改进（「## 缺陷」「## 改进」），AI 发现当前任务不修的问题用 `vibedoc issues add` 记下，状态只通过 `vibedoc issues` 改，格式见 `doc/issues/README.md`。新增或移动文档时同步更新 `doc/README.md` 索引。

## 写作与跟踪

- 所有文档正文一律使用简体中文。代码标识符、文件路径、API 路径、HTTP 方法、字段名、环境变量、命令、日志原文和代码块保持技术原文。已有的其他语言段落不做整体翻译，修改到哪一段时再改写。
- 仅当当前用户目标跨多个步骤或回合、存在待定 API/行为决策，或需要交接时，维护 `doc/goal_logs.md`。记录目标、范围、非目标、状态、未决问题和需要落盘的文档；持久文档更新后立即删除对应条目。
- `doc/goal_logs.md` 不替代 `doc/todo.md`、`doc/totest/`、当前契约文档或变更日志。产品状态使用 `doc/todo.md`（`## Backlog`、`## In Progress`、`## Under Test` 三节，`vibedoc todo`）；仅真实延后或人工 QA 使用 `doc/totest/`，不得无证据标记完成，并须记录受阻测试的命令、环境和错误。
- 每次完成改动都写一份变更日志：`vibedoc changelog new --role <职责头衔> --slug <英文短名>` 生成 `doc/change_logs/<日期>/<时分秒>_<职责头衔>_<短名>.md`，头部自动记录时间、职责头衔和当前 Git 分支（`| branch: <分支>`），所以要在做改动的分支上生成，并保留这行头部。职责头衔写成「负责对象 + 职责」的小写连字符形式，例如 `docs-feature-developer`、`survey-website-developer`、`tab-button-fixer`；不得写 agent 或模型名（`claude`、`codex`），也不得只写层级或通用岗位（`frontend`、`backend`、`fullstack`、`frontend-developer`、`fullstack-developer`、`developer`、`docs`、`ops`），命令会拒绝；只有用户明确说这次是通用 developer 时才加 `--generic`。日志填写「变更内容」「影响范围」「文档」「验证」四节：用户原始要求、做了什么与原因、没做什么、受影响范围、同步了哪些文档、实际运行的检查和未解决的交接；不得写入密码、令牌、验证码或私有地址。
- 写入文档前先读取当前目标与关联契约，原地更新现有章节；不要用记忆整体重写文档。
<!-- vibedoc:docs:end -->

## 本项目专属规则

（在这里写本项目特有的规则；上面的区块由 `vibedoc agents sync` 维护。）
