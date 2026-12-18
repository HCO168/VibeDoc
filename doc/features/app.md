# app

> 功能与架构文档：只写这个模块做什么、怎么组成，不写代码细节。格式与状态见 `doc/features/README.md`。

## 多仓工作区

### 从任务定位仓库、模块、依赖与工作树
<!-- feature:app-f1 status=done h=66a0151fd4 date=2026-12-18 impl=workspace.ts%3A%3AplanTask%2CworkspaceGit.ts%3A%3AinspectTrees%2CworkspaceGit.ts%3A%3AstartTree -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f1` · 2026-12-18

AI 或开发者可从本机项目列表按任务或文件定位所属仓库和模块，只查看相关文档索引，沿本机声明的依赖关系获取可能受影响的项目和检查建议。可以检查指定仓库的工作树是否落后、是否有独有提交或未提交内容，并明确选择项目从集成分支创建独立工作树。查询不修改仓库，不自动合并、删除或执行推荐的测试。
