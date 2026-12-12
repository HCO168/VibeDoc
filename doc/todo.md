# VibeDoc 待办

产品待办的唯一来源。AI 用 `vibedoc todo add <backlog|doing|testing> <内容>` 或直接编辑；用看板或 `vibedoc todo move <来源> <编号> <目标>` 推进状态。移到 `done` 时还需填写 `--evidence "验证结果或记录路径"`，完成记录留在本文。

## Backlog

- [审查 2026-12-10][高] 被允许的网页来源等于本机代码执行：`web.ts:11,71-72` 默认允许 `vibedoc.hconet.com` 与开发站 `vibedoc.hcon.dev`；`server.ts:92` 给来源发写令牌；`server.ts:112-126` 可登记任意目录；`configedit.ts:52-62` 加 `plugins.ts:41` 把目录里的文件登记为插件并 `import()`。开了 `vibedoc web on` 后托管页任何一处 XSS 或开发站被接管即可在本机执行代码。建议：登记项目与插件只允许本机页面，默认来源去掉开发站。工作量小到中。
- [审查 2026-12-10][中] 无 `Origin` 的 GET 一律当本机。建议结合 `Host`／`Sec-Fetch-Site` 收紧。
- [审查 2026-12-10][中] 看板接口能在任意目录写 `CLAUDE.md`。建议限制到已登记项目根目录内。
- [审查 2026-12-10][中] 写文件非原子。建议先写临时文件再 rename。
- [审查 2026-12-10][低] npm `vibe-document` 以 0.1.0 起步，与“从 0.0.0 开始、默认只升 patch”的规则不符；hconet 的子模块落后 6 个提交；没有 CI。

## In Progress

## Under Test

## Done
