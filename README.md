<div align="center">

# dsh-wsc

**DSH 的工作区控制插件**

[**English**](./README.en.md) · [**中文**](./README.md)

[![DSH 0.3.0-rc.1–rc.3](https://img.shields.io/badge/DSH-0.3.0--rc.1--rc.3-2f6feb)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js ^24.22.3 || >=26.13.1](https://img.shields.io/badge/Node.js-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

一个面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的独立 bundle 插件。它在 Native 与 PTC 会话中按需暴露工具，让每个工作区拥有自己的工具策略与新建会话默认值，并在 Web 面板中管理跨来源 Skills。

</div>

---

## 为什么选择 dsh-wsc

工具越多，首轮请求携带的工具声明越长；项目越多，越难让每个项目使用自己的规则；Skills 又散落在用户根、工作区、预设和插件里。dsh-wsc 用一个插件和同一个 Web 面板处理这些事。

| 想做什么 | 可以怎样做 |
| --- | --- |
| 在 Native 与 PTC 会话中缩小首轮工具声明 | 默认通过 Agent 作用域限制隐藏 deferred 业务工具，首轮只保留入口、常驻与 warm 工具和工具清单；命中的业务工具在后续安全步骤展开。 |
| 让每个项目使用自己的工具策略 | 工具按来源分块，支持整块切换「按需 / 常驻」；策略按规范目录前缀继承，并显示生效层。 |
| 为新会话准备统一默认值 | 在 Profile 或工作区层设置模型、推理强度、Agent Preset 与权限模式。 |
| 集中管理 Skills | 浏览用户、全部已登记工作区、系统内置、预设和插件技能；查看或编辑文件、导入导出、打标签、禁用或复制。 |
| 确认工具来源、常驻策略与诊断 | 工具页显示来源、生效层与常驻状态，输入区状态行可展开 Profile 常驻工具列表，诊断页报告工具冲突。 |

## 安装并试用

需要 Node.js `^24.22.3 || >=26.13.1`（推荐 24.22.3）和 DSH `>=0.3.0-rc.1 <=0.3.0-rc.3`（0.3.0-rc.1 至 rc.3）；只声明这一条 0.3 预发布宿主线。当前包标记为 `private`，没有发布到 npm。下一版本计划为 package version `0.2.0` / tag `v0.2.0`，尚未创建 tag 或 release；在此之前请从源码构建。把 `<profile>` 换成实际 profile 名称。

| 版本 | DSH | Node.js | 状态 |
| --- | --- | --- | --- |
| v0.2.0 | `>=0.3.0-rc.1 <=0.3.0-rc.3` | `^24.22.3 || >=26.13.1` | 计划 tag `v0.2.0`（尚未创建）；从源码构建 |
| v0.1.0 | `0.2.2-rc.5` | `>=24.9` | 回滚版本 |

`v0.1.0` 保留为 DSH `0.2.2-rc.5` 的最后一个回滚版本。DSH 0.3 的 Profile 安装、真实凭据与在线验收需要单独授权，本版本尚未进行。

拿到本版本的发布包 `dsh-wsc-0.2.0.tgz` 后，在文件所在目录运行：

```sh
dsh plugin --profile <profile> add ./dsh-wsc-0.2.0.tgz
```

也可以从源码构建并打包：

```sh
npm ci
npm run build
npm pack
dsh plugin --profile <profile> add ./dsh-wsc-0.2.0.tgz
```

重启 DSH 的 Web 服务并刷新页面。

1. 新建 Web 会话时选择需要的 **Native** 或 **PTC** Agent 预设；严格 PTC 的按需展示由 `strictPtcOnDemand` 控制。
2. 打开「设置 → 工作区控制」，或在侧边栏工作区上右键选择「工作区控制…」。
3. 在「常规 / 工具 / Skills / 诊断」中查看默认值、工具策略与技能。
4. 会话输入区的状态行可点开，查看当前 Profile 的常驻工具精简列表；弹层中的齿轮和「常驻工具」标题可直接打开当前工作区的工作区控制面板。

不需要另装 `dsh-tool-search`。检测到已有搜索桥时，WSC 保留原路径，只提供界面与策略存储。

## 按需暴露与宿主声明

本版本支持 DSH `>=0.3.0-rc.1 <=0.3.0-rc.3`（0.3.0-rc.1 至 rc.3）。Native 与严格 PTC 会话共用 Agent 作用域的宿主限制：WSC 在限制前读取完整目录，只把继承的 deferred 业务工具加入 deny；bridge、管理工具、`skill`、`run_code`、core、工作区常驻、preload 与 warm 工具保持可见。注册在 Agent 自身作用域的工具不受该限制影响，因此始终可见。

Native 默认启用按需隐藏，可用静态配置 `nativeOnDemand: false` 关闭（`enabled: off` 会同时关闭 Native 与 PTC 的按需展示）；严格 PTC 继续由 `strictPtcOnDemand` 控制。目录规模、清单预算和 `enabled: on` 的强制语义保持不变。

宿主生成实际声明、`tools:sdk` 与工具更新投影；WSC 不渲染 SDK、不伪造 `tool-addition`/`tool-removal`，也不提供通用 `tool_call` 桥。搜索或描述成功只把工具加入当前 Session 的有界 warm 集（受 `maxWarmTools` 限制），并在下一安全步骤生效；已经捕获 `ToolStep` 的当前步骤保持不变。业务工具调用仍经过宿主的审批、守卫和会话事件；按需显示不是权限控制。

离线验证在 DSH `0.3.0-rc.1`、`0.3.0-rc.2` 与 `0.3.0-rc.3` 上使用了真实的 Native/PTC 注册表、`ToolStep`、`ToolsService`、Session 服务与 Agent Loop 夹具，验证了限制会缩小宿主生成的声明/SDK、warm 后的工具在下一安全步骤出现。真实 DSH 0.3 Profile 安装和在线验收尚未进行。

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
| 模型、推理强度 | 尚未产生模型请求的会话在下次请求时生效；已产生请求的会话保持不变 |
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

插件提供两个按需搜索桥工具、两个配置工具，以及 `dsh-wsc-setup` 技能。

| 用途 | 工具 |
| --- | --- |
| 搜索和描述业务工具 | `tool_search`、`tool_describe` |
| 读取完整工具目录、写入工具分组 / 重排 / preload 配置 | `tool_slimmer_catalog`、`tool_slimmer_update_config` |

`dsh-wsc-setup` 会先读取完整工具目录，提出分组方案，确认写入用户级还是项目级配置后再调用配置工具。工具分组用于工具清单与检索结果分组，不等同于 Web 工具页的按需 / 常驻策略。技能文件管理只在 Web 面板中提供，没有模型侧管理工具。

## 配置

### 插件行配置

`cordis.patch.yml` 中的插件行配置用于静态调优，本 bundle 的生效默认值如下：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `on` | `auto` / `on` / `off`；`off` 关闭 WSC 的声明改写 |
| `strictPtcOnDemand` | `auto` | 是否在严格 PTC 步骤启用；`auto` 跟随严格 PTC executor |
| `minCatalogSize` | `0` | 目录小于该规模时保持完整声明；本 bundle 关闭了该阈值 |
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

工具分组、重排 matcher、可选 preload 和额外常驻工具保存在：

- 用户级：`~/.dsh/dsh-wsc.json`
- 项目级：`<workspace>/.dsh/dsh-wsc.json`

用户级路径随 `DSH_HOME` 变化，默认是 `~/.dsh`。文件由 `dsh-wsc-setup` 或 `tool_slimmer_update_config` 写入，也可以手动编辑。`configScope` 决定读取哪一层：`user` 只读用户级；`auto` 优先项目级；`project` 只读项目级，缺失时回落到用户级。

- 不配置 matcher 时使用本地关键词匹配。
- 配置 matcher 后，`tool_search` 会把查询和候选工具的名称、描述、分组发送到配置的 `endpoint`（OpenAI 兼容 rerank 服务）。
- 在允许 preload 的非严格路径上，最近可用的用户文本块也会发送到该服务；严格 PTC 始终跳过 preload。
- 项目级配置禁止包含明文 `matcher.apiKey`，保存会被拒绝且原文件不变。用户级配置中的 key 以明文保存，不是加密凭据库。不要把真实凭据粘贴到对话里。

<details>
<summary>运行时配置示例</summary>

```json
{
  "version": 1,
  "scope": "user",
  "groups": [
    { "name": "git", "prefixes": ["git_"] },
    { "name": "web", "tools": ["web_search", "web_fetch"] }
  ],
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

这里的 `groups` 只影响工具清单与检索分组；Web 工具页的按需 / 常驻策略保存在 WSC 的 storage domain，不由这个 JSON 控制。

## 运行与维护

- 当前目标版本是 DSH `>=0.3.0-rc.1 <=0.3.0-rc.3` 与 Node.js `^24.22.3 || >=26.13.1`（推荐 24.22.3）。插件代码和 `lib/` 变更需要重启 Web 服务；Profile 配置由 DSH 热重载。
- Native 默认启用按需隐藏，可通过静态配置 `nativeOnDemand: false` 关闭；严格 PTC 按 `strictPtcOnDemand` 控制。真实 DSH 0.3 Profile 的在线验收另行授权。
- 版本计划：package version `0.2.0` / tag `v0.2.0`（尚未创建）；`v0.1.0` 保留为 DSH `0.2.2-rc.5` 回滚版本。
- 按需 / 常驻不等于停用插件、授予权限或启停 MCP 服务器。工作区默认值只在新建根会话应用；模型和推理强度不改变已产生请求的会话。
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
