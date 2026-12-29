# 更新日志 / Changelog

## 未发布 / Unreleased

- **不兼容变更**：移除 `dsh-wsc-setup`、`tool_slimmer_catalog`、`tool_slimmer_update_config` 和搜索结果的 `group`。默认使用本地关键词检索；需要语义检索时手动编辑用户级 `dsh-wsc.json`，不要在对话中提交密钥。
- 忽略旧运行时 `groups`，不改写文件。升级前请在本地检查所选文件：曾因分组错误失效的 matcher 等合法设置可能恢复生效。按需清单按名称平铺，依预算展示名称和描述、仅名称或总数与发现指引。Web 来源分块与存储格式不变。
- **Breaking:** Removed `dsh-wsc-setup`, `tool_slimmer_catalog`, `tool_slimmer_update_config` and `group` in search results. Local keyword search is the default. For semantic search edit the user-level `dsh-wsc.json` manually; never share keys in chat.
- Runtime `groups` are ignored without rewriting files. Review the selected file locally before upgrading: valid settings such as a matcher previously blocked by invalid groups can take effect again. The flat, name-sorted listing falls back from descriptions to names to a count and discovery instructions. Web source blocks and storage formats are unchanged.

## 0.1.1 — 2026-12-18

### 修复

- 严格 PTC 模式下，`tool_search`、`tool_describe` 或 warm 工具不再改写 `tools:sdk` 和 `dsh-wsc:catalog` 清单，避免 DSH 的 `in-history` 投影反复追加系统提示词与完整运行上下文快照。已发现工具通过 `tool_describe` 返回的完整 schema，在后续安全步骤通过 `run_code` 的 `tools.<name>` 调用。
- 会话内手动修改模型或推理强度只覆盖当前会话，不再调用宿主默认保存路径改写 Profile 默认配置；Profile/工作区默认值仍只能在对应配置页面修改。
- 更新 PTC 清单头部与 `tool_search` / `tool_describe` 文案，明确 PTC 下 warm 工具不进入 SDK 声明；Native 工具声明路径保持不变。

### 安装与文档

- 将构建好的 `lib/` 纳入 Git 跟踪，支持在 DSH Web 插件页通过 **插件 → 添加插件 → 安装第三方插件** 填写 `https://github.com/Wayen-QX/dsh-wsc` 安装，也支持命令行 `dsh plugin --profile <profile> add https://github.com/Wayen-QX/dsh-wsc`。
- 双语 README 补充 Web 插件页 GitHub 安装步骤与 PTC 提示词稳定性说明。

### English

- Keep strict PTC warm tools out of the generated `tools:sdk` and catalog manifest so DSH does not append repeated system-prompt or runtime-context snapshots to Session history. Discovered tools are called on later safe steps through `run_code`'s `tools.<name>` using the schema returned by `tool_describe`.
- Keep conversation model/reasoning-effort selections local to the current Session without rewriting the saved Profile/workspace default; defaults remain editable from their configuration pages.
- Track built `lib/` in Git and document installing from the GitHub repository through the Web Plugins page or the CLI. Native tool-declaration behavior is unchanged.

## 0.1.0 — 2026-12-15

### 首次发布

- 提供 DSH 0.2.2-rc.5 的 PTC 按需工具暴露、工具搜索与描述桥、工作区控制和技能管理面板。
- 支持按目录前缀继承的工具常驻/按需策略、工作区与 Profile 新会话默认值、跨来源技能浏览与管理，以及诊断信息。
- 提供本地发布包安装与源码构建方式；包保持 `private`，未发布到 npm。

### English

- Initial release for DSH 0.2.2-rc.5 with PTC on-demand tool exposure, search/describe bridge tools, workspace control, and skill management.
- Includes directory-prefix layered tool policies, workspace/Profile new-session defaults, cross-source Skill management, and diagnostics.
- Distributed as a local release package or source build; the package remains `private` and is not published to npm.
