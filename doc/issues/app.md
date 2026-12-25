# app

> 问题与改进：「## 缺陷」记哪里坏了，「## 改进」记能做得更好但不算新功能的地方。格式与状态见 `doc/issues/README.md`。

## 缺陷

### 被允许的网页来源等于本机代码执行
<!-- issue:app-i1 status=done h=2a880293d2 date=2026-12-24 impl=web.ts%3A%3AlocalOnly -->
> <!--issue-badge--> 🟢 **已解决** · `app-i1` · 2026-12-24

严重程度：高。被允许的网页来源等于本机代码执行：`web.ts:11,71-72` 默认允许 `vibedoc.hconet.com` 与开发站 `vibedoc.hcon.dev`；`server.ts:92` 给来源发写令牌；`server.ts:112-126` 可登记任意目录；`configedit.ts:52-62` 加 `plugins.ts:41` 把目录里的文件登记为插件并 `import()`。开了 `vibedoc web on` 后托管页任何一处 XSS 或开发站被接管即可在本机执行代码。建议：登记项目与插件只允许本机页面，默认来源去掉开发站。工作量小到中。

来源：2026-12-10 跨项目只读审查，行号以当时的 `dev` 为准，运行时后果未实测。

### 无 Origin 的 GET 一律当本机
<!-- issue:app-i2 status=done h=f982bee622 date=2026-12-24 impl=web.ts%3A%3Agate -->
> <!--issue-badge--> 🟢 **已解决** · `app-i2` · 2026-12-24

严重程度：中。无 `Origin` 的 GET 一律当本机。建议结合 `Host`／`Sec-Fetch-Site` 收紧。

来源：2026-12-10 跨项目只读审查，行号以当时的 `dev` 为准，运行时后果未实测。

### 看板接口能在任意目录写 CLAUDE.md
<!-- issue:app-i3 status=done h=0f17f79e49 date=2026-12-24 impl=registry.ts%3A%3Aunsuitable -->
> <!--issue-badge--> 🟢 **已解决** · `app-i3` · 2026-12-24

严重程度：中。看板接口能在任意目录写 `CLAUDE.md`。建议限制到已登记项目根目录内。

来源：2026-12-10 跨项目只读审查，行号以当时的 `dev` 为准，运行时后果未实测。

### 写文件非原子
<!-- issue:app-i4 status=done h=484197e04b date=2026-12-24 impl=files.ts%3A%3AwriteText -->
> <!--issue-badge--> 🟢 **已解决** · `app-i4` · 2026-12-24

严重程度：中。写文件非原子。建议先写临时文件再 rename。

来源：2026-12-10 跨项目只读审查，行号以当时的 `dev` 为准，运行时后果未实测。

### 测试套件有 2 项在 dev 上失败
<!-- issue:app-i6 status=done h=3c936e5351 date=2026-12-21 impl=rules%2Fstore.ts%3A%3Arefresh%2Crules%2Fids.ts%3A%3AwithDocumentLock -->
> <!--issue-badge--> 🟢 **已解决** · `app-i6` · 2026-12-21

dev（d93b787）上运行 node --test test/vibedoc.test.ts：「AI index: generation, freshness ledger and the completion gate」报「没有编号为 items-f2 的条目」，「server: document and code browser」断言不相等。未查明是编号分配还是测试顺序引起。2026-12-21 整理界面时发现，与界面改动无关。

## 改进

### 版本号起步不合规则，hconet 子模块落后，没有 CI
<!-- issue:app-i5 status=new date=2026-12-12 -->
> <!--issue-badge--> ⚪ **新提出** · `app-i5` · 2026-12-12

严重程度：低。npm `vibe-document` 以 0.1.0 起步，与“从 0.0.0 开始、默认只升 patch”的规则不符；hconet 的子模块落后 6 个提交；没有 CI。

来源：2026-12-10 跨项目只读审查，行号以当时的 `dev` 为准，运行时后果未实测。
