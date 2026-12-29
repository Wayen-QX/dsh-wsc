<div align="center">

# dsh-wsc

**DSH 的工作区控制插件**

[**English**](./README.en.md) · [**中文**](./README.md)

[![DSH 0.2.2-rc.5](https://img.shields.io/badge/DSH-0.2.2--rc.5-2f6feb)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 24.9](https://img.shields.io/badge/Node.js-%3E%3D24.9-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

一个面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的独立 bundle 插件。它在 PTC 会话中按需暴露工具，让每个工作区拥有自己的工具策略与新建会话默认值，并在 Web 面板中管理跨来源 Skills。

</div>

---

> **DSH 0.3 beta 适配分支：** `feat/adapt-dsh-0-3-rc1-rc3` 已包含对 DSH `0.3.0-rc.1` 至 `rc.3` 的适配；`main` 仍面向 DSH `0.2.2-rc.5`。

## 为什么选择 dsh-wsc

工具越多，首轮请求携带的工具声明越长；项目越多，越难让每个项目使用自己的规则；Skills 又散落在用户根、工作区、预设和插件里。dsh-wsc 用一个插件和同一个 Web 面板处理这些事。

| 想做什么 | 可以怎样做 |
| --- | --- |
| 在 PTC 会话中缩小首轮工具声明并保持提示词稳定 | 首轮 SDK 只声明 `tool_search`、`tool_describe` 和显式常驻工具，另附按需清单；发现后的业务工具按 `tool_describe` 返回的 schema 在后续步骤调用，不重复改写系统提示词或工具清单，避免会话历史反复堆叠上下文。 |
| 让每个项目使用自己的工具策略 | 工具按来源分块，支持整块切换「按需 / 常驻」；策略按规范目录前缀继承，并显示生效层。 |
| 为新会话准备统一默认值 | 在 Profile 或工作区层设置模型、推理强度、Agent Preset 与权限模式。 |
| 集中管理 Skills | 浏览用户、全部已登记工作区、系统内置、预设和插件技能；查看或编辑文件、导入导出、打标签、禁用或复制。 |
| 确认工具来源、常驻策略与诊断 | 工具页显示来源、生效层与常驻状态，输入区状态行可展开 Profile 常驻工具列表，诊断页报告工具冲突。 |

## 安装并试用

需要 Node.js 24.9.0 或更高版本，以及 DSH `0.2.2-rc.5`。当前包标记为 `private`，没有发布到 npm；可以通过 Web 插件页从 GitHub 安装，也可以使用发布包或从源码构建。把 `<profile>` 换成实际 profile 名称。

### 通过 Web 插件页从 GitHub 安装

在 DSH 侧边栏打开 **插件**（Plugins）→ **添加插件** → **安装第三方插件**，填入 GitHub 仓库地址：

```text
https://github.com/Wayen-QX/dsh-wsc
```

点击安装，完成后按需选择 **立即启用**。仓库已包含构建好的 `lib/`，pnpm 直接按 Git 源安装，不需要本地构建；如果当前 DSH 未开启 HMR，按页面提示重启 Web 服务并刷新。该方式安装仓库默认分支，不会自动跟随更新；需要固定版本或离线安装时使用下面的发布包。也可以用命令行：

```sh
dsh plugin --profile <profile> add https://github.com/Wayen-QX/dsh-wsc
```

拿到本版本的发布包 `dsh-wsc-0.1.1.tgz` 后，在文件所在目录运行：

```sh
dsh plugin --profile <profile> add ./dsh-wsc-0.1.1.tgz
```

也可以从源码构建并打包：

```sh
npm ci
npm run build
npm pack
dsh plugin --profile <profile> add ./dsh-wsc-0.1.1.tgz
```

重启 DSH 的 Web 服务并刷新页面。

1. 新建 Web 会话时选择 **PTC** Agent 预设。
2. 打开「设置 → 工作区控制」，或在侧边栏工作区上右键选择「工作区控制…」。
3. 在「常规 / 工具 / Skills / 诊断」中查看默认值、工具策略与技能。
4. 会话输入区的状态行可点开，查看当前 Profile 的常驻工具精简列表；弹层中的齿轮和「常驻工具」标题可直接打开当前工作区的工作区控制面板。

不需要另装 `dsh-tool-search`。检测到已有搜索桥时，WSC 保留原路径，只提供界面与策略存储。

## 按需暴露只适用于 PTC 预设

历史在线实测（非本次变更的验收结果；DSH 0.2.2-rc.5，`deepseek-flash`）：

| 会话 | 首轮业务工具声明 | 首轮上下文 |
| --- | --- | --- |
| PTC，按需展示 | 仅 `tool_search` / `tool_describe` + 清单 | 7,654 tokens |
| PTC，完整声明 | 全部业务工具 | 29,638 tokens |
| 标准（Native），任意 WSC 配置 | 全部业务工具 | 21,982 tokens（四种配置完全一致） |

数值随模型、预设和已安装工具变化，以上是一次实测结果。PTC 自身的 `run_code` 传输工具仍在宿主工具表中，不计作业务工具。

原因在宿主接缝：`system-prompt/assemble` 拿到的装配对象不含 `tools`，宿主在这个钩子之后才回填 provider 的工具表，因此 WSC 对 Native 工具声明的改写会被丢弃。**当前版本的标准（Native）会话无法减少工具暴露**；需要控制声明 token 时请选择 PTC 预设。

严格 PTC 冷启动时，SDK 只声明准入的 `tool_search`、`tool_describe` 和显式常驻工具。按需工具另列在 `dsh-wsc:catalog`，只介绍用途，不包含参数。例如：

```text
- git_status: Show repository status
- mcp__maps__lookup: Find a place by name
```

清单按真实名称区分大小写排序，描述只折叠换行，不截断或生成摘要。列表正文的估算预算是 `min(thresholdPct / 100 × contextWindow, listingMaxTokens)`，不包括固定发现指引，也不是整个请求的 token 上限。恰好容纳时保留该格式；超限时先只列全部名称，再退为总数（如 `2 deferred tools`）和搜索、描述指引，不展开完整声明。关闭披露或没有按需工具时不附加清单。

完整参数可作为 `tool_describe` 的工具结果进入会话上下文，不会写回系统提示词。`tool_search` 或 `tool_describe` 命中的工具会进入当前 Session 的 warm 集（受 `maxWarmTools` 限制），但不会再次改写 `tools:sdk` 或工具清单：DSH 会把变化的系统提示词和运行上下文追加进会话历史，重复声明会堆叠上下文。模型使用 `tool_describe` 返回的完整 schema，在后续安全步骤通过 `run_code` 的 `tools.<name>` 调用已发现工具。业务工具调用仍经过宿主的审批、守卫和会话事件；按需显示不是权限控制。

### 发现工具不回写提示词，即工具热插拔，用完就去除，不进入上下文

在严格 PTC 中，WSC 有意不为“已发现”的工具追加 `tools:sdk` 声明或修改工具清单。warm 记录只用于加载状态展示和会话状态观察，不参与严格 PTC 的声明计算：在工具目录、常驻策略等前提不变时，后续安全步骤的 `tools:sdk` 与 `dsh-wsc:catalog` 清单保持不变。这样 DSH 不会因为每次发现工具就把新的系统提示词快照和运行上下文追加进会话历史，长会话不会因反复“加载工具”而累积多份完整声明，也避免反复改写请求开头的提示词，有利于保持前缀稳定。保证初始加载的上下文稳定最小占用。

这不会削弱工具的运行时调用能力：DSH 的 PTC 执行器在执行 `run_code` 时按宿主注册表和当前准入集合生成 `tools.<name>` 绑定；模型从 `tool_describe` 的结果获得一次完整 schema，之后即可在 `run_code` 中调用。工具调用仍经过宿主的审批、守卫和会话事件。若历史压缩使 `tool_describe` 的结果不再可见，模型重新搜索或描述即可，无需把工具声明永久写回系统提示词。

![alt text](./docs/figures/PTC模式下实际消耗.png)

## 工作区控制

「设置 → 工作区控制」与侧边栏工作区的右键「工作区控制…」共用同一个面板。工作区入口默认编辑该工作区自己的覆盖，每行显示生效层；选择「跟随上级」会删除本层覆盖，回落到父工作区、Profile 或缺省值。

键盘操作：标签页支持左右方向键与 Home/End 切换；打开技能文件查看器后，Esc 只关闭最上层查看器；常驻工具弹层打开后会聚焦其中的工作区控制入口，Esc 关闭并回到状态行。

工具页和 Skills 页的搜索与筛选工具栏在滚动时保持可见。

**工具**

- 工具按来源（内置 / MCP / 插件 / 未识别）分块，可按来源筛选、按名称或描述搜索。
- 支持整块切换「按需 / 常驻」；保存时核对来源成员与 revision，避免覆盖并发修改。
- 工具策略按规范目录前缀多级继承：子工作区 > 父工作区 > Profile > 默认。祖先必须是已登记工作区，按完整路径分段判定（`/repo` 不会匹配 `/repository`）。
- 常驻工具会直接进入模型声明，按需工具通过搜索或描述预热。策略只影响声明与预热，不授予权限；实际调用仍经过宿主的审批和守卫。

**常规**

在宿主默认或工作区覆盖中设置模型、推理强度、Agent Preset 与权限模式。工作区覆盖沿用工具策略的目录继承链。

| 字段 | 生效时机 |
| --- | --- |
| Agent Preset | 当前会话可手动修改且不改变默认；新对话（含复用空白会话）按工作区默认初始化 |
| 权限模式 | 仅之后新建的会话 |
| 模型、推理强度 | 默认值对尚未产生模型请求的会话在下次请求时生效；会话内手动修改只覆盖当前会话，不改写保存的 Profile/工作区默认值 |
| 工作区默认值 | 新建根会话时应用；新对话（含复用空白会话）重新应用 Agent Preset；已开始和子会话不变 |

工作区覆盖的模型、推理强度与权限模式只在新建根会话时应用；Profile 层的模型与推理强度可作用于尚未产生模型请求的现有会话。

工作区预设是新建对话的默认值。在会话中手动切换 Agent Preset 只影响当前会话，不会修改工作区默认配置；之后开始新对话时（包括宿主复用空白会话），WSC 会重新按当前工作区预设初始化。若新对话请求显式指定了预设，则以该请求为准。

**诊断**

诊断页显示当前工具冲突或「配置正常」；来源信息不完整时，工具页会提示先确认工具归属，再设置常驻策略。

## 技能管理

Skills 标签提供设置分区与工作区对话框共用的管理页：

- **当前工作区置顶**：从设置进入时，Host 按当前 Session 的 `cwd` 取最深已登记工作区；从工作区菜单进入时使用目标工作区。没有工作区时提示选择，下方用分割线分隔全量目录。置顶区默认展开且可折叠；当前工作区上下文存在已禁用项时，在置顶区下方、分割线上方另有一个同级的可折叠「已禁用」区块，范围包含当前工作区自有和用户根全局的已禁用技能，不含其他工作区。
- **五层来源**：系统内置、用户、工作区、预设、插件。系统内置单独归类，不与用户新增混排；工作区、预设和插件 provider 分别分组。已禁用技能仍保留在所属层级分组中，同时当前工作区上下文的已禁用技能会额外出现在同级的「已禁用」区块中。
- **清单**：用户技能根（`$DSH_HOME/skills`、`$DSH_AGENTS_HOME/skills`）、全部已登记工作区的 `.dsh/skills` 与 `.agents/skills`（含 `.skill_disable/` 中的已禁用项），再与宿主注册表的全局层、live Agent 作用域和当前工作区生效作用域去重合并。单个来源失败会提示清单不完整，其余来源继续显示。
- **只读与可写**：系统内置、预设、插件层以及非 filesystem 来源只读；用户或工作区的 filesystem 技能可写。服务端会再次校验层级、路径与写入内容。
- **文件**：文件树、文本查看与编辑；保存 `SKILL.md` 或单文件技能前校验 name 与 description。文件树限 2000 个节点、深度 6；文本读写限 1 MiB；二进制文件只显示元数据。服务端拒绝 `..`、绝对路径和越界符号链接。
- **标签**：保存在 WSC 自己的存储中，不写入技能文件，只读技能也能打标签；每个技能最多 20 个标签，每个标签最多 32 个字符，可按标签筛选。技能改名或移动后会产生新身份，旧标签保留但不迁移。
- **zip 导入导出**：任意可读技能可导出；导入目标限于用户根或当前工作区。目录技能导入导出都使用 `<name>/` 顶层目录，子目录文件随包保留；单文件技能为顶层 `.md` 文件。同名技能跳过不覆盖，路径穿越整包拒绝，条目与体积受限（上传 zip 约 8 MiB、最多 2000 个条目、解压后 20 MiB）。导入前校验技能文档。
- **删除与禁用**：只允许用户或工作区的 filesystem 技能。禁用把技能移到技能根下的 `.skill_disable/`，启用时移回；同名目标已存在时拒绝。删除需二次确认，服务端仍校验层级与路径。
- **导入到当前工作区**：只对来源为 user 或 workspace、且尚未在当前工作区生效的技能提供；复制完整目录或单文件到当前工作区 `.dsh/skills`，同名跳过。系统、预设、插件技能不复制。

**边界：** 宿主没有运行时按工作区隐藏或过滤 Skills 的能力，本页也不提供该策略。文件级变更改变宿主实际发现的目录；目录 watcher 可能延迟重建，页面提供刷新。导入或禁用的技能由该工作区之后新建的会话看到，不承诺当前会话立即改变。

## Agent 可以做什么

WSC 独占发现桥时只注册 `tool_search` 和 `tool_describe`。知道工具名可直接请求描述；不确定时先搜索。已有兼容搜索桥时，默认共存模式保留 Web 管理入口，不重复注册或接管搜索。

**升级注意：** 已移除 `dsh-wsc-setup`、`tool_slimmer_catalog`、`tool_slimmer_update_config` 和检索结果的 `group` 字段。默认使用本地关键词检索，无需配置。用户可在本地手动配置 matcher；工具来源与策略、Skill 文件仍由 Web 面板管理，宿主的 Skill 调用不变。

## 配置

### 插件行配置

`cordis.patch.yml` 中的插件行配置用于静态调优，本 bundle 的生效默认值如下：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `on` | `auto` / `on` / `off`；`off` 关闭 WSC 的声明改写 |
| `strictPtcOnDemand` | `auto` | 是否在严格 PTC 步骤启用；`auto` 跟随严格 PTC executor |
| `minCatalogSize` | `0` | 非强制路径的准入工具总数不超过此值时保留完整声明；严格 PTC 或 `on` 不受此限 |
| `thresholdPct` | `5` | 清单预算占上下文窗口的比例 |
| `listingMaxTokens` | `4000` | 清单预算上限 |
| `contextWindow` | `128000` | 用于计算预算的上下文窗口 |
| `searchDefaultLimit` / `maxSearchLimit` | `5` / `20` | 搜索返回条数边界 |
| `configScope` | `user` | 读取 `user` / `project` / `auto` 运行时配置 |
| `core` | `[]` | 非严格路径中额外常驻的工具名；严格 PTC 会忽略 |
| `matcherTimeoutMs` | `15000` | 重排 matcher 超时 |
| `maxWarmTools` | `8` | 每个 Session 的 warm 集上限 |
| `sourceAttribution` | `auto` | 在工具注册期观测来源；`off` 将所有来源视为未知 |

### 运行时配置

重排 matcher、可选 preload 和额外常驻工具保存在：

- 用户级：`~/.dsh/dsh-wsc.json`
- 项目级：`<workspace>/.dsh/dsh-wsc.json`

用户级路径随 `DSH_HOME` 变化（默认 `~/.dsh`）。需要语义检索时，在本地手动编辑用户级文件，用实际值替换示例中的占位符。密钥以明文保存，不要粘贴到对话或提交到项目。WSC 的配置存储层会在写入前拒绝任何带 `matcher.apiKey` 的项目配置，包括间接复制的密钥。历史项目 matcher 仍可读取，不会自动迁移或清理。

`configScope` 选择**整份文件**：本 bundle 默认 `user`，只读用户级；`auto` 和 `project` 优先采用当前工作区有效的项目文件，不可用时回落到用户级。仅含旧 `groups` 的项目文件仍是有效空配置，不合并用户 matcher。旧分组不再解析或校验，不写回、不转为来源或常驻策略。**升级前请在本地检查所选文件**：过去因分组错误被拒绝的文件中，合法的 matcher、preload 或 core 现在可能重新生效。

- 无 matcher 时，`tool_search({ query: "git_status" })` 在本地匹配精确名称、名称或描述关键词，返回 `mode: "keyword"`，可为空，不发起请求。
- 配置 matcher 后，搜索将查询和候选文档（如 `git_status: Show repository status`，无来源或分组前缀）发送到配置的兼容 rerank 服务。超时、网络、HTTP 或响应格式错误时回落到关键词检索，只提示安全的失败类别。
- 仅在允许预热的非严格路径启用 preload 且已配置 matcher 时，预热还会发送最近可用的用户文本块；严格 PTC 始终跳过 preload。

<details>
<summary>运行时配置示例</summary>

```json
{
  "version": 1,
  "scope": "user",
  "matcher": {
    "endpoint": "https://example.com/v1/rerank",
    "apiKey": "<API key>",
    "model": "your-rerank-model",
    "topN": 10
  },
  "preload": { "enabled": false, "topK": 5 }
}
```

</details>

Web 工具页的按需 / 常驻策略保存在 WSC 的 storage domain，不由这个 JSON 控制。

## 运行与维护

- 当前目标版本是 DSH `0.2.2-rc.5` 与 Node.js `24.9+`。插件代码和 `lib/` 变更需要重启 Web 服务；Profile 配置由 DSH 热重载。
- 标准（Native）会话不减少工具声明。按需暴露依赖当前宿主的 PTC / `system-prompt/assemble` 接缝，升级 DSH 后需要重新验收。
- 按需 / 常驻不等于停用插件、授予权限或启停 MCP 服务器。工作区默认值只在新建根会话应用；模型和推理强度不改变已产生请求的会话；会话内手动修改模型或推理强度只覆盖当前会话，保存的 Profile/工作区默认值只通过对应配置页修改。
- 技能页没有运行时按工作区隐藏能力，文件变更的可见范围受宿主目录重建影响。
- 备份 DSH Profile 的 `cordis.patch.yml`、`~/.dsh/storages/dsh_wsc_config.json`、运行时 `dsh-wsc.json` 与技能目录，可保留工具策略、会话默认值、标签和技能改动。
- 当前包标记为 `private`，没有 npm 发布。制作发布包前先执行 `npm run build`，并检查 `npm pack --dry-run` 的文件清单。
- 开发检查：`npm run typecheck`、`npm test`、`npm run build`、`node --check client.js`。

## 参考与致谢

本项目参考并受益于以下开源项目：

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：宿主运行时、插件 API 与文档。
- [dsh-tool-search](https://github.com/Letter2025/dsh-tool-search)：部分搜索与工具披露逻辑改编自该项目，采用 MIT 许可证；详见 [NOTICE](./NOTICE)。
- [dsh-skill-manager](https://github.com/AKS1st/dsh-skill-manager)：技能管理页面的交互与功能设计参考。
- [dsh-workspace-settings](https://github.com/yakumioto/dsh-workspace-settings)：工作区右键入口与工作区设置的参考实现。

问题与反馈：[GitHub Issues](https://github.com/Wayen-QX/dsh-wsc/issues)

许可证与来源：[MIT](./LICENSE) · [NOTICE](./NOTICE)
