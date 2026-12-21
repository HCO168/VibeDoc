# VibeDoc 文档入口

`doc/` 分为两部分：

- **人类区 `doc/human/`**：你亲自写的需求原话、UI 草图、逻辑规则，以及等你拍板的问题。AI 只读原件。详见 `doc/human/README.md`。
- **AI 维护区（其余目录）**：当前行为与接口契约、功能文档、进度与 QA 交接、变更记录。AI 写作规则见 `doc/AGENTS.md`。

这些文档都可以在 VibeDoc 看板里浏览和编辑（`vibedoc serve`）。

## 我想……

| 我想 | 去看 |
| --- | --- |
| 提一个新需求 / 放一张 UI 草图 | `doc/human/requests/`、`doc/human/ui-sketch/`，或看板「项目管理」 |
| 看有哪些功能、提一个新功能、看哪些已上线／在做 | `doc/features/`，或看板「功能文档」 |
| 写下我要的逻辑并跟踪实现状态 | `doc/human/rules/`，或看板「规则看板」 |
| 新建或修改数据库表 | `doc/table-changes/`，或看板代码地图的「数据库」 |
| 回答等我决定的问题 | `doc/human/open_questions.md`，或看板「项目管理 → 待决问题」 |
| 查找 TypeScript 函数与调用链 | [分析范围和调用证据](behavior/typescript.md) |
| 检索概念、分析影响、追溯决策 | [项目知识](behavior/knowledge.md) · [概念表](knowledge.json) · [决策记录](decisions/) |
| 按任务定位仓库、查看依赖和工作树 | [多仓工作区](behavior/workspace.md) · [功能说明](features/app.md) |
| 看项目里程碑、依赖和发布准备 | `doc/roadmap/`，或看板「项目管理 → 路线图」 |
| 看现在有哪些待办 | `doc/todo.md` |
| 看有什么需要我人工验收 | `doc/totest/` |
| 看最近完成了什么 | `doc/change_logs/`（按日期目录），或看板「项目管理 → 变更日志」 |
| 看某功能应该怎么表现 | `doc/behavior/` |
| 看给人读的交付说明 | `doc/human/deliverable/` |
