# dsh-wsc

DSH 工作区控制（DSH Workspace Control）：按需工具暴露、工作区默认设置与只读 Skill 列表。

## 这是什么

`dsh-wsc` 是 DeepSeek Harness（DSH）的可选插件，提供：

* **PTC 预设下的按需工具暴露**：首轮请求只声明 `tool_search` / `tool_describe` 与工具清单，命中的业务工具在后续步骤才展开。
* 设置中的独立「工作区控制」页（常规 / 工具 / Skills / 诊断），会话输入区状态行可展开简短的常驻工具列表。
* 工具按来源分组展示，并支持整块「按需 / 常驻」切换，保存时校验来源成员与 revision。
* Profile 级“按需/常驻”策略与工具目录查看；底层另有 Profile/Workspace 两层策略存储，Web 暂不提供 Workspace 绑定或写入。
* 只读展示宿主返回的 Skill 列表及可观察调用状态，不控制 Skill 加载或分发。

## 按需暴露只适用于 PTC 预设

在线实测（DSH 0.2.2-rc.5，`deepseek-flash`）：

| 会话 | 首轮工具声明 | 首轮上下文 |
| --- | --- | --- |
| PTC，按需展示 | 仅 `tool_search` / `tool_describe` + 清单 | 7,654 tokens |
| PTC，完整声明 | 全部业务工具 | 29,638 tokens |
| 标准（Native），任意 WSC 配置 | 全部业务工具 | 21,982 tokens（四种配置完全一致） |

原因在宿主接缝：`system-prompt` 交给 `system-prompt/assemble` 水位的是不含 `tools` 的装配对象，宿主在水位之后用 provider 的工具表回填，因此插件对 Native 工具声明的改写会被丢弃；WSC 也无法替其它插件把工具标记为 `deferLoading`。**当前版本的标准（Native）会话无法减少工具暴露**，需要节省声明 token 时必须使用 PTC 预设。

## 快速开始

1. 安装本插件（或把它加入 profile 的 bundle 列表）。
2. 新建 Web 会话时选择 **PTC** Agent 预设，保持默认配置即可。
3. 不需要额外安装 `dsh-tool-search`；检测到已有搜索桥时，WSC 保留原路径，只提供界面与策略存储。
4. 新建会话后，在「设置 → 工作区控制」查看工具策略、Skills 与诊断；点击状态行可查看常驻工具列表。

冷启动时 PTC SDK 只声明 `tool_search` 和 `tool_describe`；搜索或描述命中的工具进入当前 Session 的有界 warm 集，并在下一安全步骤展开。目录未超过 `minCatalogSize` 时保持完整当前准入声明。按需显示不是权限控制，工具调用仍走宿主原有审批和守卫。

## 配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `auto` | `auto` 仅作用于严格 PTC 步骤；`on` 强制按需；`off` 关闭改写 |
| `strictPtcOnDemand` | `false` | `auto` 跟随严格 PTC executor |
| `minCatalogSize` | 12 | 低于该目录规模时保持完整声明 |
| `thresholdPct` | 5 | 清单预算占上下文窗口比例 |
| `listingMaxTokens` | 4000 | 清单预算上限 |
| `contextWindow` | 128000 | 用于计算清单预算 |
| `searchDefaultLimit` / `maxSearchLimit` | 5 / 20 | 搜索返回条数边界 |
| `configScope` | `auto` | 读懂策略的用户级/项目级作用域 |
| `matcherTimeoutMs` | 15000 | 重排序 matcher 超时 |
| `maxWarmTools` | 8 | 每个 Session 的 warm 集上限 |
| `sourceAttribution` | `auto` | 在工具注册期观测来源；`off` 保持全部未知 |

可选的重排序 matcher 会把搜索查询与候选工具的名称、描述、分组发送到配置的 `endpoint`；不配置时使用本地关键词匹配。**严格 PTC 继续跳过 preload**，即使配置了 matcher 也不发预热请求。非严格 PTC 路径在开启 preload 时使用最近可用的用户文本块做语义预热，因此**任务内容可能被发送给该服务**。项目级配置包含明文 matcher key 时保存会被拒绝，原文件保持不变；用户级与历史项目级配置保持读取兼容，但**这不是加密凭据库**。Workspace 绑定与写入仍不提供，**当前 Web 不提供 Workspace 绑定或写入**。

## 当前不承诺的能力

四项新会话默认值（模型、Agent Preset、权限模式、推理强度）仅有存储结构/展示占位，尚未接入新会话应用。Skill 列表不保证所选项目/预设的完整发现；工具按需/常驻不等于插件停用、权限授予或 MCP 服务器启停。真实冲突采集、Workspace Web 写入、Native 按需裁剪及登录态新版 UI 验收不因本轮修补而完成。
