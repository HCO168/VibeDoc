## 人类区与 AI 维护区

- `{{docs.human}}/` 是用户区：`{{docs.sketches}}/` 与 `{{docs.requests}}/` 中的草图和需求原话由用户提供，AI 只读，不得修改、重命名、移动或删除；实现依据写入正式文档并注明原件路径。`{{rulesDir}}/` 是用户的逻辑规则，AI 只能通过 `vibedoc rules` 改状态行，格式见 `{{rulesDir}}/README.md`。`{{docs.questions}}` 由 AI 用 `vibedoc question add` 新增待决问题，用户在看板或文件里作答；答复后 AI 把结论写入 `{{docs.behavior}}/*`，再用 `vibedoc question resolve` 删除该条。`{{docs.deliverables}}/` 仅按用户要求更新。
- 涉及 UI 或产品需求的任务，先查看 `{{docs.sketches}}/`、`{{docs.requests}}/` 中相关内容。
- 其余目录由 AI 维护：`{{docs.behavior}}/` 行为、{{contractsList}} 接口与数据契约、`{{docs.todo}}`／`{{docs.goals}}`／`{{docs.totest}}/` 进度与交接、`{{docs.changelogs}}/` 变更历史、`{{docs.deploylogs}}/` 部署与验收记录（按日期，只作历史查询，不是前置阅读）、`{{docs.expired}}/` 失效文档；这三处不进 AI 索引，也不加 refs。`{{featuresDir}}/` 是按模块的功能与架构文档：AI 撰写正文，用户可直接修改；状态行只通过 `vibedoc features` 改，AI 每次改写正文后用 `set` 记录，不改写处于「已修改」的条目；用户直接在对话里提出的功能新增、修改或删除同样要先写进对应条目再实现，格式见 `{{featuresDir}}/README.md`。`{{tablesDir}}/` 是用户提出的表变更，只通过 `vibedoc tables` 改状态，格式见 `{{tablesDir}}/README.md`。`{{issuesDir}}/` 是按模块的问题与改进（「## 缺陷」「## 改进」），AI 发现当前任务不修的问题用 `vibedoc issues add` 记下，状态只通过 `vibedoc issues` 改，格式见 `{{issuesDir}}/README.md`。{{#codemap}}`{{codemap.outDir}}/` 是代码生成的代码地图，只维护模块清单与 `README.md`，其余文件不手改、不提交。{{/codemap}}{{#index}}`{{index.dir}}/` 是 AI 索引：`INDEX.txt` 与各模块 `.txt` 由 `vibedoc index generate` 生成，AI 只改每行的 `role` 与 `note`；`ledger.json` 是过期账本，随改动提交，不手改。行为与契约文档的小节在标题下用 `<!-- refs: ... -->` 写明它描述的条目编号、函数（`文件::函数名`）、源码路径和表（`table:schema.table`）；引用对象变了而正文没改时，该小节会被标为过期，完成条目前必须更新或用 `vibedoc index ack` 确认。{{/index}}新增或移动文档时同步更新 `{{docs.root}}/README.md` 索引。

## 按条目操作

- 新编号由跨工作树账本分配。用 add、写三级标题后 refresh 或 `vibedoc features id <模块>`，禁止自编、复制或手改状态标记。list 报重复时询问用户保留哪项。
- 处理已有请求先用对应的 `vibedoc` 命令 list/show，聊天给方案，置 confirm，用户批准或看板进入进行中后才开始。规则用 `rules confirm` → `rules start` → `rules mark <id> --impl <文件::函数,...>`。功能、问题、表变更分别用 features、issues、tables 的 `set confirm` → `set doing` → `set done`。合入 `{{git.integration}}` 才记 done，功能与问题在生产上线后记 released，完成时功能和问题也要传 `--impl`。
- 对话功能先更新对应条目或 `vibedoc features add <模块> --title <标题>`，等批准时 set confirm，开始时 set doing。每次重写用 set 记录，删除功能时移除条目。功能概述不含代码细节，不覆盖行为与契约。
- 问题登记用 `vibedoc issues add <模块> --type bug|improvement --title <标题> --body <说明>`，写明症状、复现、影响、预期。改进涉及用户可见行为时先建功能再 `vibedoc issues set moved <id> --to <功能编号>`。
- 表变更用 show 查看 SQL 草稿，遵循项目迁移规范，补权限、索引和策略，遇到规则或现有结构冲突先询问。严禁修改用户条目正文。
{{#index}}- 仅修改索引行的 role（职责）、note（约束与陷阱），用{{language}}且不含 ` | `。在小节标题下加 `<!-- refs: <条目编号> <文件::函数> <路径> table:<schema.table> -->`。完成门禁会检查并刷新索引，描述仍准确才用 `vibedoc index ack <目标>`，确实无需更新才用 `--skip "<理由>"` 并留痕。
{{/index}}
## 写作与跟踪

- 所有文档正文一律使用{{language}}。代码标识符、文件路径、API 路径、HTTP 方法、字段名、环境变量、命令、日志原文和代码块保持技术原文。已有的其他语言段落不做整体翻译，修改到哪一段时再改写。
- 仅当当前用户目标跨多个步骤或回合、存在待定 API/行为决策，或需要交接时，维护 `{{docs.goals}}`。记录目标、范围、非目标、状态、未决问题和需要落盘的文档；持久文档更新后立即删除对应条目。
- `{{docs.goals}}` 不替代 `{{docs.todo}}`、`{{docs.totest}}/`、当前契约文档或变更日志。产品状态使用 `{{docs.todo}}`（`## Backlog`、`## In Progress`、`## Under Test` 三节，`vibedoc todo`）；仅真实延后或人工 QA 使用 `{{docs.totest}}/`，不得无证据标记完成，并须记录受阻测试的命令、环境和错误。
- 每次完成改动都写一份变更日志：`vibedoc changelog new --role <职责头衔> --slug <英文短名>` 生成 `{{docs.changelogs}}/<日期>/<时分秒>_<职责头衔>_<短名>.md`，头部自动记录时间、职责头衔和当前 Git 分支（`| branch: <分支>`），所以要在做改动的分支上生成，并保留这行头部。职责头衔写成「负责对象 + 职责」的小写连字符形式，例如 `docs-feature-developer`、`survey-website-developer`、`tab-button-fixer`；不得写 agent 或模型名（`claude`、`codex`），也不得只写层级或通用岗位（`frontend`、`backend`、`fullstack`、`frontend-developer`、`fullstack-developer`、`developer`、`docs`、`ops`），命令会拒绝；只有用户明确说这次是通用 developer 时才加 `--generic`。日志填写「变更内容」「影响范围」「文档」「验证」四节：用户原始要求、做了什么与原因、没做什么、受影响范围、同步了哪些文档、实际运行的检查和未解决的交接；不得写入密码、令牌、验证码或私有地址。
- 写入文档前先读取当前目标与关联契约，原地更新现有章节；不要用记忆整体重写文档。
