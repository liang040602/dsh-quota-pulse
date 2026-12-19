# 用量查询（Usage Query）

在当前模型旁边，看见账户余额与套餐额度。

用量查询是一个面向 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) 的社区插件。它会读取当前模型供应商背后的账户，并在输入框上方用一条紧凑的状态栏显示账户级读数：钱包余额、带重置倒计时的编程套餐窗口、Magpie 已为你的网关账号采集的上游配额，或 OpenAI 组织的本月消费。它不做单回合成本估算，不记账，也不保存历史账单。

[English](README.md) | **中文**

## 功能

- **输入框上方一行读数。** 显示供应商、余额或已用百分比、SVG 进度环及重置倒计时。进度环达到预警阈值变琥珀色，达到严重阈值变红色。
- **复用 DSH 已有配置。** 已识别的供应商自动检测，并使用 DSH 凭据服务和环境变量回退。`deepseek-account` 直接读取你在 DSH 中登录的账号余额，不需要 API Key。
- **一条路由背后的 Magpie 用量。** 自动识别 `magpie`、`magpie-responses`、`magpie-anthropic`。状态栏按当前模型 ID 的供应商前缀显示对应的上游额度或余额（例如 `opencode-go/...` 显示 OpenCode Go），设置页则列出 Magpie 已汇总的全部账号。本机 Magpie 无需密钥，网关地址跟随 DSH 中供应商配置的 `baseURL`。
- **逐个供应商配置。** 可选择自动识别、指定来源／模式或隐藏；需要时可覆盖凭据名称与 API 地址。
- **密钥只留在宿主。** 浏览器只拿到脱敏后的读数和凭据**状态**；密钥值不会进入配置、RPC 状态、日志或 HTML。可在设置页通过 DSH 凭据服务保存密钥。
- **如实的过期状态。** 同一账户身份下，后续刷新失败会保留上次成功读数，标记为已过期，并在悬停提示里说明原因。切换账号或 Token 后绝不复用上一个账号的读数。
- **中英双语界面**，跟随 DSH 的语言设置。
- **轻量实现。** 纯 ESM 宿主代码加一个通过 DSH 模块加载器载入的浏览器模块；无需打包器、原生模块或构建脚本。

## 支持的来源

| 来源 | 模式 | 显示内容 | 默认凭据名称 |
|---|---|---|---|
| Magpie 网关 | `magpie:quotas` | Magpie 为当前模型上游供应商采集的账户额度和余额（设置页列出全部已报告账号） | localhost 无需名称；若有 `MAGPIE_GATEWAY_KEY` 则转发给网关；远程网关必须设置独立凭据名称 |
| DeepSeek | `deepseek:account` | 通过 DSH 账号登录读取充值与赠送钱包（CNY 或 USD） | 无需名称——使用 DSH 登录 |
| DeepSeek | `deepseek:api` | API Key 钱包余额，以及充值／赠送构成 | `DEEPSEEK_API_KEY` |
| z.ai / 智谱 GLM | `zai:coding-plan` | 5 小时与 7 天已用百分比和重置时间 | `ZAI_API_KEY`、`GLM_API_KEY`、`ZHIPU_API_KEY` |
| Kimi Code | `kimi:coding-plan` | 实际返回的 5 小时、7 天、月总额度、编程月窗口 | `KIMI_CODING_API_KEY`、`KIMI_API_KEY`、`MOONSHOT_API_KEY` |
| Kimi / Moonshot | `kimi:api` | 人民币钱包余额 | `MOONSHOT_API_KEY`、`KIMI_API_KEY` |
| OpenCode Zen Go | `opencode:coding-plan` | 滚动 5 小时、7 天与 30 天已用百分比 | `OPENCODE_GO_API_KEY`、`OPENCODE_API_KEY` |
| OpenAI | `openai:admin` | 使用独立 Admin Key 读取整个组织当前 UTC 自然月已报告的 USD 消费 | 无——必须显式设置凭据名称 |

未知供应商会显示提示，请你选择来源。此版本不支持 Sub2API 网关。OpenAI 官方普通 API Key 不提供可用的余额查询；可选的 `openai:admin` 模式读取组织 Costs API，它是**消费，不是余额或预算剩余**。

代码结构与 HTTP API 见 [docs/architecture.md](docs/architecture.md)。

## 运行要求

- DSH `0.3.0-rc.3`（已在 Windows 的 DSH Desktop 上构建并完成注册）。插件声明 `engines.dsh: "^0.3.0-rc.3"`，不会在旧宿主上猜测兼容性。
- Node.js 20 或更高（由 DSH 运行时提供；本机检查使用 Node 24.20）。
- DSH Web 或 Desktop 配置。没有 Web 服务的纯 CLI 配置不会启用本插件。

## 安装

从 GitHub 仓库安装（源码无需构建）：

```sh
dsh plugin --profile web add github:liang040602/dsh-usage-query
```

也可以安装 [v0.3.0 Release](https://github.com/liang040602/dsh-usage-query/releases/tag/v0.3.0) 中附带的预构建压缩包：

```sh
dsh plugin --profile web add https://github.com/liang040602/dsh-usage-query/releases/download/v0.3.0/dsh-usage-query-0.3.0.tgz
```

DSH Desktop 用户在 **插件 → 添加插件** 中填写 GitHub 地址或 Release 压缩包地址，然后安装并启用。本机已从本地工作目录安装本插件用于测试。（包名是 `dsh-usage-query`；发布 npm 包是可选的，不是上述两种安装方式的必要条件。）

**从旧包名升级：** 请先移除旧的 `dsh-quota-pulse` bundle，再安装 `dsh-usage-query`。0.3.0 将配置行 ID 改为 `usage-query`，手动编辑过的旧配置覆盖项需要迁移到新行；保存在 DSH 中的凭据仍可按名称使用。

安装后若 DSH 提示需要重启，请重启；其他情况下通常会热重载生效。

## 快速开始

1. 打开 **设置 → 用量查询**（也可从 **插件** 页面中本插件的行进入同一设置页）。
2. DSH 已列出的模型供应商会显示为卡片。**自动识别** 通常无需配置：如果 DSH 能解析到该供应商的密钥，用量查询就会读取。`deepseek-account` 使用已登录的 DSH 账号。
3. 如需为供应商保存密钥，展开 **高级**，确认或填写凭据名称，先点 **保存设置**，再粘贴密钥并点 **保存密钥**。保存后不会再显示密钥。
4. 在 **显示与刷新** 中选择刷新间隔和预警／严重阈值，再点 **保存设置**。**重置修改** 会恢复到已保存配置。
5. 将鼠标悬停在输入框上方的状态栏，或聚焦它，可查看来源、模式、更新时间、重置时刻、钱包构成及过期／错误详情。

### OpenAI 组织月消费

此读数不会使用 OpenAI 普通 API Key。请由组织管理员创建一个权限尽可能小的 **Admin Key**（理想情况下仅能读取用量），在该供应商的 **高级** 中填写独立凭据名称（例如 `OPENAI_ADMIN_READ`），保存设置后再保存该 Admin Key。请求只发往 `https://api.openai.com/v1/organization/costs`，拒绝重定向、HTTP、自定义主机／端口和端点覆盖。每次刷新重新读取当前 UTC 自然月；完整响应没有任何金额行时显示「暂无已报告的消费」，明确返回零时显示 `$0.00`。

### 自定义地址与网关

供应商可以指向自定义 HTTPS API 地址（仅 localhost 允许 HTTP）。**供应商默认凭据名称绝不会被发送到自定义主机**：必须为该供应商设置专用的凭据名称。自定义地址适用于协议兼容的供应商 API；协议不同的通用网关（如 Sub2API）暂不支持。

## 配置

日常使用无需手写 YAML。若需要可复现的配置，可编辑本插件包补丁插入的行：

```yaml
- id: usage-query
  config:
    providers:
      deepseek-account:
        target: deepseek:account
      openai:
        target: openai:admin
        credentialRef: OPENAI_ADMIN_READ
      glm-gateway:
        target: zai:coding-plan
        baseUrl: https://gateway.example
        credentialRef: GLM_GATEWAY_KEY
    refreshSeconds: 60
    warnPercent: 80
    criticalPercent: 95
    showRings: true
    showProviderLabel: true
```

- 供应商配置项可省略；缺少时即 `auto`。
- `target` 取值：`auto`、`hidden`、`deepseek:account`、`deepseek:api`、`zai:coding-plan`、`kimi:coding-plan`、`kimi:api`、`opencode:coding-plan`、`openai:admin`。
- `credentialRef` 是凭据**名称**，必须匹配 `[A-Za-z_][A-Za-z0-9_]*`，不能填写密钥值。
- `baseUrl` 仅允许 HTTPS，或 localhost 的 HTTP；带用户名密码、查询参数或片段的 URL 会被拒绝。
- `refreshSeconds` 范围 15–3600（默认 60）；`warnPercent` 范围 50–99，`criticalPercent` 范围 51–100 且必须大于 `warnPercent`。

设置页通过 DSH 的 `configEditor` 写入配置，校验失败时旧配置保持生效。密钥通过 DSH 凭据服务独立保存；重置设置草稿不会删除已保存的密钥。

## 隐私与安全

- 无遥测、统计、广告或远程代码。对外请求只有上表中的供应商用量接口，均由 DSH 宿主进程发出。
- 密钥值只在宿主内存中用于构造发往供应商的请求；不会写入配置、发回浏览器、进入错误消息，也不会明文出现在缓存键中（缓存键只包含单向摘要）。
- 凭据名称和密钥操作针对**已保存**的设置；草稿与生效配置不同时，界面会提示。
- 读取接口由 DSH 鉴权（`auth: required`）。设置 API 拒绝没有 DSH 会话的请求；所有修改操作还要求同源 `Origin`、JSON 内容类型和 `X-Usage-Query: 1` 请求头。
- 可在插件中移除已保存的 API Key，但环境变量和 DSH 管理的登录需要在各自来源中更改。移除已保存密钥后，环境变量回退可能重新生效。
- API 与解析行为已通过夹具测试验证；使用 Admin Key 前，请自行确认供应商当前的计费条款和权限范围。

## 已知限制

- 只在宿主进程存活期间、于内存中保留当前读数；没有历史、图表、预算、推送提醒或单回合成本归因。
- 每个供应商路由一份读数；解析为同一来源和同一凭据的多个路由共享缓存。
- 自动识别依据供应商 ID；ID 不常见的供应商需要手动选择来源，本版本不读取 DSH 供应商定义中的接口地址来推断。
- `z.ai / GLM`、`Kimi Code` 与 `OpenCode Zen Go` 的套餐接口属于供应商侧用量接口，可能变化。解析失败时保留上次成功读数并标为过期，不会编造数字。
- Magpie 读数来自 Magpie 已在 `GET /v1/magpie/quotas` 汇总的额度／余额卡片，不是逐请求的 Token 或费用统计。如果 Magpie 尚未采集某个供应商的额度，请先在 Magpie 中配置或刷新该账号。状态栏按模型的上游前缀匹配账号，无法匹配时回退到 Magpie 最近服务的账号；插件不会估算缺失的额度。
- 设置页需要 DSH Web／Desktop。本包在 DSH `0.3.0-rc.3` 上构建并完成注册验证；未验证更旧或更新版本。
- 自动测试不调用真实供应商账户；夹具测试不代表某个具体账号的返回结构或当前价格。

## 开发

```sh
npm install
npm run check       # 语法检查 + 64 项测试
npm pack --dry-run  # 检查实际发布文件
```

测试不会派生带管道的子进程，因此也能在受限环境中运行。CI 在 Node 22 和 24 上执行同样的检查。

```
index.js                 包入口
client.js                浏览器模块（DSH 模块加载器工厂）
src/host/config.js       配置与供应商解析
src/host/sources.js      适配器、解析器与 HTTP 传输
src/host/service.js      缓存、凭据与 HTTP API
src/host/index.js        Cordis 入口
cordis.patch.yml         bundle 配置行
locale/                  插件管理显示元数据
tests/                   配置、适配器、服务与客户端测试
```

## 致谢与许可

用量查询是面向 DSH `0.3.0-rc.3` 独立设计并实现的插件。功能范围受 [takboo/dsh-usage-state](https://github.com/takboo/dsh-usage-state)（MIT）启发：在输入框上方显示当前供应商的余额或套餐额度。本项目是独立项目，不是该仓库的分叉，与该仓库作者无隶属关系，也未获其背书。各供应商名称与接口归各自所有者。

[MIT](LICENSE)
