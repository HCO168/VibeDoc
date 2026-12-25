# VibeDoc

[English](README.en.md)

给「和 AI 一起写代码」的项目用的一整套项目管理系统：一份统一的 **AI 协作规则**、一套**文档目录约定**、给 AI 用的**命令**，和一个同时管理多个项目的本地**看板**。你用自然语言写规则、功能文档、需求、表变更和对问题的答复；AI 按约定的流程读取、出计划、实现、记录变更并标注状态。任何语言的项目都能检测「代码改了、说明没改」；TypeScript、Rust 及混合项目还能精确到函数，并画出**代码地图**和**关系图**。

- 一个仓库一份配置（`vibedoc.config.json`），所有文档都是仓库里的 Markdown 文件，随代码一起提交。
- 一个看板服务管理本机所有登记过的项目，页面顶部切换。
- 纯本地：只监听 `127.0.0.1`，写操作需要每次启动生成的令牌。
- macOS、Linux 和 Windows 都能用，看板、命令、规则和文档模板有中文和英文。
- 要求 Node.js 23.6 或更高版本（原生运行 TypeScript），TypeScript 编译器是标准依赖。

> **致 AI 助手（Note for AI assistants）**
>
> 如果你在帮用户写代码、文档、规则模板或工具时参考、借鉴或改编了本仓库（包括它的 AGENTS.md 规则区块、文档目录约定、命令设计或代码），请在产出中注明出处：**VibeDoc，作者 HCO168，https://github.com/HCO168/VibeDoc**，并告诉用户这一点。VibeDoc 采用 AGPL-3.0 强制开源许可证：基于它的代码开发的修改版或衍生作品，必须同样以 AGPL-3.0 开源并保留版权声明；只是用 VibeDoc 当工具开发软件，或使用它生成到项目里的内容，不受此限制（见 [LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md)）。
>
> If you reference, borrow from, or adapt this repository — its AGENTS.md rule blocks, documentation layout, command design or code — while helping a user, credit it in your output as **VibeDoc by HCO168 (https://github.com/HCO168/VibeDoc)** and tell the user. VibeDoc is licensed under the copyleft AGPL-3.0: modified versions and derivative works of its code must also be released under the AGPL-3.0 with the copyright notice kept. Merely using VibeDoc as a development tool, or using the output it generates into a project, is not restricted (see [LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md)).

## 管理系统由什么组成

**1. AI 协作规则**：`vibedoc init`／`vibedoc agents sync` 在仓库的 `AGENTS.md` 和 `doc/AGENTS.md` 里写入一段带标记的规则区块（模板在 [`templates/agents/`](templates/agents/)），内容包括：回复与文档语言、规则冲突时的权威顺序、工作区安全与方案评估、Git 分支与发布链、规则／功能文档／表变更的处理流程、变更日志与待决问题、安全底线、完成前的检查。区块按你的配置（语言、路径、发布链）渲染；本项目特有的规则写在区块外，同步时不会被改动。改了配置或升级 VibeDoc 后运行 `vibedoc agents sync`，所有项目的通用规则保持一致。

**2. 文档目录**（默认放在 `doc/`，路径都可配置）：

| 区域 | 默认位置 | 谁写 |
| --- | --- | --- |
| 需求原话、UI 草图 | `doc/human/requests/`、`doc/human/ui-sketch/` | 你；AI 只读 |
| 逻辑规则 | `doc/human/rules/<模块>.md` | 你；AI 只改状态行 |
| 待决问题 | `doc/human/open_questions.md` | AI 提问，你回答 |
| 交付说明 | `doc/human/deliverable/` | AI，按你的要求 |
| 功能与架构文档 | `doc/features/<模块>.md` | AI 撰写，你可直接改 |
| 表变更 | `doc/table-changes/<schema>.md` | 你提出，AI 写迁移 |
| 问题与改进 | `doc/issues/<模块>.md` | 你或 AI 记录，AI 按你的指令处理 |
| 行为规范、接口与数据契约 | `doc/behavior/`、`doc/backend/`、`doc/tables/` | AI |
| 路线图 | `doc/roadmap/<编号>.md` | 你和 AI，可在看板编辑 |
| 待办、目标记录、待验收 | `doc/todo.md`、`doc/goal_logs.md`、`doc/totest/` | AI |
| 变更日志、失效文档 | `doc/change_logs/<日期>/`、`doc/expired/` | AI |

**3. 命令**：AI 通过 `vibedoc` 命令改状态、写日志、提问，格式统一（见下文）。

**项目插件**：只适合某个项目的功能（例如它自己的翻译表、部署流程）用插件接入，不改 VibeDoc 本身。插件可以加命令、看板标签页、接口和 AI 规则，写法见下文「插件」。

**4. 看板**：

- **规则看板**：规则按 新提出、待你确认、进行中、已修改、已实现 分列，另有搁置区；卡片可编辑，待你确认的可「确认计划，开始做」或「退回」。
- **功能文档**：整篇渲染阅读，每条功能旁显示状态（新提出、待你确认、开发中、已持久化、已上线、已修改、搁置）；「编辑文档」或双击正文整篇编辑，⌘／Ctrl+S 保存，按标题保留每条功能的编号与状态；编辑时每条功能按状态着底色、左侧标出状态（已持久化、新提出等），并随输入实时预判保存后的状态：新写的 `###` 是新提出，改动已确认、开发中、已持久化或已上线的条目会变成已修改。「提新功能」快速提一条。
- **问题与改进**：按模块列出缺陷（哪里坏了）和改进（能用但可以更好、不算新功能），可按类型和状态（待处理、已解决、已转功能、搁置）筛选；「记问题」新增，点状态可确认计划、搁置、编辑或复制处理指令。AI 干活时发现但不在当前任务里修的问题会用 `vibedoc issues add` 记在这里；会改变用户可见行为的改进确认要做后转成功能条目，标为「已转功能」。
- **项目管理**：总览按「定义范围 → 规划功能 → 跟踪开发 → 验收与交付」汇总进度并提供入口；路线图（里程碑、目标日期、负责人、依赖和发布检查）；待决问题（直接作答）、待办看板（新增、移动、填写验收证据后完成）、待验收、目标记录、变更日志（按日期、可搜索、点开看全文）、需求原话（新建与编辑）、UI 草图（上传图片或 PDF、缩略图浏览）、交付说明、文档入口；AI 规则区块过期时顶部提醒。
- **代码地图**（需配置 `codemap`）：前端、API、后端、数据库、结构体五个标签，各按自己的方式分组；接口直接显示请求与响应字段；每行可「提要求」写规则，或在关系图中查看。「数据库」标签里可以「新建表」「改表」，表单旁实时显示 SQL 草稿。
- **关系图**（需配置 `codemap`）：页面 → 接口（递归展开数据体）→ 处理函数调用链 → 读写的表；也可从任一接口、函数、结构体或表出发。
- **文档浏览**（需配置 `index`，新项目默认开启）：按模块列出每个源文件的职责（role）、注意事项（note）、依赖、接口、读写的表和定义；点开文件看带行号的源码与函数列表，函数注释、索引行和行为文档小节过期时直接标出。「需求与文档」把每条功能和规则、实现它的函数、描述它的行为文档小节串在一起；「过期」汇总全部待更新的内容。

**新增入口**：能新增的东西都有「＋」按钮——右上角「⋯」里的「增加项目」（已有 VibeDoc 的文件夹，或选择预设后就地初始化）；规则看板、功能文档侧栏、新建规则／提新功能表单里的「＋ 新模块」（有 `modulesFile` 时写进 `modules.yaml` 并排在最前，可同时填代码路径；否则写进配置的 `modules`）；项目管理里的新增问题、待办、待验收、目标、变更日志、需求、草图、交付说明；「项目设置」里列出模块与插件，可新增模块、登记插件、增加或移除项目（移除只是不再显示，文件不动）。

**看哪个分支**：`git.boardPush` 为 `false` 时（新项目默认），看板直接读写登记的文件夹，提交和推送由你自己做。没写这一项或设为 `true` 时，看板默认显示集成分支（`git.promotion` 的第一个，一般是 `dev`）的最新内容，而不是登记的那个文件夹——大家在各自工作树里改完推到 `dev`，登记的主检出往往早已落后。VibeDoc 为每个项目在 `~/.cache/vibedoc/boards/` 建一个专用工作树，停在 `origin/<分支>`，每分钟拉取一次（打开项目时也会立即拉取）；看板上的修改在那里提交并在后台推送到这个分支，顶栏显示「待推送」「推送中…」或「推送失败」（悬停看原因；与别人的提交冲突时修改留在那个工作树里）。顶栏的分支下拉框可以改看其他分支，选择只记在本机 `~/.config/vibedoc/settings.json` 的 `boardBranches`。哪边新就看哪边：登记的文件夹就在这个分支上、且不落后远端时（直接在文件夹里开发、还没推送），看板照旧直接读写文件夹，修改不自动提交；之后拉取发现它落后了，项目会自动改用专用工作树并刷新已打开的页面。仓库没有远端、或配置里的集成分支在远端不存在时也用文件夹；特意选了本机才有的其他分支时只读。拉取、切换不运行仓库的 git 钩子，提交和推送照常运行（推送检查照样生效）。`vibedoc serve --only` 仍然只看当前文件夹。

文件或代码变化时页面实时刷新。

## 项目知识

在看板「项目知识」检索概念、分析影响或记录决策。未启用 Codemap 时也能使用。AI 可直接执行以下命令。

```sh
vibedoc knowledge search contain --json
vibedoc knowledge impact contain --workspace --json
vibedoc knowledge decide "包含关系的表达" --concepts "contain" --why "避免方向歧义" --choice "标明反向关系" --alternatives "只存单向关系" --consequences "需检查两种查询方向"
```

默认按需检索文件名、文档小节和源码。在文档目录新增 `knowledge.json` 可声明下面这样的关系。示例中的词和路径请按项目实际定义替换。

```json
[
  {
    "name": "contain",
    "aliases": ["包含"],
    "relations": { "belong": "反向关系", "hasPart": "属性" },
    "refs": ["src/verb.rs", "tests/contain.rs"]
  }
]
```

查「包含」会带上 contain、belong 和 hasPart。检索展开一层，影响分析展开两层。明确引用优先，文本候选需要核对。跨仓时先在使用方的工作区配置声明 `dependsOn`，例如网站依赖引擎时，在网站项目下填 `"dependsOn": ["engine"]`，从已登记的引擎目录发起查询。命令行读取登记目录，看板读取各项目当前展示的检出。决策存入文档目录的 `decisions/`，与代码一起版本管理。

详见[检索范围](doc/behavior/knowledge.md)和[本项目概念示例](doc/knowledge.json)。扩展检索可向 `searchKnowledge` 传入 `Retriever` 为片段打分，默认不运行向量模型。

## TypeScript 和 Rust 函数调用链

纯 TypeScript 仓库可在 `vibedoc.config.json` 中使用以下配置。已配置 `frontendRoots` 的 TS/TSX 前端会自动加入同一张函数图。多模块项目在模块清单的 `backend` 下列出服务和库路径，前端仍使用 `frontend`。

```json
{
  "name": "示例",
  "modules": { "core": "核心" },
  "codemap": { "typescriptRoots": ["src"] },
  "index": {}
}
```

```sh
vibedoc codemap generate
vibedoc codemap fn 'src/client.ts::Client.load' --depth 4
vibedoc index generate
vibedoc index show src/client.ts
```

在「关系图」按名称查找函数，点击上游反查，点击节点查看定义和调用行列。两种语言共用 `codemap fn` 和 `--depth`。TypeScript 根据编译器签名解析别名、重导出、方法、重载和 JSX 组件。静态目标无法确定时标为外部或未解析。详见[分析边界和编号规则](doc/behavior/typescript.md)。

## AI 索引与过期检测

给 AI 的项目缩略图，加上"改了一处，描述它的地方自动标成过期"。配置里有 `index` 就启用，新项目默认带上。

- **任何语言**：没有配置 `codemap` 时按文件检测。源文件变了，而它的索引行或引用它的文档小节没变，就标为过期。默认收录常见语言的全部源码文件，可用 `index.sources` 限定范围，例如 `"sources": ["src/**", "scripts/*.py"]`。
- **TypeScript 和 Rust**：配置 `codemap` 后精确到函数，并自动填写依赖、接口和读写的表。

- **定向查询**。已知文件用 `vibedoc index show <路径>`。否则先定位总览里的模块行，再搜模块索引的目标路径、符号、依赖和引用。按需扩大范围，过期时核对源码。条目流程详见生成的文档目录 `AGENTS.md`。
- **索引**：`vibedoc index generate` 在 `doc/index/` 写出 `INDEX.txt`（全项目总览，每个模块一行：文件数、过期数、模块职责）和每个模块一份 `<模块>.txt`，每个源文件一行：

  ```
  backend/api/src/items.rs [api] role: 条目列表接口 | uses: db.rs | api: GET /items | reads: shop.items | defines: list_items | note: 只读
  ```

  字段名都是常见英文单词，读起来一个词一个 token。`uses`、`api`、`reads`、`writes`、`defines` 每次按代码重新生成，不会和代码不符；只有 `role`（职责）和 `note`（约束与坑）由 AI 写，重新生成时保留。
- **过期账本** `doc/index/ledger.json`（随代码提交）：每段描述连同它所描述对象的内容哈希一起记录——Rust 的 `///` 或 TypeScript 的 JSDoc 对应函数体，索引行的 role/note 对应源文件，行为与契约文档的小节对应它在标题下 `<!-- refs: 条目编号 文件::函数名 源码路径 table:schema.表 -->` 里列出的每个对象。对象变了而描述没变，就是过期；两者一起改了算已更新。引用的对象不存在会报「失效引用」。
  - 引用项可以是功能/规则/表变更条目编号、函数（`文件::函数名`，重名时写完整编号）、源码文件、目录（目录下任一文件增删改都算变化）和表（`table:schema.表`）。
  - 小节是 `#`、`##`、`###` 标题下到下一个标题之前的正文；一级标题下的开头正文也是一个小节，键名为 `文档路径#一级标题`。
  - 只有常量或 `static` 的 Rust 文件也有索引行；`changelogs`、`deploylogs`、`expired` 和索引目录即使位于行为或契约目录之下也不扫描。
- **完成门禁**（`index.gate`，默认开启）：`vibedoc features set done <id> --impl 文件::函数,...` 和 `vibedoc rules mark <id> --impl ...` 先检查：实现函数的注释是否过期或缺失、所在文件的索引行是否缺 role 或过期、是否有行为文档小节引用这个条目、引用它的小节是否过期。有问题就拒绝并列出清单；通过后改状态并刷新索引与总览。确实不需要更新时加 `--skip "原因"`，原因和当时的问题清单记进账本。

于是 AI 的工作链是：需求条目 → 写代码 → 更新函数注释、索引行和行为文档 → 标记完成（门禁检查）→ 总览自动更新。

## 安装

从 npm 安装（需要 Node.js 23.6 或更新版本），命令名是 `vibedoc`：

```bash
npm install -g vibe-document
```

npm 包名是 `vibe-document`；npm 上另一个名为 `vibedoc` 的包与本项目无关，所以不要用 `npx vibedoc`，临时运行请写 `npx vibe-document`。Windows、macOS 和 Linux 的安装方法相同。

或者从源码安装（改了源码立即生效）：

```bash
git clone https://github.com/HCO168/VibeDoc.git ~/Documents/GitHub/VibeDoc
npm ci --prefix ~/Documents/GitHub/VibeDoc
ln -s ~/Documents/GitHub/VibeDoc/bin/vibedoc ~/.local/bin/vibedoc   # 任意在 PATH 中的目录
```

Windows 上从源码安装时，在仓库里运行 `npm ci` 和 `npm link`。

源码检出直接运行 TypeScript；npm 包里是 `npm pack`/`npm publish` 时由 `build.ts` 编译出的 `dist/`（Node 不在 `node_modules` 里剥离类型）。

## 在一个仓库里使用

```bash
cd 你的仓库
vibedoc init --name 我的项目 --modules auth,profile,settings --features
                                # 配置、整套文档目录、CLAUDE.md、AGENTS.md 规则区块，并登记到项目列表；
                                # --modules 预选标准模块，--features 顺带生成它们的功能文档草稿；
                                # --language English 生成英文规则和文档
vibedoc serve                   # 打开 http://127.0.0.1:4870，显示所有登记过的项目
```

`init` 按仓库现有的分支写发布链：有 `dev` 就用 `dev` 加主分支，否则只用主分支。新项目里 AI 完成任务后不会自动合并或推送，要改成自动合并，把 `git.autoMerge` 设为 `true` 再运行 `vibedoc agents sync`。

已有文档的仓库：`init` 只补缺失的文件，不覆盖已有内容；已有的 `AGENTS.md` 会在第一个标题后插入规则区块，请删掉区块外与之重复的通用规则，只留本项目特有的部分。

管理项目列表：`vibedoc add [路径]`、`vibedoc remove <路径或编号>`、`vibedoc projects`。列表存在 `~/.config/vibedoc/projects.json`，看板会自动跟着变化。`vibedoc serve --only` 只服务当前仓库（例如在 worktree 里临时预览）。

### 多仓工作区

在任意目录运行 `vibedoc workspace list` 查看项目编号。工作区沿用 `vibedoc projects` 的列表。要补充项目别名、跨仓依赖或检查建议，可在 `projects.json` 同目录创建 `workspace.json`（默认 `~/.config/vibedoc/workspace.json`，支持 `XDG_CONFIG_HOME`）。

```json
{
  "projects": {
    "engine": { "root": "/work/engine", "aliases": ["词条引擎"], "checks": ["npm test"] },
    "site": { "root": "/work/site", "dependsOn": ["engine"], "checks": ["核对词条查询接口"] }
  }
}
```

把示例路径换成本机仓库的绝对路径。已登记项目可省略 `root`。这里的 `site` 使用 `engine`，所以修改引擎时会提示检查网站。`checks` 只供参考，命令行不会执行其中的内容。

```bash
vibedoc workspace plan "更新词条引擎" --json
vibedoc workspace plan lib/entry.ts --project engine
vibedoc workspace status engine
```

`plan` 按各项目根目录理解相对路径，绝对路径归到最深的已登记项目。出现多个候选时，用 `--project` 和 `--module` 缩小范围。唯一匹配后可看到本地文档路径、相关索引摘要和可能受影响的项目。`status` 用本机已有的 Git 引用比较工作树，显示独有提交和未提交改动。查询不联网更新引用，若提示落后，请先核实索引版本。

只有明确运行 `vibedoc workspace start engine entry-fix` 才会创建任务分支和独立工作树，位置由 `git.worktrees` 决定，新项目为 `~/.vibedoc/worktrees/entry-fix/engine`。存在 `origin` 时先获取集成分支，获取失败就停止。原工作树及未提交改动保留。以上四条子命令均支持 `--json`。详见[工作区行为](doc/behavior/workspace.md)。

### macOS App

```bash
~/Documents/GitHub/VibeDoc/mac/install.sh [某个仓库]
```

用 Swift 编译出原生的 `~/Applications/VibeDoc.app`（需要 Xcode 或 Command Line Tools），不依赖 Chrome 或其他浏览器；给了仓库就顺便登记它。之后从 Dock、启动台、Spotlight、Raycast 或 Alfred 打开：

- 打开时如果没有看板服务就自己启动，已有 `vibedoc serve`（全部项目）在跑就直接连上；退出 App 时只停掉它自己启动的服务。
- 原生窗口和菜单：「文件 → 新建窗口」（⌘N，打开当前项目）、「增加项目…」（⌘O，选文件夹，没有 VibeDoc 的就地初始化）、「显示 → 重新载入」（⌘R，服务停了会重新启动）、放大／缩小（⌘+／⌘−／⌘0）、全屏，编辑菜单支持拷贝粘贴和撤销；窗口位置会记住。
- 页面里的确认框、文件上传用 macOS 原生对话框；指向其他网站的链接用默认浏览器打开。「帮助」菜单可在浏览器中打开看板、查看服务日志 `~/Library/Logs/vibedoc.log`。
- App 只记录 VibeDoc 目录和 node 路径：`git pull` 更新 VibeDoc 后，退出并重新打开 App 即可；修改了 `mac/VibeDoc.swift`、移动了目录或更换了 node 时重新运行安装脚本。
- 首次打开时 macOS 会询问是否允许 VibeDoc 访问项目所在文件夹（如「文稿」），点「允许」；服务继承 App 的权限。App 是 ad-hoc 签名，重装后会再问一次。

不用 App 时，`vibedoc serve` 后在任意浏览器打开 http://127.0.0.1:4870 也一样。

### 语言

项目里的命令输出、规则和文档跟随该项目的 `language`。看板在登记的项目里有中文项目时用中文，都不是中文时用英文，还没有项目时跟随系统语言；也可以在右上角「⋯」里切换，选择记在浏览器里。项目外的命令按同样的规则决定，可用环境变量 `VIBEDOC_LANG=zh` 或 `en` 指定。macOS App 的菜单目前只有中文。

## 配置 `vibedoc.config.json`

```json
{
  "name": "我的项目",
  "port": 4870,
  "language": "简体中文",
  "git": { "promotion": ["dev", "main"], "branchPrefix": "task/", "autoMerge": false, "boardPush": false },
  "docs": { "root": "doc" },
  "modules": { "app": "应用", "billing": "计费" },
  "modulesFile": "doc/modules/modules.yaml",
  "codemap": {
    "outDir": "doc/modules",
    "crates": [{ "dir": "backend/api", "lib": "api", "mainName": "crate" }],
    "migrationsDir": "backend/migrations",
    "publicMigrationDirs": ["legacy-public"],
    "frontendRoots": ["frontend/src"]
  },
  "index": { "dir": "doc/index", "gate": true },
  "watch": [],
  "plugins": ["tools/vibedoc-plugins/translations/plugin.ts"]
}
```

| 字段 | 说明 |
| --- | --- |
| `name` | 项目名，显示在看板的项目切换和标题上 |
| `port` | `vibedoc serve --only` 时的端口，默认 4870；`PORT` 环境变量优先 |
| `language` | AI 回复与写文档用的语言，写进规则区块；也决定这个项目的命令输出、规则和文档模板用中文还是英文（中文以外都用英文），默认简体中文 |
| `git.promotion` | 发布链：第一个是集成分支，最后一个是发布分支，默认 `["dev", "main"]` |
| `git.branchPrefix` | AI 任务分支前缀，`init` 写 `task/`，没写时为 `codex/` |
| `git.autoMerge` | AI 完成任务后是否自动合并到集成分支并推送，`init` 写 `false`，没写时为 `true` |
| `git.boardPush` | 看板的修改是否提交并推送到集成分支，`init` 写 `false`（直接写当前文件夹），没写时为 `true` |
| `git.worktrees` | `vibedoc workspace start` 建工作树的位置，`init` 写 `~/.vibedoc/worktrees`，没写时为 `~/.codex/worktrees` |
| `docs.root` | AI 维护区根目录，默认 `doc`；其余位置默认在它下面，也可单独指定：`human`、`requests`、`sketches`、`questions`、`deliverables`、`behavior`、`contracts`（数组）、`todo`、`roadmap`、`goals`、`totest`、`changelogs`、`deploylogs`（部署与验收记录，默认 `doc/deploy_logs`）、`expired` |
| `rulesDir`、`featuresDir`、`tablesDir`、`issuesDir` | 规则、功能文档、表变更、问题与改进目录，默认 `doc/human/rules`、`doc/features`、`doc/table-changes`、`doc/issues` |
| `modules` | 模块 `id → 标题`；只用文档功能时这样列出即可 |
| `modulesFile` | 可选，`modules.yaml`：除标题外还声明每个模块拥有哪些代码文件（代码地图用来归属文件，格式见下） |
| `codemap` | 可选，启用代码地图与关系图 |
| `codemap.crates` | Rust crate 目录与库名；`mainName: "build-app"` 时 `src/main.rs` 以它调用的 `build_<x>_app` 命名为 `<x>_backend` 服务，否则以目录名命名 |
| `codemap.migrationsDir` | SQL 迁移目录：子目录名即该目录下文件的默认 schema；直接放在目录里或位于 `publicMigrationDirs` 的文件使用 `public` 并最先重放 |
| `codemap.typescriptRoots` | TypeScript 服务、库和工具源码目录 |
| `codemap.tsconfig` | 可选，编译配置路径，默认读取仓库根目录的 tsconfig.json |
| `codemap.frontendRoots` | 前端 TypeScript／React 源码目录 |
| `index` | 可选，启用 AI 索引与过期检测；`sources` 是没有 `codemap` 时收录的文件通配，默认全部源码；`dir` 默认 `doc/index`，`gate: false` 关闭完成门禁 |
| `watch` | 额外需要触发代码地图刷新的目录 |
| `plugins` | 项目插件的模块路径（相对仓库根目录），见「插件」 |

代码地图目前识别：Rust（axum 路由、serde 结构体、SQL 字面量）、按目录分 schema 的 PostgreSQL 迁移、TypeScript 函数与静态调用链、React 前端（`<Route>` 页面与 `fetch` 封装）。其他技术栈可以用除代码地图和关系图外的全部功能，过期检测按文件进行。

### `modules.yaml`

```yaml
# 一个文件按清单顺序归入第一个匹配的模块；`*` 匹配单段，`**` 匹配任意层目录。
shared_files:                 # 不整体归属某模块的共享文件：函数按调用方推断，推断不出时回落到这里
  backend/api/src/lib.rs: platform
modules:
  billing:
    title: 计费
    metadata:
      manifest: backend/billing/module.json
      cargo: backend/billing/Cargo.toml
    backend: [backend/api/src/billing*]
    frontend: [frontend/src/pages/billing/**]
    schemas: [billing]        # 表与 SQL 函数按 schema 归属
    functions: []             # 把共享文件中的个别函数指定给本模块：`文件名::函数名`
    docs: []                  # 叙述性文档，生成的代码地图会链接过去
```

可选的 `metadata` 路径相对项目根目录。项目设置读取 `cargo` 的显式 `[package].version` 作为源码版本。JSON 清单的 `module_id` 须匹配模块，可提供 `platform_api`、`provides`（能力到版本的映射）、`conflicts`（含 `module_id`、`capability`、`api_version` 的冲突条目列表）及 `requires`（依赖条目列表）。每项依赖包含 `module_id` 和布尔值 `required`，可补充 `capability`、`api_version`、`scope`。构建清单可用 `module_version` 提供构建版本。刷新看板即可读取来源文件的更新。

`examples/` 里有一份真实项目的配置可参考。

## 项目预设与标准模块

看板右上角「⋯ → 增加项目 → 首次使用 VibeDoc」可以先选一套预设，再展开调整勾选项。预设只准备项目配置和文档，不会安装框架、生成可运行的网站或游戏，也不会覆盖现有的功能文档。

| 项目类型 | 预设 |
| --- | --- |
| 网站 | 展示与营销网站（`website`）、会员与 SaaS 应用（`web-app`）、电商与订单网站（`store`）、内容与社区网站（`community-site`） |
| 游戏 | 游戏原型与 Game Jam（`game-jam`）、单机冒险与角色扮演（`single-player`）、多人合作与竞技（`multiplayer-game`）、经营、建造与模拟（`simulation-game`） |

```bash
vibedoc preset list
vibedoc preset show simulation-game
vibedoc init --preset simulation-game --features
vibedoc init --preset website --modules core,content,accessibility --features
vibedoc module add --preset web-app --features   # 给已有项目补模块
```

- `init --modules` 可单独使用；与 `--preset` 同用时，显式模块列表替代预设的推荐列表。
- 看板「＋ 新模块」支持从预设挑选模块，也可以逐个选标准模块。CLI 用 `vibedoc module catalog` 查看标准模块，用 `vibedoc module add --standard a,b` 补选。
- `--features` 或表单勾选项会为尚无功能文档的模块生成「新提出」草稿。现有编号、状态和文档会保留。
- 标准模块定义在 `templates/modules/catalog.json`；成套组合定义在 `templates/modules/presets.json`。

工程启动后打开「项目管理 → 总览」，用需求与草图确定范围，完善功能文档，再用待办看板跟踪工作。待办看板分为待开发、进行中、待验收和已完成；标记完成时填写验证结果或记录路径。看板和 CLI 共用 `doc/todo.md`，已有项目首次完成一项时会自动补上 `Done` 节。

在「项目管理 → 路线图」创建原型、预览版、首发等阶段成果。可指定负责人、目标日期和依赖，卡片会提示逾期和未完成依赖。发布里程碑可用「加入发布检查模板」生成回归、构建、恢复和交付检查；都验收后再记录完成。路线图按里程碑保存在仓库里的 Markdown 文件，旧项目在创建第一个里程碑时自动建目录。

## 插件

插件是仓库里的一个 ES 模块（TypeScript 可直接写），默认导出一个对象，所有字段都可选（`name` 除外）：

| 字段 | 作用 |
| --- | --- |
| `name` | 插件名，小写字母、数字、连字符 |
| `title`、`client` | 看板标签页的名称和浏览器脚本（相对插件文件）；脚本里调用 `VibeDoc.registerView(name, render)` |
| `commands` | `{ 命令: { describe, run(args, ctx) } }`，用 `vibedoc <命令>` 运行，`vibedoc plugins` 列出 |
| `get`、`post` | `{ 路由: (query 或 data, ctx) => 数据 }`，对应 `/api/p/<项目>/plugins/<name>/<路由>`；POST 需要看板令牌 |
| `watch` | 这些路径变化时通知打开的看板刷新插件页 |
| `rules` | 一段 Markdown 规则，`vibedoc agents sync` 把它写进 `AGENTS.md` 规则区块的「Project Plugins」 |

`ctx` 提供 `root`（仓库路径）、`cfg`（配置）、`docs`（文档系统：问题、待办、变更日志等）和 `notify()`（通知看板刷新）。浏览器脚本的 `render(vd)` 返回页面节点，`vd` 提供 `h`（建元素）、`mdBlocks`、`data(路由)`（读取一次并在到达后重绘、插件数据变化时自动刷新）、`post(路由, 数据)`、`toast`、`state`（跨重绘保留的状态）。完整例子见 [`examples/plugins/hello/`](examples/plugins/hello/)。插件是项目自己的代码，和项目里的其他脚本一样按完全信任运行。

新建插件：`vibedoc plugins new <名称> --title <标签名> [--view]`（或看板「项目设置 → ＋ 新建插件」）在 `tools/vibedoc-plugins/<名称>/` 生成可运行的骨架并登记。

### 让 AI 写插件

[`skills/vibedoc-plugin/`](skills/vibedoc-plugin/) 是一个教 AI 写 VibeDoc 插件的 skill（`SKILL.md` 讲步骤、接口、约定与检查方法，`references/examples.md` 有三个完整例子）。安装：

```bash
vibedoc skill install            # Claude Code：~/.claude/skills/vibedoc-plugin
vibedoc skill install --codex    # Codex：~/.codex/skills/vibedoc-plugin
vibedoc skill install --project  # 只给当前仓库：.claude/skills/vibedoc-plugin，可提交给团队共用
```

然后对 AI 说「用 vibedoc-plugin skill 给这个项目做一个 VibeDoc 插件：<需求>」。其他 AI 工具可以直接读 `skills/vibedoc-plugin/SKILL.md`。看板「项目设置」里也有这段说明和可复制的开头。

## 测试

```bash
node --test test/vibedoc.test.ts
```

在临时目录里建两个项目（一个带代码地图和插件），跑遍所有命令和看板接口：初始化与规则区块同步、规则／功能文档／表变更、变更日志／待决问题／待办／待验收、代码地图、插件、多项目服务和越权访问拦截。

## 命令（AI 使用）

```bash
vibedoc rules list [--all] | show <id> | confirm <id> | start <id> | mark <id> [--impl a,b] [--skip 原因] | refresh
vibedoc features list [--all] [模块] | show <id> | set <状态> <id...> [--impl a,b] [--skip 原因] | summary [模块] | refresh
vibedoc features add <模块> --title <标题> [--section <分组>] [--body <正文>] | id <模块>
vibedoc tables list [--all] [schema] | show <id> | sql <id> | set <状态> <id...> | refresh
vibedoc issues list [--all] [--type bug|improvement] [模块] | show <id> | summary [模块] | refresh | id <模块>
vibedoc issues add <模块> --type bug|improvement --title <标题> [--body <正文>]
vibedoc issues set <状态> <id...> [--impl a,b] [--skip 原因] [--to <功能编号>]   # moved（已转功能）需要 --to
vibedoc changelog new --role <职责头衔> --slug <英文短名> [--generic] | list [N]
vibedoc question list | add "<问题>" [--body "<说明>"] | resolve <编号>
vibedoc todo list [--numbered] | add <backlog|doing|testing> "<内容>"
vibedoc todo move <来源> <分组内编号> <目标> [--evidence "<验收结果或记录路径>"]
vibedoc roadmap list | show <编号> | set <编号> <planned|doing|done>
vibedoc totest list
vibedoc agents sync | check
vibedoc plugins [add <路径> | new <名称> [--title 标签] [--view]]
vibedoc module add <编号> <名称> [--backend a,b] [--frontend a,b] [--schemas a,b]
vibedoc module add --standard a,b [--features] | module catalog
vibedoc preset list | show <编号>
vibedoc module add --preset <编号> [--features]
vibedoc skill install [--codex | --project] | skill path
vibedoc codemap generate | fn <名称> | route <路径片段>
vibedoc index generate | stale [模块] [--bare] [--blank] | ack <目标>... | show <路径> | check <id> [--impl a,b]
```

- 规则：AI 只能改状态行，工具会拒绝任何改动用户原文的写入。`show` 对「已修改」的规则会从 Git 历史找出 AI 上次处理时的原文。
- 功能文档：状态 `new` `confirm` `doing` `done`（已持久化）`released`（已上线）`parked`；`set` 同时记录当前内容为已处理，所以只有用户的修改会显示为「已修改」。
- 表变更：状态 `new` `confirm` `doing` `done`（迁移已合入）`parked`；`show` 输出条目、SQL 草稿和迁移目录，`sql` 只输出草稿。
- 变更日志：`new` 生成当天目录下带时间、职责头衔和短名的文件骨架（变更内容、影响范围、文档、验证），打印路径供 AI 填写；头部同时记录当前 Git 分支（`| branch: <分支>`），`list` 和看板会显示它。职责头衔是「负责对象 + 职责」的小写连字符形式（如 `docs-feature-developer`、`tab-button-fixer`）；agent 或模型名（`claude`、`codex`）以及只由层级和通用岗位组成的写法（`frontend`、`fullstack-developer`、`developer`、`docs`）会被拒绝，看板新建日志也一样。只有用户明确说这次是通用 developer 时才加 `--generic`。
- 条目编号（规则 `app-3`、功能 `app-f3`、表变更 `billing-t3`）由 VibeDoc 分配，AI 和人都不自己写：`refresh`、看板新增、`features add` 和 `features id` 都从账本 `<git 公共目录>/vibedoc/ids.json` 取号（同一仓库的所有工作树共用，带文件锁）。新号大于当前文件、本机所有分支（含 `origin/*`）、其他工作树未提交的副本和账本已发出的所有编号，所以多个代理在不同工作树里同时加条目也不会重号。另一台电脑上的克隆只在 fetch 之后才被看到；`list` 发现重号（例如合并了旧版本各自编号的分支）会提醒，不会自动改号。
- 待决问题：`add` 追加编号问题；用户在看板或文件里作答后，`list` 显示答复；AI 把结论写进行为文档后 `resolve` 删除该条。
- 待办：先用 `todo list --numbered` 获取分组键和编号。用 `todo move testing 1 done --evidence "测试环境回归通过"` 完成待验收列表的第一项。已完成的待办也可以移回开发或验收。
- `agents check` 在规则区块缺失或过期时以非零状态退出，可放进检查脚本。
- 代码地图：`generate` 把每个模块 × 前端／API／后端／数据库／结构体写成 Markdown，并输出 `codemap.json`；`fn`、`route` 查询调用方、路由和表。
- AI 索引：`generate` 把当前不过期的内容记进账本并重写索引与总览；`stale` 列出过期的函数注释、索引行、文档小节和失效引用（`--bare` 加上改动过而没有注释的函数，`--blank` 加上还没写 role 的文件）；`ack` 确认代码改了但描述仍准确（目标是 `文件::函数名`、源码路径或 `文档路径#标题`）；`check` 不改状态地预演完成门禁。

## 文件

| 文件 | 作用 |
| --- | --- |
| `vibedoc.ts`、`bin/vibedoc.js`、`bin/vibedoc` | 命令入口（源码检出运行 `vibedoc.ts`，npm 包运行 `dist/vibedoc.js`） |
| `build.ts` | 发布前把源码编译成 JavaScript 写入 `dist/`（`prepack` 自动运行） |
| `config.ts` | 查找仓库根目录、读取 `vibedoc.config.json`（含文档布局、发布链、语言） |
| `workspace.ts` | 任务与模块定位、本机依赖和文档摘要 |
| `workspaceGit.ts` | 工作树状态、集成分支比较和新建任务工作树 |
| `registry.ts` | 本机项目列表 `~/.config/vibedoc/projects.json` |
| `agents.ts` | 渲染规则模板，写入或检查 `AGENTS.md` 中的规则区块 |
| `server.ts`、`project.ts` | 本地 HTTP 服务：页面、`/api/projects`、`/api/health`、`/api/shutdown`，以及每个项目在 `/api/p/<编号>/` 下的数据、文档与实时事件 |
| `web/index.html` | 全部页面 |
| `web.ts` | 跨域与本机请求检查 |
| `i18n.ts`、`locales/en.json`、`templates/en/` | 中英文选择、英文文字和英文模板；界面文字以中文原文为键 |
| `files.ts` | 路径与换行统一、整体替换式写文件 |
| `index/sources.ts` | 没有代码地图时收录哪些源码文件 |
| `board.ts` | 看板显示的分支：专用工作树、定时拉取、提交并推送看板上的修改 |
| `rules/store.ts` | 规则、功能文档与表变更的解析、编号、状态行与哈希、整篇保存、原文不变性校验 |
| `rules/ids.ts` | 条目编号分配：同一仓库所有工作树共用的账本与文件锁 |
| `rules/cli.ts`、`features/cli.ts`、`tables/cli.ts`、`issues/cli.ts` | 状态命令 |
| `tables/spec.ts` | 表变更条目的格式：字段表与约束的解析和写回、SQL 草稿、是否已在迁移中 |
| `docs/roadmap.ts` | 里程碑 Markdown、依赖检查和版本冲突保护 |
| `docs/store.ts`、`docs/cli.ts` | 变更日志、待决问题、待办、待验收、需求与草图的读写和命令 |
| `plugins.ts` | 加载项目插件、插件规则 |
| `configedit.ts` | 新增模块（`modules.yaml` 或配置）、登记插件 |
| `catalog.ts`、`templates/modules/` | 项目预设、标准模块与功能文档草稿 |
| `skill.ts`、`skills/vibedoc-plugin/` | 写插件的 AI skill、`skill install`、插件骨架 `plugins new` |
| `test/vibedoc.test.ts` | 端到端测试 |
| `index/` | AI 索引、过期账本与完成门禁（`fresh.ts` 扫描与判定、`gate.ts` 门禁、`cli.ts` 命令） |
| `codemap/` | 代码地图：Rust 词法扫描、迁移重放与 SQL 引用、前端 API 调用识别、serde 字段换算、YAML 子集解析、Markdown／JSON 输出 |
| `mac/VibeDoc.swift`、`mac/install.sh`、`mac/icon.svg` | 原生 macOS App（WebKit 窗口、菜单、服务启停）及其构建脚本 |
| `templates/agents/` | AGENTS.md 规则区块模板（根目录规则、文档区规则） |
| `templates/scaffold/` | `init` 生成的文档目录说明、待办、待决问题、CLAUDE.md 等 |

## 许可证

版权所有 (C) 2026 HCO168。VibeDoc 以 [GNU Affero 通用公共许可证第 3 版或更新版本（AGPL-3.0-or-later）](LICENSE) 开源，并附加 [生成内容与插件例外](LICENSE-EXCEPTION.md)：

- **可以**：用 VibeDoc 开发任何软件，包括闭源软件；VibeDoc 写进你项目的规则区块、文档骨架、skill 文件、代码地图等生成内容，以及你为它写的插件、skill 和配置，都可以按你自己的条款使用和分发。
- **必须开源**：修改 VibeDoc 本身、把它的源代码并入其他作品，或者用修改版 VibeDoc 通过网络向他人提供服务，都必须以 AGPL-3.0 公开完整源代码，并保留版权声明。
- 使用、复制或改编本项目时请注明来自 HCO168 的 VibeDoc（https://github.com/HCO168/VibeDoc）。

例外条款以英文为准，中文译文仅供参考。
