<div align="center">

# dsh-wsc · 工作区控制插件

**让 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）按需加载工具，按项目保存设置，集中管理 Skills。**

[中文](./README.md) · [English](./README.en.md)

[![DSH 0.2.2-rc.5](https://img.shields.io/badge/DSH-0.2.2--rc.5-2f6feb)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 24.9](https://img.shields.io/badge/Node.js-%3E%3D24.9-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[快速上手](#快速上手) · [实测与原理](#实测与原理) · [工作区设置](#工作区设置) · [Skills 管理](#skills-管理) · [配置与升级](#配置与升级)

</div>

装了几十个 MCP 工具，平时却只用其中几个？把常用的设为**常驻**，其余设为**按需**。模型用到时再查参数，把更多上下文留给代码和对话。

> **PTC 首轮上下文：29,638 → 7,654 tokens，减少约 74%。**
> 这是同一模型下的一次历史实测，实际效果随工具和配置变化。[查看对比条件](#实测与原理)

| 工具 · 决定哪些常驻，哪些按需 | Skills · 查看当前工作区生效的技能 |
| :---: | :---: |
| [![工具页：read 和 grep 设为常驻，web_search 保持按需](./docs/figures/tools-preview.png)](./docs/figures/tools-preview.png) | [![Skills 页：用户技能 uv 在当前工作区生效，可查看文件、编辑标签或导出](./docs/figures/skills-preview.png)](./docs/figures/skills-preview.png) |
| `read`、`grep` 常驻，`web_search` 用时再查。 | `uv` 来自用户目录，绿色标签表示它在本项目生效。 |

- **长对话少重复**：发现新工具时不重写系统提示词，也不重复追加整份工具清单。
- **切换项目少配置**：按工作区保存模型、推理强度、Agent 预设和权限模式。子项目只改不同的项。

**适用版本：** `main` 面向 DSH `0.2.2-rc.5`，需要 Node.js `24.9+`。此版本**只有 PTC 预设能缩减工具声明**，标准（Native）会话仍保留完整声明。

## 快速上手

1. 在 DSH 侧边栏打开 **插件 → 添加插件 → 安装第三方插件**，粘贴下面的地址，安装后选择 **立即启用**。

   ```text
   https://github.com/Wayen-QX/dsh-wsc
   ```

2. 在侧边栏右键工作区，选择 **工作区控制… → 工具**。例如将 `read`、`grep`、`edit` 设为「常驻」，把偶尔使用的 MCP 工具留在「按需」，保存修改。
3. 新建对话时选择 **PTC** 预设。试着问：**“请用工具查一下当前工作目录。”** 即使 `working_directory` 没有常驻，只要宿主允许，模型也能先查参数再调用。

默认使用本地关键词搜索，**无需配置搜索服务或额外的 API Key**。也不需要另装 `dsh-tool-search`。若已有兼容的搜索桥，WSC 保留 Web 面板和策略存储，不会接管已有的工具发现流程。

<details>
<summary>其他安装方式：命令行、离线包或从源码构建</summary>

仓库包含构建好的 `lib/`。从 GitHub 安装使用默认分支，不自动跟随更新。当前包为 `private`，未发布到 npm。以下命令以 `web` 为例，请替换成实际 Profile 名称。

**从 GitHub 安装：**

```sh
dsh plugin --profile web add https://github.com/Wayen-QX/dsh-wsc
```

**已有发布包：** 在包所在目录执行，文件名以实际版本为准。

```sh
dsh plugin --profile web add ./dsh-wsc-0.1.1.tgz
```

**从源码安装：** 在仓库根目录执行。

```sh
npm ci
npm run build
npm pack
dsh plugin --profile web add ./dsh-wsc-0.1.1.tgz
```

</details>

如果安装后没看到入口，按页面提示重启 DSH Web 服务并刷新浏览器。

## 实测与原理

### 首轮能省多少上下文？

以下是 DSH `0.2.2-rc.5`、`deepseek-flash` 的一次历史实测。比较前两行可以看到，同为 PTC，按需模式少用了 **21,984 tokens**。

| 会话模式 | 首轮携带的工具信息 | 首轮上下文 |
| --- | --- | ---: |
| PTC · 完整声明 | 全部工具的完整声明 | 29,638 tokens |
| **PTC · 按需** | **两个发现工具 + 按需清单**（该次未设业务工具常驻） | **7,654 tokens** |
| 标准（Native） | 宿主提供的完整声明，四种配置结果相同 | 21,982 tokens |

表中是**首轮总上下文**，不是单独的工具清单大小，也不代表每轮费用都降低 74%。在这个 DSH 版本中，宿主会在提示词装配后重新填入 Native 工具表，因此 WSC 无法精简它。

### 按需工具还能用吗？

可以。以查询当前工作目录为例，严格 PTC 下的流程是：

1. **先看清单。** 首轮 SDK 只声明 `tool_search`、`tool_describe` 和显式常驻工具。其他工具列在单独的清单里，不带完整参数。
2. **需要时查参数。** 模型知道名称就直接用 `tool_describe` 查询 `working_directory`；不知道名称则先用 `tool_search` 搜索。
3. **再调用。** 模型在后续步骤通过 `run_code` 执行 `tools.working_directory({})`。宿主仍负责准入、审批和执行守卫。

**长对话的好处是不用反复加载整份声明。** 在工具目录和常驻策略不变时，发现新工具不会改写系统提示词或清单。参数说明和调用结果仍可进入正常对话历史；如果历史压缩后看不到参数，模型可以再查一次。

在另一次 `deepseek-flash` 实际会话中，**7 个常驻工具 + 2 个发现工具**进入首轮 SDK，另有 **68 个按需工具**。模型完成了查询参数、调用和搜索；3 条用户消息期间只记录了 **1 份系统提示词和 1 份含清单的运行上下文**。

<details>
<summary>清单如何从约 8,558 tokens 降到 355 tokens？</summary>

这是上面 68 个按需工具的**清单正文估算**，不含固定指引。WSC 按注册名称区分大小写排序，把多行描述合并为一行，不截断或改写用途。先尝试完整列表：

```text
- git_status: Show repository status
- mcp__maps__lookup: Find a place by name
```

预算为 `min(thresholdPct / 100 × contextWindow, listingMaxTokens)`，默认 `min(5% × 128000, 4000) = 4000`。恰好等于预算也算放得下。

| 优先级 | 清单内容 | 上述会话中的选择 |
| --- | --- | --- |
| 1 | 所有名称和描述 | 约 8,558 tokens，超出预算 |
| 2 | 所有名称 | **约 355 tokens，采用此档** |
| 3 | 工具总数和发现指引 | 仅在名称也放不下时使用 |

超预算不会改为展开所有参数。关闭披露或没有按需工具时不附加清单。宿主工具表保留 `run_code`；会话内的发现记录（warm）受 `maxWarmTools` 限制，严格 PTC 不用它改写 `tools:sdk` 或 `dsh-wsc:catalog`。详见 [宿主接口说明](./docs/contracts.md)。

</details>

<details>
<summary>查看一段 PTC 长对话的上下文分布截图</summary>

![DSH 上下文浏览器：PTC 会话中工具定义、工具结果和消息的占用分布](./docs/figures/PTC模式下实际消耗.png)

这是另一段会话的截图，用于区分「工具定义」和「工具结果」，不是上表的首轮对比数据。

</details>

## 工作区设置

- **修改通用默认值**：打开 **设置 → 工作区控制**，编辑 Profile。
- **只改一个项目**：在侧边栏右键该工作区，选择 **工作区控制…**，确认顶部显示的是目标工作区。

例如，你可以让所有项目默认使用 PTC，只在文档项目中使用只读权限，把编辑工具设为代码项目的常驻工具。以后在相应工作区新建对话，就不用重新选择。

### 常规：给新对话设好默认值

| 设置 | 何时生效 |
| --- | --- |
| Agent 预设 | 开始新对话时应用工作区预设，包括复用空白会话。新对话显式指定的预设优先。 |
| 模型、推理强度 | 工作区设置用于新建的根会话。Profile 默认值也可在已有会话首次发起模型请求时生效。 |
| 权限模式 | 仅对之后新建的会话生效，工作区覆盖只用于新建根会话。 |

会话内手动切换模型、推理强度或预设只影响该会话，不修改保存的默认值。工作区默认值不会追溯修改已开始的会话或子会话。

### 工具：哪些常驻，哪些按需？

| 状态 | 含义 | 适合 |
| --- | --- | --- |
| **常驻**（浅绿） | 在 PTC 首轮就给出完整声明 | 几乎每次对话都用的工具 |
| **按需** | 先列入清单，用时再查参数 | 偶尔调用的插件或 MCP 工具 |
| **混合**（淡黄） | 同一来源下既有常驻，也有按需工具 | 只常驻某个服务的少数工具 |

按名称或描述搜索，按内置、MCP、插件或未识别来源筛选。可单独修改工具，也可整组切换。保存时会检查成员和版本，避免覆盖其他修改。**常驻不是授权，按需也不是停用插件或关闭 MCP 服务。**

工具策略和常规设置逐项继承：**当前工作区 → 逐级向上查找已登记的父工作区 → Profile → 默认值**。例如 `/repo/app` 可以继承 `/repo`，`/repository` 不会。每项旁边显示实际来源，选「跟随上级」即可移除本层覆盖。

<details>
<summary>快速入口、诊断与键盘操作</summary>

- 点击会话输入区状态行可查看 **Profile** 常驻工具简表。点齿轮或「常驻工具」标题，可打开当前工作区的面板。
- 「诊断」显示工具冲突。工具来源不完整时，先确认归属再设置常驻。
- 工具和 Skills 页的筛选栏在滚动时保持可见。用左右方向键或 Home / End 切换标签页；Esc 关闭最上层技能查看器，或关闭常驻工具弹层并返回状态行。

</details>

## Skills 管理

**先看当前工作区生效的技能，再浏览全部来源。** 在「Skills」页可以跨项目查找技能、查看文件、按标签筛选，或把其他项目的技能复制过来。

| 你想做什么 | 操作与限制 |
| --- | --- |
| 查看、标记或导出 | 任意可读技能都能打标签和导出 zip，包括只读的系统、预设和插件技能。 |
| 修改、禁用或删除 | 仅限用户和工作区的文件系统技能。禁用会移入 `.skill_disable/`，启用会移回。删除需要再次确认。 |
| 在当前项目复用 | 从用户或其他工作区复制尚未生效的技能到当前 `.dsh/skills`，或从 zip 导入用户根或当前工作区。同名跳过，不覆盖。 |

编辑、导入、禁用和删除会改变宿主实际读取的文件，**不是按工作区临时隐藏技能**。目录更新可能有延迟；可刷新列表，并在新会话中确认导入或禁用结果。

<details>
<summary>技能来源、文件和导入限制</summary>

- 从设置进入时，按当前会话目录选择最深的已登记工作区；右键入口使用目标工作区。置顶区和「已禁用」区均可折叠，后者只汇总当前工作区和用户根的禁用项。
- 全量目录按系统内置、用户、工作区、预设和插件分组。扫描 `$DSH_HOME/skills`、`$DSH_AGENTS_HOME/skills` 和全部已登记工作区的 `.dsh/skills`、`.agents/skills`，再与宿主注册表、活动 Agent 和当前工作区的生效项去重。单一来源失败会提示清单不完整，其他来源仍可查看。
- 文件树最多 2,000 个节点、深度 6，文本读写上限 1 MiB；二进制文件只显示元数据。保存技能文档前校验名称和描述。服务端拒绝越界路径和符号链接，启用或禁用时若目标重名则拒绝操作。
- 标签单独存储，不写入技能文件。每个技能最多 20 个标签，每个最多 32 个字符。技能改名或移动后，旧标签保留但不会自动迁移。
- zip 中的目录技能使用顶层 `<name>/` 并保留子目录，单文件技能使用顶层 `.md`。上传约 8 MiB 以内，最多 2,000 个条目，解压后最多 20 MiB。导入前校验技能文档，检测到路径穿越会拒绝整包。

</details>

## 配置与升级

**只使用本地搜索和 Web 面板？不需要创建配置文件。** 工具页的常驻策略、工作区默认值和标签保存在 WSC 自己的存储中，不由下面的运行时 JSON 控制。

**从旧版升级：** 已移除 `dsh-wsc-setup`、`tool_slimmer_catalog`、`tool_slimmer_update_config` 和搜索结果的 `group`。旧运行时 `groups` 会被忽略，不校验、不改写，也不转成工具策略。**升级前请检查本地配置**：以前因分组错误失效的文件中，合法的 `matcher`、`preload` 或 `core` 可能重新生效。

<details>
<summary>可选：语义重排、配置路径与数据发送范围</summary>

- **默认本地搜索**：`tool_search({ query: "git_status" })` 匹配工具名和描述，返回 `mode: "keyword"`，可能没有匹配项，不请求外部搜索服务。
- **启用重排后**：将查询和候选工具的名称与描述（如 `git_status: Show repository status`）发送至配置的 rerank 服务。超时、网络、HTTP 或响应格式错误时回退到本地搜索，只显示脱敏的错误类别。
- **额外预热**：在支持预热的非严格路径中，同时配置 matcher 并启用 preload 后还会发送最近可用的用户文本块。严格 PTC 始终跳过 preload。

建议在本地手动编辑用户级 `~/.dsh/dsh-wsc.json`（根目录随 `DSH_HOME` 变化）。密钥以明文保存，**不要粘贴到对话或提交到项目**。示例中的地址、模型与密钥均为占位符。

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

`configScope` 选择**整份文件**，不合并字段。默认 `user` 只读取用户级文件。`project` 和 `auto` 优先使用有效的 `<workspace>/.dsh/dsh-wsc.json`，不可用时回退到用户级。仅含旧 `groups` 的项目文件仍是有效空配置，会遮蔽用户 matcher。WSC 拒绝写入含 `matcher.apiKey` 的项目配置；旧项目 matcher 仍可读取，不自动迁移或清理。

</details>

<details>
<summary>进阶：插件参数与默认值</summary>

以下是 [cordis.patch.yml](./cordis.patch.yml) 中本插件的生效默认值。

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

</details>

<details>
<summary>备份、开发与打包</summary>

- 备份 Profile 的 `cordis.patch.yml`、`~/.dsh/storages/dsh_wsc_config.json`、运行时 `dsh-wsc.json` 与技能目录。含密钥的备份请妥善保管。
- DSH 会热重载 Profile 配置。更改宿主插件代码或 `lib/` 后重启 Web 服务并刷新页面；升级 DSH 后重新验证 PTC 行为。
- 开发检查：`npm run typecheck`、`npm test`、`node --check client.js`。发布前运行 `npm run build`，再用 `npm pack --dry-run` 核对文件清单。

</details>

## 参考与致谢

本项目参考并受益于以下开源项目：

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：宿主运行时、插件 API 与文档。
- [dsh-tool-search](https://github.com/Letter2025/dsh-tool-search)：部分搜索与工具披露逻辑改编自该项目，采用 MIT 许可证；详见 [NOTICE](./NOTICE)。
- [dsh-skill-manager](https://github.com/AKS1st/dsh-skill-manager)：技能管理页面的交互与功能设计参考。
- [dsh-workspace-settings](https://github.com/yakumioto/dsh-workspace-settings)：工作区右键入口与工作区设置的参考实现。

问题与反馈：[GitHub Issues](https://github.com/Wayen-QX/dsh-wsc/issues)

许可证与来源：[MIT](./LICENSE) · [NOTICE](./NOTICE)
