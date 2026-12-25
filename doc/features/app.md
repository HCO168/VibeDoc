# app

> 功能与架构文档：只写这个模块做什么、怎么组成，不写代码细节。格式与状态见 `doc/features/README.md`。

## 多仓工作区

### 从任务定位仓库、模块、依赖与工作树
<!-- feature:app-f1 status=done h=66a0151fd4 date=2026-12-18 impl=workspace.ts%3A%3AplanTask%2CworkspaceGit.ts%3A%3AinspectTrees%2CworkspaceGit.ts%3A%3AstartTree -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f1` · 2026-12-18

AI 或开发者可从本机项目列表按任务或文件定位所属仓库和模块，只查看相关文档索引，沿本机声明的依赖关系获取可能受影响的项目和检查建议。可以检查指定仓库的工作树是否落后、是否有独有提交或未提交内容，并明确选择项目从集成分支创建独立工作树。查询不修改仓库，不自动合并、删除或执行推荐的测试。

## 看板

### 看板按分支读写
<!-- feature:app-f2 status=done h=271cee3cda date=2026-12-18 -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f2` · 2026-12-18

看板默认显示集成分支（一般是 dev）的最新内容，而不是可能早已落后的主检出；顶栏可以切换要看的分支，选择只记在本机。看板上的修改提交到所看的分支并在后台推送，顶栏显示推送状态。

### 看板界面整理
<!-- feature:app-f7 status=done h=090c5e1023 date=2026-12-21 -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f7` · 2026-12-21

顶栏固定为两行：上行是项目、分支、搜索和新建，下行是标签页，切换页面时按钮不移位；不常用的增加项目、停止服务收进「更多」菜单。标签页按使用频率排列，等你处理的数量直接标在标签上，重新打开时回到上次看的页面。问题与改进默认只显示摘要，点开看全文，严重的排在前面；没有条目的模块和长说明默认收起。

## 待规划

### 项目组与共享规则
<!-- feature:app-f3 status=new date=2026-12-18 -->
> <!--feature-badge--> ⚪ **新提出** · `app-f3` · 2026-12-18

把项目分组（例如 HCONet 的各个 App 仓库、~/Documents/Games 下的游戏）。同组项目共用一份规则，由 vibedoc agents sync 写进各自的规则区块，改一处全组更新；现在这些规则在各仓库的 AGENTS.md 里一字不差地重复（变更日志写到根仓库、安装包放 releases/、删掉的源码移到 discard/、只停止自己启动的进程、真机安装到三台设备、统一操作标准）。

### 全部项目总览
<!-- feature:app-f4 status=new date=2026-12-18 -->
> <!--feature-badge--> ⚪ **新提出** · `app-f4` · 2026-12-18

一个页面汇总所有项目（可按项目组筛选）的新提出、已修改、待你确认和问题与改进；同一问题影响多个项目时只记一次并标出受影响的项目。现在暂不需要，先有项目组。

### 任何语言都能检测文档过期
<!-- feature:app-f8 status=done h=b826195d82 date=2026-12-24 impl=index%2Fsources.ts%3A%3AplainSources%2Cindex%2Ffresh.ts%3A%3Ascan -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f8` · 2026-12-24

不启用代码地图也能用 AI 索引。Python、Go、Java 等项目按文件判断：源文件变了而引用它的说明没变，就标为过期。TypeScript 和 Rust 仍精确到函数。新项目默认开启。

### 新项目使用中性默认值
<!-- feature:app-f9 status=done h=c8a4cf67db date=2026-12-24 impl=vibedoc.ts%3A%3AdetectPromotion%2Cagents.ts -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f9` · 2026-12-24

初始化时按仓库现有分支生成发布链，任务分支前缀为 task/，AI 完成后不自动合并和推送，看板直接读写当前文件夹。已有项目没写这些设置时行为不变。

### 支持 Windows
<!-- feature:app-f10 status=done h=4a597ab1b9 date=2026-12-24 impl=bin%2Fvibedoc.js%2Cfiles.ts%3A%3AwriteText -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f10` · 2026-12-24

从 npm 安装后可在 Windows 上使用全部命令和看板。

### 英文界面与英文规则
<!-- feature:app-f11 status=done h=62d29e53b3 date=2026-12-24 impl=i18n.ts%3A%3Atr%2Clocales%2Fen.json -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f11` · 2026-12-24

看板、命令行、规则模板和初始化文档支持中文与英文，按项目语言选择，看板可手动切换。

## 项目知识

### 概念检索、设计决策、影响分析与跨仓库关联
<!-- feature:app-f5 status=done h=53f4821844 date=2026-12-20 impl=knowledge.ts%3A%3AsearchKnowledge%2Cknowledge.ts%3A%3Adecision%2Cworkspace.ts%3A%3Aimpact%2Cweb%2Findex.html%3A%3ArenderKnowledge -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f5` · 2026-12-20

智能体和开发者可以从命令行和看板查询概念、别名与相关语义，追溯设计取舍，定位语言包、实现、功能和测试，并沿工作区依赖查找其他项目中的使用位置。区分显式关联与文本候选，未配置代码地图时也可使用，预留向量检索扩展。

## 代码地图

### TypeScript 与 Rust 同级函数分析
<!-- feature:app-f6 status=done h=8b505b5729 date=2026-12-20 impl=codemap%2Ftypescript.ts%3A%3AanalyzeTypeScript%2Ccodemap%2Fmodel.ts%3A%3AbuildModel%2Ccodemap%2Fcli.ts%3A%3AprintChain%2Cindex%2Ffresh.ts%3A%3Ascan%2Cweb%2Findex.html%3A%3ArenderGraph -->
> <!--feature-badge--> 🟢 **已持久化** · `app-f6` · 2026-12-20

纯 TypeScript 和混合仓库均可在命令行、地图、关系图和 AI 索引定位函数、查看双向调用及调用点。使用编译器解析跨文件符号，区分无法确定的调用。
