# CloudBase 环境

| 名称 | 环境 ID | 状态 | 用途 |
| --- | --- | --- | --- |
| dev | `cloud1-d9gk91ogm6d9095ed` | 已启用 | 当前开发与测试数据。 |
| staging | 待创建 | 预留 | 上线前真实流程演练。 |
| prod | 待创建 | 预留 | 正式组织数据。 |

`dev` 是当前 CLI 默认环境。真实环境 ID 放在本机 `.env.local`，不得提交；`staging` 和 `prod` 在开始试运行前再创建，避免不必要的套餐成本。

## 客户端配置

- 小程序 AppID：`wxab3ada00206265b7`（青柠点到），自有环境 `cloud1-d1gwxq3st91897b65`。
- 当前 `dev` 环境属于资源方小程序 `wxeb311b137180221c`（青柠集ONE），在青柠点到中显示为共享环境。小程序须先初始化自有环境，再通过 `wx.cloud.Cloud({ resourceAppid, resourceEnv })` 调用共享环境；资源方部署 `cloudbase_auth`，只授权青柠点到 AppID。共享调用的云函数使用 `FROM_OPENID` 识别调用方用户。
- 网页微信直扫：在 `identity` 云函数环境变量中配置 `WECHAT_MINIPROGRAM_APP_SECRET`。网页 HTTP 请求由云函数通过微信服务端接口生成小程序码；`cloud.openapi.wxacode` 只适用于小程序触发的云调用。缺少密钥或接口失败时，网页会明确切回小程序内扫码方式。
- 将包含 `pages/web-login/index` 的小程序版本发布后，再用微信扫一扫验证直扫登录。开发环境的人员与管理员授权应使用真实数据，不运行种子演示数据。
- 作业 AI 评价使用可替换的 Chat Completions 兼容接口。在 `identity` 云函数环境变量中设置 `AI_REVIEW_API_URL`（完整 HTTPS 接口地址）、`AI_REVIEW_API_KEY`、`AI_REVIEW_MODEL`。没有配置时人工评分仍可用，点击 AI 按钮会提示未配置。每次点击只发送该任务要求和指定学员提交的文字、可解析的 DOCX/PDF/TXT 附件内容；AI 返回建议分和评语，管理员确认保存后才写入成绩。图片及旧版 Office 文件需人工查看。
- Web 备案域名：`qingningji.cn`
- 备案服务器 IP：`42.192.112.243`

登录回调和 CloudBase 安全域名配置应使用上述备案域名；本地预览仍使用 `127.0.0.1:4173`。

## 部署顺序

1. 先在控制台或 CLI 创建集合与索引；
2. 应用最小客户端权限；
3. 部署云函数；
4. 使用真实组织、已授权管理员和实际业务数据核对 dev 环境流程；
5. 人员导入以云端写入和重新读取的结果为准，支持同一文件安全重试；
6. 完成全部功能与数据调整后，再安排正式上线。
