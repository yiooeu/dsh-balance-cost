# DSH Balance & Cost · 余额与花费

在 DeepSeek Harness 输入框下方的统计条里，多一个「余额 ¥… · 本轮 ≈¥…」读数：点一下能看到账户剩余的充值/赠送余额，以及本轮和本次会话的估算花费。

**一句话价值**：安装后，不用离开对话就能看到 DeepSeek 账户还有多少钱、这一轮花了多少，并且完全沿用 DSH 原生统计小标签的外观与交互。

![DSH Balance & Cost：在输入框下方查看余额与本轮花费](docs/images/hero.webp)

## 界面预览

下面三张图按插件实际界面样式重绘成高清原型（浅色主题），只保留插件自己的界面，没有聊天区或其他装饰元素。

![统计条读数（悬停或展开时）：余额 ¥6.21 · 本轮 ≈¥1.42](docs/images/ui-pill.webp)

![点击读数展开的「余额与花费」浮窗](docs/images/ui-dialog.webp)

![浮窗标题旁 ⓘ 的估算说明气泡](docs/images/ui-tooltip.webp)

## 收录声明

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 能力分类

- 一级分类：**界面与体验**（`interface`）
- 二级分类：**状态栏与小组件**

## 安装

插件是纯文本 bundle：没有构建步骤、没有 npm 依赖、没有安装脚本。支持 DSH **0.2.0 – 0.4.x**（含预发布版，已写入 `engines.dsh`），本版在 **0.4.0-rc.1** 上实测通过；旧版 Chat 数据读取保留作为兼容兜底。

### 从 npm 安装（推荐）

插件已发布到 npm：[`dsh-balance-cost`](https://www.npmjs.com/package/dsh-balance-cost)（当前版本 1.3.0）。

```sh
# Web profile
dsh plugin --profile web add dsh-balance-cost

# 桌面版（Desktop）使用的 profile 名为 desktop
dsh plugin --profile desktop add dsh-balance-cost
```

DSH 内的插件中心会在扫描到 npm 包后显示本插件；如果还没看到，直接用上面的命令安装即可。

### 从 GitHub 源码安装（备用）

```sh
# Web profile
dsh plugin --profile web add github:yiooeu/dsh-balance-cost

# 桌面版（Desktop）使用的 profile 名为 desktop
dsh plugin --profile desktop add github:yiooeu/dsh-balance-cost
```

> 小提示：如果终端提示找不到 `pnpm`，说明本机 PATH 里没有 pnpm（DSH 桌面端内置了托管运行时，但不会自动改你的终端 PATH）。这种情况下直接用下面的「本地目录安装」最省事；也可以在 Plugins 页的 Add plugin 里选择 clone 下来的目录，不需要在终端敲命令。

### 本地目录安装（不需要命令行）

1. 下载或 clone 本仓库；
2. 打开 DSH 的 **Plugins** 页面 → **Add plugin** → 选择仓库根目录（里面有 `package.json` 的那个文件夹）；
3. 回到会话，看输入框下方是否出现 `余额 ¥… · 本轮 ≈¥…`。如果没出现，**重启一次 DSH**（客户端模块需要重新生成）。

> 如果你之前装过旧名字的 `@local/dsh-balance-cost` 版本，请先在 Plugins 页把旧条目移除，再按上面的方式安装新包名 `dsh-balance-cost`，避免两个版本同时存在。

安装后请登录 DeepSeek 账户：余额来自 DSH 已有的账户接口（与「设置 → 账户」同源），未登录时会显示「未登录 DeepSeek 账户」；花费估算不依赖登录。

## 它会带来什么

- **统计条里的一个读数**：`余额 ¥6.21 · 本轮 ≈¥1.42`，位置在原生 `tok/s`、`tok · 缓存命中` 两个读数之后、「上下文占用」圆环之前。
- **悬停**：出现与原生统计小标签一致的圆角底色。
- **点击**：打开「余额与花费」浮窗，显示：
  - 账户余额（标题右侧大号值）
  - 充值余额 / 赠送余额（有赠送时才显示）
  - 余额更新时间（刷新失败时会标注并保留上次读数）
  - 本轮花费（进行中会标注「进行中」，只统计已结算的请求）
  - 本次会话累计
  - 本轮计费（模型 + 高峰/空闲价）
- **ⓘ 二级说明**：浮窗标题旁有一个 ⓘ 按钮；悬停或点击才弹出估算依据，不再把长段说明直接铺在面板上。Escape 先关闭说明、再关闭浮窗。
- **跟随 DSH 自己的「性能用量」简洁/详细开关**（设置 → 通用）：详细模式下显示两个读数并可点开浮窗；简洁模式下只保留一个静态的 `余额 ¥…` 读数，不可点、无悬停底色、不弹浮窗（和原生统计标签在简洁模式下的行为一致），完整读数仍在悬停提示里。

这个插件**只做钱相关的读数**：token 数量、缓存命中、token 构成等仍由旁边原生 `tok` 标签负责，两边不重复。

## 花费是怎么估算的

**这不是账单，是估算。** 花费按 DSH 已经收到的 provider token 用量 × DeepSeek 官方公布的单价计算，不调用任何计费接口：

| 模型 | 缓存命中输入 | 缓存未命中输入 | 输出 |
| --- | --- | --- | --- |
| deepseek-flash | ¥0.04 / $0.006 | ¥2 / $0.30 | ¥8 / $1.20 |
| deepseek-v4-pro | ¥0.30 / $0.044 | ¥9 / $1.32 | ¥27 / $3.96 |

表中为**高峰价**，空闲时段半价。高峰时段为北京时间周一至周五 09:00–12:00、14:00–18:00，与 [DeepSeek 官方价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing) 一致；写入缓存的 token（`cacheWriteTokens`）按未命中价计费。金额带 `≈` 且自动省略多余小数位。

## 权限、外部服务与风险

- **余额**：复用 DSH 自带的账户读取能力（`account.getBalance`，owner-only，与账户设置页同源）。插件自身不保存、不上传任何凭证或账户信息，也不新增服务器。
- **花费**：纯本地计算，使用官方单价与本地 token 用量；不请求任何外部计费接口。
- **第三方服务**：无。除了 DSH 主程序读取账户余额外，插件不发起自己的网络请求，也没有统计/遥测上报。
- **个人数据**：插件只读余额、时间、模型名、token 用量等数字，不读对话正文，也不写任何文件。
- **可逆**：在 Plugins 页移除本插件即完全恢复原状（仅在插件卸载前，本插件通过 DSH 的插件机制注入过一段带命名空间前缀的 CSS 与一个统计条条目）。
- **owner-only**：在共享/非账户所有者的页面里，余额按 DSH 设计只显示「仅账户所有者可见」，花费估算仍可用。

## 已知限制

- **仅 Token 费用**：不含联网搜索、文件解析等按次计费项目。
- **不是实际账单**：使用官方标价，未计折扣、赠送、平台取整等差异，仅供参考。
- **会话累计按当前模型与当前时段估算**：会话中途切换过模型、跨过高峰/空闲边界时可能有偏差；已结束的轮次按该轮结束时间取价，进行中的轮次按当前已收到的用量估算。
- **未区分中国法定节假日**：节假日若落在高峰时段内会按高峰价估算（只会偏贵，不会偏便宜）。
- 只估算 DeepSeek 路由；其他 provider 或没有对应币种价目的路由显示 `—`。
- 「本轮」读数来自当前已加载的 Chat 轮次（DSH 0.4 的新版 `timeline.turns`，旧版回退到 `legacy` 数据）；翻页加载很旧的历史时可能显示 `—`，会话累计不受影响。
- 余额每 2 分钟刷新一次、每轮结束后再刷一次；刷新失败保留上次读数并标注「刷新失败，显示上次结果」。

## 兼容性说明

`engines.dsh` 声明为：

```text
>=0.2.0-0 <0.5.0-0
```

- 覆盖 0.2.0 起的 0.2.x / 0.3.x / 0.4.x 预发布与正式版（不包含 0.5.0 的预发布）；0.1.x / 0.5.x 会在安装时被拒绝并提示 `engines.dsh`（可在插件管理里对具体版本加版本豁免强制尝试）。
- 运行时实测通过：**0.4.0-rc.1**（本版 1.3.0，已在真实页面确认余额与本轮读数恢复）。离线测试还覆盖了新版已完成/进行中轮次、旧版 `legacy` 数据回退以及简洁/详细模式；更早的 `0.2.2-rc.3`、`0.3.0-rc.2` 由之前的版本实测过。
- 客户端对可选能力逐项降级，不会因为某个 DSH 版本缺接口就让整条统计栏空白：缺少新版 `remote:account` / 旧版 `remote.account` 时只显示花费并标注不支持读取余额；缺少 slot hooks / `useChat` 时只显示余额；没有 `react-dom` portal 时退化为悬停文本；缺少 `configForms` 时保持默认的「详细」模式；主题 token 改名时用中性兜底样式。
- 需要现代 Chromium 内核（DSH 桌面版自带 / 新版 Chrome/Edge）以支持 CSS anchor 定位；旧内核下浮窗会退化为接近默认位置显示。

## 仓库结构与实现

```text
package.json         包名、版本、engines.dsh、bundle/client 声明
cordis.patch.yml     把插件条目插入 DSH 配置
index.js             Host 端（空壳：真正的 UI 全在客户端）
client.js            输入框下方读数 + 浮窗 + ⓘ 说明（浏览器模块）
locale/en.json       插件页显示标题/描述（英文）
locale/zh.json       插件页显示标题/描述（中文）
icon.svg             插件图标
docs/images/         README 头图与高清界面原型
docs/screenshots/    旧版原始界面截图（素材存档）
LICENSE              MIT
```

实现要点：

- 仅使用浏览器模块表自带的 `react` / `react-dom`，不 import 任何 Harness Client 包（符合插件规范）；组件用 `h()` 手写，无 JSX、无构建。
- 通过 `conversation.composer.dock` 插槽注册一个条目（`id: balance-cost`，`order: 2`），与原生 `activity` / `usage` 两个读数并排。
- 余额通过 DSH 0.4 的 `remote:account` 关联服务读取（旧版回退 `remote.account`）；访问门禁沿用 `remoteAccess.whenAccess('account/watch')`。
- 花费读取 `tokenUsage`、`modelSelection` 投影与 Chat 快照：新版从 `snapshot.timeline.turns` 取最新轮次，已结束轮次优先用 `turn-tail.tokenUsage` 的精确计费，进行中轮次汇总 `assistant-step` 的已结算用量；旧版回退 `legacy` 的节点与轮次时间（并使用 `sessionStats` 补足轮次判断）。简洁/详细偏好读取 `configForms` 的 `ui-chat` 设置表单。
- 样式只用带 `--dsw-alias-*` / `--dsw-*` 主题 token 的命名空间 CSS；浮窗与说明气泡通过 portal 挂到 `document.body`，并用 CSS anchor 定位到读数/信息按钮。

## 更新与卸载

- 更新：在 Plugins 页移除旧条目 → 重新 Add plugin / 重新执行上面的 CLI 命令 → 重启 DSH。
- 卸载：Plugins 页移除 `dsh-balance-cost` 即可，不残留配置或文件。
- 价格调整：编辑 `client.js` 里的 `PRICES` 表（每百万 token，顺序为缓存命中/未命中/输出，高峰价在前）。

## 许可证

[MIT](LICENSE) © 2026 yiooeu

## English (short)

**DSH Balance & Cost** adds a `Balance ¥… · Turn ≈¥…` reading to the DeepSeek Harness composer statistics strip. Click it for recharge/granted balance, last-updated time, this turn's and the conversation's estimated token cost, model and peak/off-peak tier; an ⓘ trigger opens the estimate basis as a secondary tooltip. It follows DSH's own performance & usage compact/detailed preference, uses only the existing owner-only account Remote and local list-price math (no telemetry, no extra network requests), and degrades gracefully when optional DSH APIs are missing.

Install from npm (or from source with `github:yiooeu/dsh-balance-cost`):

```sh
dsh plugin --profile web add dsh-balance-cost
dsh plugin --profile desktop add dsh-balance-cost
```

Tested on DSH `0.4.0-rc.1` (this 1.3.0 release); `engines.dsh` covers 0.2.0–0.4.x, and the older Chat data shape is kept as a fallback. MIT licensed.
